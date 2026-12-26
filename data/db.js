'use strict';
// SQLite-backed persistence. Requires Node.js 22.5+ (`node:sqlite`).
// Imports the old database.json once, then SQLite becomes the source of truth.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// Vercel's deployed filesystem is read-only; only /tmp is writable there.
const DB_FILE = process.env.SQLITE_PATH || (process.env.VERCEL
  ? path.join('/tmp', 'blackveil-licenses.sqlite')
  : path.join(__dirname, 'licenses.sqlite'));
const LEGACY_FILE = path.join(__dirname, 'database.json');
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const sql = new DatabaseSync(DB_FILE);
sql.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS settings (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS licenses (
    license_key TEXT PRIMARY KEY COLLATE NOCASE,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked','expired')),
    bound_hwid TEXT,
    device_model TEXT,
    device_os TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT,
    note TEXT NOT NULL DEFAULT '',
    features TEXT NOT NULL DEFAULT '{}',
    device_limit INTEGER NOT NULL DEFAULT 1 CHECK(device_limit BETWEEN 1 AND 20),
    devices TEXT NOT NULL DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT NOT NULL, license_key TEXT, details TEXT NOT NULL DEFAULT '{}', ip TEXT, created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);
  CREATE INDEX IF NOT EXISTS idx_licenses_expiry ON licenses(expires_at);
`);

// Safe additive migrations for existing SQLite databases.
for (const [name, definition] of [['device_limit', 'INTEGER NOT NULL DEFAULT 1'], ['devices', "TEXT NOT NULL DEFAULT '[]'"]]) {
  try { sql.exec(`ALTER TABLE licenses ADD COLUMN ${name} ${definition}`); } catch (e) { if (!String(e.message).includes('duplicate column')) throw e; }
}

const DEFAULT_DATA = {
  maintenance: { enabled: false, allowed_logins: ['owner','admin','test','BLVL-TEST-1234-5678'], blocked: false, title: 'maintenance', message: "we're doing maintenance. everything is paused until we're back." },
  global_features: { marker:{enabled:true,type:'BLACKVEIL'}, aimLag:{enabled:false,onFire:false,onScope:false}, fastLanding:{enabled:false,spot:'Peak'}, fastRevive:{enabled:false}, gloo:{enabled:false,yawDeg:180}, aimpoint:{enabled:false} },
  nodes: [
    {id:'sg1',name:'Singapore Node 01',flag:'🇸🇬',host:'sg1.nulldash.store',port:443,ping:24,status:'online',users:48},
    {id:'del1',name:'Delhi Node 02',flag:'🇮🇳',host:'del1.nulldash.store',port:443,ping:38,status:'online',users:29},
    {id:'fr1',name:'France Node 03',flag:'🇫🇷',host:'fr1.nulldash.store',port:443,ping:110,status:'online',users:12}
  ]
};
const getSetting = sql.prepare('SELECT value FROM settings WHERE name = ?');
const setSetting = sql.prepare('INSERT INTO settings(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value');
const selectKeys = sql.prepare('SELECT * FROM licenses ORDER BY rowid DESC');
const selectKey = sql.prepare('SELECT * FROM licenses WHERE license_key = ? COLLATE NOCASE');
const upsertKey = sql.prepare(`INSERT INTO licenses(license_key,status,bound_hwid,device_model,device_os,created_at,expires_at,note,features,device_limit,devices)
 VALUES(@key,@status,@bound_hwid,@device_model,@device_os,@created_at,@expires_at,@note,@features,@device_limit,@devices)
 ON CONFLICT(license_key) DO UPDATE SET status=excluded.status,bound_hwid=excluded.bound_hwid,device_model=excluded.device_model,device_os=excluded.device_os,created_at=excluded.created_at,expires_at=excluded.expires_at,note=excluded.note,features=excluded.features,device_limit=excluded.device_limit,devices=excluded.devices`);
function decodeKey(r) { if (!r) return null; let devices=[]; try { devices=JSON.parse(r.devices || '[]'); } catch {} if (!Array.isArray(devices)) devices=[]; if (!devices.length && r.bound_hwid) devices=[{hwid:r.bound_hwid,device_model:r.device_model||'Unknown Device',device_os:r.device_os||'Unknown OS',bound_at:r.created_at}]; return { key:r.license_key,status:r.status,bound_hwid:r.bound_hwid,device_model:r.device_model,device_os:r.device_os,created_at:r.created_at,expires_at:r.expires_at,note:r.note,features:JSON.parse(r.features || '{}'),device_limit:r.device_limit || 1,devices }; }
function saveKey(k) { upsertKey.run({key:k.key,status:k.status || 'active',bound_hwid:k.bound_hwid || null,device_model:k.device_model || null,device_os:k.device_os || null,created_at:k.created_at || new Date().toISOString(),expires_at:k.expires_at || null,note:k.note || '',features:JSON.stringify(k.features || {}),device_limit:Math.min(20,Math.max(1,Number(k.device_limit)||1)),devices:JSON.stringify(Array.isArray(k.devices)?k.devices:(k.bound_hwid?[{hwid:k.bound_hwid,device_model:k.device_model||'Unknown Device',device_os:k.device_os||'Unknown OS',bound_at:k.created_at||new Date().toISOString()}]:[]))}); }

// One-time migration from the previous JSON database.
if (!getSetting.get('migration_v1')) {
  let old = null;
  try { if (fs.existsSync(LEGACY_FILE)) old = JSON.parse(fs.readFileSync(LEGACY_FILE, 'utf8')); } catch (e) { console.error('Could not parse legacy database.json:', e.message); }
  const data = old || DEFAULT_DATA;
  sql.exec('BEGIN IMMEDIATE');
  try {
    setSetting.run('maintenance', JSON.stringify(data.maintenance || DEFAULT_DATA.maintenance));
    setSetting.run('global_features', JSON.stringify(data.global_features || DEFAULT_DATA.global_features));
    setSetting.run('nodes', JSON.stringify(data.nodes || DEFAULT_DATA.nodes));
    for (const k of (data.keys || [])) saveKey(k);
    setSetting.run('migration_v1', 'done');
    sql.exec('COMMIT');
  } catch (e) { sql.exec('ROLLBACK'); throw e; }
}
function readSetting(name, fallback) { const r = getSetting.get(name); if (!r) return fallback; try { return JSON.parse(r.value); } catch { return fallback; } }
function allData() { return { maintenance:readSetting('maintenance', DEFAULT_DATA.maintenance), global_features:readSetting('global_features', DEFAULT_DATA.global_features), nodes:readSetting('nodes', DEFAULT_DATA.nodes), keys:selectKeys.all().map(decodeKey) }; }

module.exports = {
  get: allData,
  update(fn) {
    sql.exec('BEGIN IMMEDIATE');
    try {
      const data = allData(); fn(data);
      setSetting.run('maintenance', JSON.stringify(data.maintenance));
      setSetting.run('global_features', JSON.stringify(data.global_features));
      setSetting.run('nodes', JSON.stringify(data.nodes));
      for (const k of data.keys || []) saveKey(k);
      sql.exec('COMMIT');
    } catch (e) { sql.exec('ROLLBACK'); throw e; }
    return allData();
  },
  findKey(key) { return decodeKey(selectKey.get(String(key || '').trim().toUpperCase())); },
  addKey(key) { saveKey(key); return this.findKey(key.key); },
  updateKey(key, updates) { const current = this.findKey(key); if (!current) return null; saveKey({...current,...updates,key:current.key}); return this.findKey(key); },
  deleteKey(key) { sql.prepare('DELETE FROM licenses WHERE license_key=? COLLATE NOCASE').run(String(key)); },
  getMaintenance() { return readSetting('maintenance', DEFAULT_DATA.maintenance); },
  setMaintenance(updates) { const current = this.getMaintenance(); const next = {...current,...updates}; setSetting.run('maintenance', JSON.stringify(next)); return {maintenance:next}; },
  audit(event, licenseKey = null, details = {}, ip = null) { sql.prepare('INSERT INTO audit_logs(event,license_key,details,ip,created_at) VALUES(?,?,?,?,?)').run(event, licenseKey, JSON.stringify(details), ip, new Date().toISOString()); },
  getAudit(limit = 100) { return sql.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(Math.min(500, Math.max(1, Number(limit)||100))).map(r => ({...r, details: JSON.parse(r.details || '{}')})); },
  clearAudit() { sql.prepare('DELETE FROM audit_logs').run(); },
  close() { sql.close(); }
};
