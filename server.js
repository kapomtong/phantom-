const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./data/db.js');
const interceptor = require('./src/engine/packet_interceptor.js');
const gameTunnel = require('./src/engine/game_tunnel.js');

// Load a local .env file without requiring an extra dependency. Existing process
// environment variables take precedence. Keep .env out of public/static folders.
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || match[1] in process.env) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[match[1]] = value;
    }
  }
} catch (e) {
  console.error('[BLACKVEIL] Could not read .env:', e.message);
}

// Vercel functions do not support a persistent UDP listener.
if (!process.env.VERCEL) gameTunnel.start();

// Initialize interceptor with saved features
interceptor.setFeatures(db.get().global_features);

const PORT = process.env.PORT || 3000;
const APP_VERSION = '1.9.1';
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const loginAttempts = new Map();
const requestBuckets = new Map();
const ADMIN_PASSWORD_FILE = process.env.VERCEL
  ? path.join('/tmp', 'blackveil-admin.password')
  : path.join(__dirname, 'data', 'admin.password');
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  try { ADMIN_PASSWORD = fs.readFileSync(ADMIN_PASSWORD_FILE, 'utf8').trim(); }
  catch { ADMIN_PASSWORD = crypto.randomBytes(18).toString('base64url'); fs.writeFileSync(ADMIN_PASSWORD_FILE, ADMIN_PASSWORD + '\n', { mode: 0o600, flag: 'wx' }); console.log('\n[SECURITY] First-run Admin password (save it securely): ' + ADMIN_PASSWORD + '\n'); }
}
function clientIp(req) { return (req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, ''); }
function safeEqual(a, b) { const aa=Buffer.from(String(a)); const bb=Buffer.from(String(b)); return aa.length===bb.length && crypto.timingSafeEqual(aa,bb); }
function sessionToken(ts) { const payload=String(ts); const sig=crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex'); return `${payload}.${sig}`; }
function validAdminSession(req) { const cookies=Object.fromEntries((req.headers.cookie||'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf('=');return [x.slice(0,i),x.slice(i+1)]})); const parts=decodeURIComponent(cookies.BLACKVEIL_admin||'').split('.'); if(parts.length!==2 || !/^\d+$/.test(parts[0])) return false; const ts=Number(parts[0]); if(Date.now()-ts>8*60*60*1000 || ts>Date.now()+60000) return false; return safeEqual(parts[1],crypto.createHmac('sha256',SESSION_SECRET).update(parts[0]).digest('hex')); }
function rateLimit(map, key, limit, windowMs) { const now=Date.now(); const entry=map.get(key); if(!entry || now-entry.start>=windowMs) { map.set(key,{start:now,count:1}); return true; } entry.count++; return entry.count<=limit; }
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf'
};

// SSE Clients set
const sseClients = new Set();

function broadcastEvent(eventName, data) {
  for (const client of sseClients) {
    try {
      client.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch (e) {
      sseClients.delete(client);
    }
  }
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function parseJsonBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (e) {
        resolve({});
      }
    });
  });
}

function generateRandomKey(prefix = 'PHTM') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chunk = () => Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join('');
  return `${prefix}-${chunk()}-${chunk()}-${chunk()}`;
}

function detectServerDevice(ua = '') {
  let os = 'Unknown OS';
  let model = 'Unknown Device';

  if (/Windows NT 10.0/i.test(ua)) {
    os = 'Windows 10/11 64-bit';
    model = 'Windows PC';
  } else if (/Windows NT 6.3/i.test(ua)) {
    os = 'Windows 8.1';
    model = 'Windows PC';
  } else if (/Windows NT 6.1/i.test(ua)) {
    os = 'Windows 7';
    model = 'Windows PC';
  } else if (/iPhone/i.test(ua)) {
    const v = ua.match(/OS (\d+[_\.]\d+)/);
    os = v ? `iOS ${v[1].replace('_', '.')}` : 'iOS';
    model = `iPhone (${os})`;
  } else if (/iPad/i.test(ua)) {
    const v = ua.match(/OS (\d+[_\.]\d+)/);
    os = v ? `iPadOS ${v[1].replace('_', '.')}` : 'iPadOS';
    model = `iPad (${os})`;
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    const v = ua.match(/Mac OS X (\d+[_\.]\d+)/);
    os = v ? `macOS ${v[1].replace('_', '.')}` : 'macOS';
    model = `Mac (${os})`;
  } else if (/Android/i.test(ua)) {
    const v = ua.match(/Android (\d+(\.\d+)?)/);
    os = v ? `Android ${v[1]}` : 'Android';
    const m = ua.match(/;\s*([A-Za-z0-9\-\s\_]+)\s+Build\//);
    model = m ? `${m[1].trim()} (${os})` : `Android Device (${os})`;
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
    model = 'Linux Desktop';
  }

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  if (model === 'Windows PC' || model === 'Linux Desktop') {
    model = `${model} (${browser})`;
  }

  return { os, model };
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Admin session login/logout (password is generated on first run or set via ADMIN_PASSWORD).
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const ip = clientIp(req);
    if (!rateLimit(loginAttempts, ip, 8, 15 * 60 * 1000)) return sendJson(res, 429, { error: 'too many login attempts; try again in 15 minutes' });
    const body = await parseJsonBody(req);
    if (!safeEqual(body.password || '', ADMIN_PASSWORD)) { db.audit('admin_login_failed', null, {}, ip); return sendJson(res, 401, { error: 'invalid admin password' }); }
    loginAttempts.delete(ip); db.audit('admin_login', null, {}, ip);
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.writeHead(200, { 'Content-Type':'application/json; charset=utf-8', 'Set-Cookie':`BLACKVEIL_admin=${encodeURIComponent(sessionToken(Date.now()))}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`, 'Cache-Control':'no-store' });
    return res.end(JSON.stringify({ ok:true, expires_in:28800 }));
  }
  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type':'application/json; charset=utf-8', 'Set-Cookie':'BLACKVEIL_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    return res.end(JSON.stringify({ ok:true }));
  }
  if (pathname === '/api/admin/session' && req.method === 'GET') return sendJson(res, 200, { authenticated: validAdminSession(req) });
  if (pathname.startsWith('/api/admin/') && !validAdminSession(req)) return sendJson(res, 401, { error:'admin login required' });
  if (pathname.startsWith('/api/admin/') && !rateLimit(requestBuckets, `${clientIp(req)}:admin`, 180, 60_000)) return sendJson(res, 429, { error:'rate limit exceeded' });
  if (pathname === '/api/client/version' && req.method === 'GET') {
    const latest = process.env.BLACKVEIL_LATEST_VERSION || APP_VERSION;
    return sendJson(res, 200, { current_version:APP_VERSION, latest_version:latest, update_available: latest !== APP_VERSION, release_url:process.env.BLACKVEIL_RELEASE_URL || null });
  }

  // ==========================================
  // CLIENT API ENDPOINTS
  // ==========================================

  // Check Maintenance Status
  if (pathname === '/api/maintenance' && req.method === 'GET') {
    return sendJson(res, 200, db.getMaintenance());
  }

  // Client Key Authentication / Redeem
  if (pathname === '/api/redeem' && req.method === 'POST') {
    if (!rateLimit(requestBuckets, `redeem:${clientIp(req)}`, 30, 60_000)) return sendJson(res, 429, { error:'too many license attempts; try again shortly' });
    const body = await parseJsonBody(req);
    const rawKey = (body.key || '').trim();
    const key = rawKey.toUpperCase();

    if (!rawKey) {
      return sendJson(res, 400, { error: 'enter your full key' });
    }

    const ua = req.headers['user-agent'] || '';
    const serverDev = detectServerDevice(ua);
    const clientHwid = (body.hwid || '').trim() || `PHTM-${crypto.createHash('md5').update(ua + (req.socket.remoteAddress || '')).digest('hex').slice(0, 8).toUpperCase()}`;
    const clientDeviceModel = (body.device_model || '').trim() || serverDev.model;
    const clientDeviceOs = (body.device_os || '').trim() || serverDev.os;

    const maintenance = db.getMaintenance();
    const isSpecialLogin = ['OWNER', 'ADMIN', 'TEST'].includes(key);

    // Maintenance check
    if (maintenance.enabled) {
      const isAllowed = maintenance.allowed_logins.some(
        item => item.toUpperCase() === key || (isSpecialLogin && item.toUpperCase() === key)
      );
      if (!isAllowed) {
        return sendJson(res, 403, { 
          error: maintenance.blocked 
            ? 'your account is paused during maintenance. back soon.' 
            : 'maintenance in progress. only allowed test logins are currently permitted.' 
        });
      }
    }

    // Special Owner / Test Access
    if (isSpecialLogin) {
      return sendJson(res, 200, {
        ok: true,
        me: {
          status: 'active',
          bound_hwid: clientHwid,
          device_model: clientDeviceModel,
          device_os: clientDeviceOs,
          expires_at: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
          features: db.get().global_features
        }
      });
    }

    // Check Key in Database
    let keyRecord = db.findKey(key);

    if (!keyRecord) {
      // Unknown keys must never self-register; only the admin panel can issue licenses.
      return sendJson(res, 401, { error: 'license key not found' });
    }

    if (keyRecord.status === 'revoked') {
      return sendJson(res, 400, { error: 'this license key has been revoked' });
    }

    if (new Date(keyRecord.expires_at).getTime() < Date.now()) {
      return sendJson(res, 400, { error: 'this license key has expired' });
    }

    // Device binding supports a configurable device limit (default 1).
    const devices = Array.isArray(keyRecord.devices) ? keyRecord.devices : (keyRecord.bound_hwid ? [{hwid:keyRecord.bound_hwid,device_model:keyRecord.device_model,device_os:keyRecord.device_os,bound_at:keyRecord.created_at}] : []);
    let device = devices.find(d => d.hwid === clientHwid);
    if (!device && devices.length >= (keyRecord.device_limit || 1)) {
      return sendJson(res, 403, { error:`device limit reached (${devices.length}/${keyRecord.device_limit || 1}); ask an administrator to reset a device` });
    }
    if (!device) {
      device = { hwid:clientHwid, device_model:clientDeviceModel, device_os:clientDeviceOs, bound_at:new Date().toISOString() };
      devices.push(device);
    } else {
      device.device_model = clientDeviceModel || device.device_model; device.device_os = clientDeviceOs || device.device_os;
    }
    db.updateKey(key, { devices, device_limit:keyRecord.device_limit || 1, bound_hwid:devices[0]?.hwid || clientHwid, device_model:devices[0]?.device_model || clientDeviceModel, device_os:devices[0]?.device_os || clientDeviceOs });
    db.audit('license_redeem', key, { hwid:clientHwid, device_model:clientDeviceModel }, clientIp(req));
    keyRecord = db.findKey(key);

    return sendJson(res, 200, {
      ok: true,
      me: {
        status: 'active',
        bound_hwid: keyRecord.bound_hwid,
        device_model: keyRecord.device_model,
        device_os: keyRecord.device_os,
        expires_at: keyRecord.expires_at,
        features: keyRecord.features && Object.keys(keyRecord.features).length > 0 
          ? keyRecord.features 
          : db.get().global_features
      }
    });
  }

  // Features GET and PATCH
  if (pathname === '/api/features') {
    if (req.method === 'GET') {
      return sendJson(res, 200, { features: db.get().global_features });
    }
    if (req.method === 'PATCH') {
      const body = await parseJsonBody(req);
      if (body.features) {
        db.update(data => {
          data.global_features = { ...data.global_features, ...body.features };
        });
        interceptor.setFeatures(db.get().global_features);
        if (body.key) {
          db.updateKey(body.key, { features: body.features });
        }
      }
      return sendJson(res, 200, { ok: true, features: db.get().global_features });
    }
  }

  // Tunnel Socket Statistics
  if (pathname === '/api/engine/tunnel-stats' && req.method === 'GET') {
    return sendJson(res, 200, gameTunnel.getStats());
  }

  // BLACKVEIL VLESS subscription for Happ.
  // The license key is the URL token; it is NOT the HWID or REALITY public key.
  const subMatch = pathname.match(/^\/sub\/([^/]+)$/);
  if (subMatch && req.method === 'GET') {
    if (!rateLimit(requestBuckets, `sub:${clientIp(req)}`, 120, 60_000)) {
      return sendJson(res, 429, { error: 'too many subscription requests' });
    }

    let licenseKey;
    try { licenseKey = decodeURIComponent(subMatch[1]).trim().toUpperCase(); }
    catch { return sendJson(res, 400, { error: 'invalid subscription key' }); }

    const isSpecialLogin = ['OWNER', 'ADMIN', 'TEST'].includes(licenseKey);
    let record = db.findKey(licenseKey);
    if (!record && isSpecialLogin) {
      record = {
        key: licenseKey,
        status: 'active',
        bound_hwid: 'PHTM-SPECIAL-HWID',
        expires_at: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString()
      };
    } else if (!record) {
      return sendJson(res, 404, { error: 'license key not found' });
    }

    if (record.status !== 'active') return sendJson(res, 403, { error: 'license is not active' });
    const expiry = record.expires_at ? Date.parse(record.expires_at) : NaN;
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      return sendJson(res, 403, { error: 'license has expired or has no valid expiry date' });
    }

    const host = (process.env.VLESS_HOST || 'sg1.paliw.shop').trim();
    const port = Number(process.env.VLESS_PORT || 443);
    const uuid = (process.env.VLESS_UUID || '3fa85f64-5717-4562-b3fc-2c963f66afa6').trim();
    const sni = (process.env.VLESS_SNI || 'paliw.shop').trim();
    const flow = (process.env.VLESS_FLOW || 'xtls-rprx-vision').trim();
    const shortId = (process.env.VLESS_REALITY_SHORT_ID || '6ba7b810').trim();
    const publicKey = (process.env.VLESS_REALITY_PUBLIC_KEY || '1A2B3C4D5E6F7G8H9I0J1K2L3M4N5O6P7Q8R9S0T1U2').trim();
    const fingerprint = (process.env.VLESS_FINGERPRINT || 'chrome').trim();

    const label = encodeURIComponent(`BLACKVEIL ${licenseKey}`);
    const params = new URLSearchParams({
      encryption: 'none', security: 'reality', sni, fp: fingerprint,
      pbk: publicKey, sid: shortId, type: 'tcp', flow
    });
    const vlessUrl = `vless://${uuid}@${host}:${port}?${params.toString()}#${label}`;
    const body = Buffer.from(vlessUrl, 'utf8').toString('base64');
    db.audit('subscription_served', licenseKey, { expires_at: record.expires_at }, clientIp(req));
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': 'inline; filename="BLACKVEIL-subscription.txt"',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache',
      'Expires': '0',
      'Subscription-Userinfo': `upload=0; download=0; total=0; expire=${Math.floor(expiry / 1000)}`
    });
    return res.end(body);
  }

  // Happ Button API: validate the license, auto-bind HWID, and return the Happ auto-connect deep link.
  if (pathname === '/api/happ' && req.method === 'POST') {
    const body = await parseJsonBody(req);
    const key = String(body.key || '').trim().toUpperCase();
    const hwid = String(body.hwid || '').trim();
    if (!key) return sendJson(res, 400, { ok: false, error: 'license key required' });

    const isSpecialLogin = ['OWNER', 'ADMIN', 'TEST'].includes(key);
    let record = db.findKey(key);

    if (!record && isSpecialLogin) {
      record = {
        key: key,
        status: 'active',
        bound_hwid: hwid || 'PHTM-SPECIAL-DEVICE',
        expires_at: new Date(Date.now() + 365 * 86400 * 1000).toISOString()
      };
    } else if (!record) {
      return sendJson(res, 404, { ok: false, error: 'license key not found' });
    }

    if (record.status !== 'active') return sendJson(res, 403, { ok: false, error: 'license is not active' });
    const expiry = record.expires_at ? Date.parse(record.expires_at) : NaN;
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      return sendJson(res, 403, { ok: false, error: 'license has expired or has no valid expiry date' });
    }

    // Auto-bind HWID if provided and key not yet bound
    if (hwid && (!record.bound_hwid || record.bound_hwid === '')) {
      const devices = Array.isArray(record.devices) ? record.devices : [];
      if (!devices.some(d => d.hwid === hwid)) {
        devices.push({
          hwid,
          device_model: body.device_model || 'Bound Device',
          device_os: body.device_os || 'Bound OS',
          bound_at: new Date().toISOString()
        });
      }
      db.updateKey(key, { bound_hwid: hwid, devices });
      record.bound_hwid = hwid;
    }

    const subscriptionUrl = `https://paliw.shop/sub/${encodeURIComponent(key)}`;
    const deepLink = `happ://add/${subscriptionUrl}`;

    return sendJson(res, 200, {
      ok: true,
      key: record.key,
      hwid: record.bound_hwid || hwid || null,
      subscriptionUrl,
      deepLink,
      happLink: deepLink,
      vlessLink: `happ://import?url=${encodeURIComponent(subscriptionUrl)}`
    });
  }

  // Reset / Unbind HWID (User side)
  if ((pathname === '/api/unbind-hwid' || pathname === '/api/reset-hwid') && req.method === 'POST') {
    const body = await parseJsonBody(req);
    if (body.key) {
      db.updateKey(body.key, { bound_hwid: null, device_model: null, device_os: null });
      return sendJson(res, 200, {
        ok: true,
        message: 'Device lock removed. Next login will bind your current device.'
      });
    }
    return sendJson(res, 400, { error: 'key required' });
  }

  // Config Export Download
  if (pathname === '/api/config/export') {
    const nodes = db.get().nodes;
    const configData = {
      version: '1.7',
      client: 'BLACKVEIL ',
      created_at: new Date().toISOString(),
      nodes: nodes,
      features: db.get().global_features
    };
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="BLACKVEIL-happ-config.json"'
    });
    res.end(JSON.stringify(configData, null, 2));
    return;
  }

  // Logout
  if (pathname === '/api/logout' && req.method === 'POST') {
    return sendJson(res, 200, { ok: true });
  }

  // Real-time Event Stream (SSE)
  if (pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write('event: connected\ndata: {}\n\n');
    sseClients.add(res);

    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  // ==========================================
  // BACKEND ADMIN API ENDPOINTS (/api/admin/...)
  // ==========================================

  // Admin Overview Metrics
  if (pathname === '/api/admin/overview' && req.method === 'GET') {
    const data = db.get();
    const totalKeys = data.keys.length;
    const activeKeys = data.keys.filter(k => k.status === 'active' && new Date(k.expires_at) > Date.now()).length;
    const unboundKeys = data.keys.filter(k => !k.bound_hwid).length;
    const expiredKeys = data.keys.filter(k => new Date(k.expires_at) <= Date.now()).length;
    const revokedKeys = data.keys.filter(k => k.status === 'revoked').length;
    const boundDevices = data.keys.reduce((n,k) => n + ((k.devices || (k.bound_hwid ? [{hwid:k.bound_hwid}] : [])).length), 0);
    const totalUsers = data.nodes.reduce((acc, n) => acc + (n.users || 0), 0);

    return sendJson(res, 200, {
      totalKeys,
      activeKeys,
      unboundKeys,
      expiredKeys,
      revokedKeys,
      boundDevices,
      appVersion: APP_VERSION,
      totalUsers,
      maintenance: data.maintenance,
      nodes: data.nodes
    });
  }

  // Admin Keys List
  if (pathname === '/api/admin/keys' && req.method === 'GET') {
    const data = db.get();
    return sendJson(res, 200, { keys: data.keys });
  }

  // Admin Generate Keys
  if (pathname === '/api/admin/keys/generate' && req.method === 'POST') {
    const body = await parseJsonBody(req);
    const count = Math.min(Math.max(parseInt(body.count, 10) || 1, 1), 50);
    const durationDays = parseInt(body.days, 10) || 30;
    const note = body.note || 'Generated from Admin Panel';
    const deviceLimit = Math.min(20, Math.max(1, parseInt(body.device_limit, 10) || 1));
    const prefix = (body.prefix || 'PHTM').trim().toUpperCase();

    const createdKeys = [];
    for (let i = 0; i < count; i++) {
      const newKeyStr = generateRandomKey(prefix);
      const newKeyObj = {
        key: newKeyStr,
        status: 'active',
        bound_hwid: null,
        device_model: null,
        created_at: new Date().toISOString(),
        expires_at: durationDays > 999 
          ? new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000).toISOString() // lifetime
          : new Date(Date.now() + durationDays * 24 * 3600 * 1000).toISOString(),
        note: note,
        device_limit: deviceLimit,
        devices: [],
        features: db.get().global_features
      };
      db.addKey(newKeyObj);
      db.audit('license_created', newKeyStr, { days:durationDays, device_limit:deviceLimit, note }, clientIp(req));
      createdKeys.push(newKeyObj);
    }

    return sendJson(res, 200, { ok: true, keys: createdKeys });
  }

  const unbindOneDeviceMatch = pathname.match(/^\/api\/admin\/keys\/([^/]+)\/devices\/unbind$/);
  if (unbindOneDeviceMatch && req.method === 'POST') {
    const targetKey=decodeURIComponent(unbindOneDeviceMatch[1]); const body=await parseJsonBody(req); const keyObj=db.findKey(targetKey);
    if(!keyObj) return sendJson(res,404,{error:'Key not found'});
    const devices=(keyObj.devices||[]).filter(d=>d.hwid!==String(body.hwid||''));
    if(devices.length===(keyObj.devices||[]).length) return sendJson(res,404,{error:'Device not found'});
    db.updateKey(targetKey,{devices,bound_hwid:devices[0]?.hwid||null,device_model:devices[0]?.device_model||null,device_os:devices[0]?.device_os||null});
    db.audit('device_unbound',targetKey,{hwid:body.hwid},clientIp(req));
    return sendJson(res,200,{ok:true,devices});
  }

  // Admin Key Actions (Unbind HWID, Toggle Status, Extend, Delete)
  const keyActionMatch = pathname.match(/^\/api\/admin\/keys\/([^/]+)\/(unbind|toggle-status|extend)$/);
  if (keyActionMatch && req.method === 'POST') {
    const targetKey = decodeURIComponent(keyActionMatch[1]);
    const action = keyActionMatch[2];

    const keyObj = db.findKey(targetKey);
    if (!keyObj) {
      return sendJson(res, 404, { error: 'Key not found' });
    }

    if (action === 'unbind') {
      db.updateKey(targetKey, { bound_hwid: null, device_model: null, device_os:null, devices:[] });
      db.audit('device_unbound', targetKey, {}, clientIp(req));
      return sendJson(res, 200, { ok: true, message: `Unbound HWID for ${targetKey}` });
    }

    if (action === 'toggle-status') {
      const newStatus = keyObj.status === 'active' ? 'revoked' : 'active';
      db.updateKey(targetKey, { status: newStatus });
      db.audit(newStatus === 'revoked' ? 'license_revoked' : 'license_reactivated', targetKey, {}, clientIp(req));
      if (newStatus === 'revoked') {
        broadcastEvent('logout', { key: targetKey });
      }
      return sendJson(res, 200, { ok: true, status: newStatus });
    }

    if (action === 'extend') {
      const body = await parseJsonBody(req);
      const addDays = parseInt(body.days, 10) || 30;
      const currentExpiry = new Date(keyObj.expires_at).getTime();
      const base = currentExpiry > Date.now() ? currentExpiry : Date.now();
      const newExpiry = new Date(base + addDays * 24 * 3600 * 1000).toISOString();
      db.updateKey(targetKey, { expires_at: newExpiry, status: 'active' });
      db.audit('license_extended', targetKey, { days:addDays, expires_at:newExpiry }, clientIp(req));
      return sendJson(res, 200, { ok: true, expires_at: newExpiry });
    }
  }

  // Admin Delete Key
  const deleteKeyMatch = pathname.match(/^\/api\/admin\/keys\/([^/]+)$/);
  if (deleteKeyMatch && req.method === 'DELETE') {
    const targetKey = decodeURIComponent(deleteKeyMatch[1]);
    db.audit('license_deleted', targetKey, {}, clientIp(req));
    db.deleteKey(targetKey);
    broadcastEvent('logout', { key: targetKey });
    return sendJson(res, 200, { ok: true });
  }

  const deviceLimitMatch = pathname.match(/^\/api\/admin\/keys\/([^/]+)\/device-limit$/);
  if (deviceLimitMatch && req.method === 'POST') {
    const targetKey = decodeURIComponent(deviceLimitMatch[1]); const body = await parseJsonBody(req);
    const keyObj = db.findKey(targetKey); if (!keyObj) return sendJson(res,404,{error:'Key not found'});
    const limit = Math.min(20, Math.max(1, parseInt(body.limit,10)||1));
    const devices = keyObj.devices || (keyObj.bound_hwid ? [{hwid:keyObj.bound_hwid,device_model:keyObj.device_model,device_os:keyObj.device_os}] : []);
    if (devices.length > limit) return sendJson(res,400,{error:`remove devices first; ${devices.length} currently bound`});
    db.updateKey(targetKey,{device_limit:limit,devices}); db.audit('device_limit_changed',targetKey,{limit},clientIp(req));
    return sendJson(res,200,{ok:true,device_limit:limit});
  }
  if (pathname === '/api/admin/audit' && req.method === 'GET') return sendJson(res,200,{logs:db.getAudit(parsedUrl.searchParams.get('limit') || 100)});
  if (pathname === '/api/admin/audit' && req.method === 'DELETE') {
    db.clearAudit();
    return sendJson(res, 200, { ok:true });
  }

  // Admin Update Maintenance Settings
  if (pathname === '/api/admin/maintenance' && req.method === 'POST') {
    const body = await parseJsonBody(req);
    const updated = db.setMaintenance({
      enabled: typeof body.enabled === 'boolean' ? body.enabled : false,
      blocked: typeof body.blocked === 'boolean' ? body.blocked : false,
      allowed_logins: Array.isArray(body.allowed_logins) 
        ? body.allowed_logins 
        : (body.allowed_logins || '').split(',').map(s => s.trim()).filter(Boolean),
      title: body.title || 'maintenance',
      message: body.message || "we're doing maintenance. everything is paused until we're back."
    });

    db.audit('maintenance_updated', null, {enabled:updated.maintenance.enabled}, clientIp(req));
    broadcastEvent('maintenance', updated.maintenance);
    return sendJson(res, 200, { ok: true, maintenance: updated.maintenance });
  }

  // ==========================================
  // STATIC ASSET & PAGE ROUTING
  // ==========================================
  let filePath;

  // Admin Panel Routes
  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin/index.html') {
    filePath = path.join(ROOT_DIR, 'public', 'admin.html');
  } else if (pathname === '/admin/admin.js' || pathname === '/admin.js') {
    filePath = path.join(ROOT_DIR, 'public', 'admin.js');
  } else if (pathname === '/' || pathname === '/index.html') {
    filePath = path.join(ROOT_DIR, 'index.html');
  } else if (pathname.startsWith('/src/')) {
    filePath = path.join(ROOT_DIR, pathname);
  } else if (pathname.startsWith('/media/')) {
    filePath = path.join(ROOT_DIR, 'public', pathname);
  } else if (pathname === '/icon' || pathname === '/icon.png') {
    filePath = path.join(ROOT_DIR, 'public', 'icon.png');
  } else if (pathname === '/apple-icon' || pathname === '/apple-icon.png') {
    filePath = path.join(ROOT_DIR, 'public', 'apple-icon.png');
  } else if (pathname === '/opengraph-image' || pathname === '/opengraph-image.png') {
    filePath = path.join(ROOT_DIR, 'public', 'opengraph-image.png');
  } else {
    // Check in public/ then in root
    const cleanPath = pathname.startsWith('/') ? pathname.slice(1) : pathname;
    const pubPath = path.join(ROOT_DIR, 'public', cleanPath);
    const rootPath = path.join(ROOT_DIR, cleanPath);
    if (fs.existsSync(pubPath)) {
      filePath = pubPath;
    } else if (fs.existsSync(rootPath)) {
      filePath = rootPath;
    } else {
      filePath = path.join(ROOT_DIR, 'index.html');
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Internal Server Error');
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    }
  });
});

if (process.env.VERCEL) {
  module.exports = server;
} else {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n==============================================`);
    console.log(`🚀 BLACKVEIL NullDash Core System running on:`);
    console.log(`👉 Client Portal: http://localhost:${PORT}/`);
    console.log(`👉 Admin Panel:   http://localhost:${PORT}/admin`);
    console.log(`==============================================\n`);
  });
}
