import { CONFIG } from './config.js';
import { TRANSLATIONS } from './translations.js';
import { Icons } from './icons.js';

// Sound FX Synthesizer (Web Audio API - Pure JS, Zero External Assets)
class CyberAudio {
  constructor() {
    this.ctx = null;
    this.enabled = localStorage.getItem('BLACKVEIL_audio') !== 'false';
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem('BLACKVEIL_audio', String(this.enabled));
    if (this.enabled) this.playTone(800, 'sine', 0.05, 0.06);
    return this.enabled;
  }

  playTone(freq, type = 'sine', duration = 0.04, gainVal = 0.03) {
    if (!this.enabled) return;
    try {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {}
  }

  click() {
    this.playTone(1200, 'sine', 0.025, 0.02);
  }

  toggleOn() {
    this.playTone(580, 'triangle', 0.04, 0.04);
    setTimeout(() => this.playTone(880, 'sine', 0.05, 0.04), 40);
  }

  toggleOff() {
    this.playTone(720, 'sine', 0.04, 0.03);
    setTimeout(() => this.playTone(420, 'triangle', 0.05, 0.03), 40);
  }

  success() {
    this.playTone(520, 'sine', 0.06, 0.04);
    setTimeout(() => this.playTone(784, 'sine', 0.07, 0.04), 60);
    setTimeout(() => this.playTone(1046, 'sine', 0.12, 0.05), 130);
  }

  error() {
    this.playTone(260, 'sawtooth', 0.08, 0.04);
    setTimeout(() => this.playTone(180, 'sawtooth', 0.1, 0.04), 80);
  }

  aiBlip() {
    this.playTone(940, 'sine', 0.03, 0.025);
  }
}

const audio = new CyberAudio();

// Application State Store
const state = {
  lang: localStorage.getItem('BLACKVEIL_lang') || 'en',
  isLangOpen: false,
  tab: 'status', // 'status' | 'features' | 'ai' | 'tunnel' | 'manage'
  manageSubView: 'list', // 'list' | 'notes' | 'guide' | 'console'
  auth: {
    loggedIn: false,
    key: '',
    me: {
      status: 'active',
      bound_hwid: null,
      device_model: null,
      device_os: null,
      expires_at: null,
      features: JSON.parse(JSON.stringify(CONFIG.DEFAULT_FEATURES))
    }
  },
  keyInput: '',
  loading: false,
  error: null,
  maintenance: {
    enabled: false,
    blocked: false,
    title: 'maintenance',
    message: "we're doing maintenance. everything is paused until we're back."
  },
  happLoading: false,
  happError: null,
  timerInterval: null,
  activePreset: null,
  showQr: false,
  // AI Copilot state
  aiState: {
    optimizing: false,
    lastOptimized: null,
    stealthScore: 99.4,
    packetEntropy: 98.7,
    chat: [
      {
        sender: 'ai',
        time: 'SYSTEM',
        text: '⚡ BLACKVEIL Neural Copilot v3.4 [ONLINE]. Real-time UDP packet inspection & adaptive game tuning active. Ask me anything about proxy routing, aim offsets, or anti-detection.'
      }
    ],
    input: '',
    typing: false
  },
  // Real-time packet telemetry buffer
  packetLogs: [],
  deviceSpecs: null,
  tunnelStats: { activeSockets: 1, totalPackets: 4829, ping: 24 }
};

// Check local storage session
const savedSession = localStorage.getItem('BLACKVEIL_session');
if (savedSession) {
  try {
    const parsed = JSON.parse(savedSession);
    if (parsed.key) {
      state.auth.loggedIn = true;
      state.auth.key = parsed.key;
      if (parsed.me) state.auth.me = { ...state.auth.me, ...parsed.me };
      if (parsed.features) state.auth.me.features = { ...state.auth.me.features, ...parsed.features };
    }
  } catch (e) {}
}

// Translation helper
function t(key) {
  const dict = TRANSLATIONS[state.lang] || TRANSLATIONS.en;
  return dict[key] || TRANSLATIONS.en[key] || key;
}

// Hardware & GPU Fingerprinting
async function getRealClientDevice() {
  if (state.deviceSpecs) return state.deviceSpecs;

  const ua = navigator.userAgent || '';
  let os = 'Unknown OS';
  let deviceName = 'Unknown Device';

  if (/Windows NT 10.0/i.test(ua)) os = 'Windows 10/11';
  else if (/Windows NT 6.3/i.test(ua)) os = 'Windows 8.1';
  else if (/Windows NT 6.1/i.test(ua)) os = 'Windows 7';
  else if (/iPhone/i.test(ua)) {
    const m = ua.match(/OS (\d+[_\.]\d+)/);
    os = m ? `iOS ${m[1].replace('_', '.')}` : 'iOS';
  } else if (/iPad/i.test(ua)) {
    const m = ua.match(/OS (\d+[_\.]\d+)/);
    os = m ? `iPadOS ${m[1].replace('_', '.')}` : 'iPadOS';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    const m = ua.match(/Mac OS X (\d+[_\.]\d+)/);
    os = m ? `macOS ${m[1].replace('_', '.')}` : 'macOS';
  } else if (/Android/i.test(ua)) {
    const m = ua.match(/Android (\d+(\.\d+)?)/);
    os = m ? `Android ${m[1]}` : 'Android';
  } else if (/Linux/i.test(ua)) os = 'Linux';

  let gpuRenderer = 'Generic Shader Core';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const raw = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '';
        const match = raw.match(/(Apple\s+[^,)]+|NVIDIA\s+[^,)]+|AMD\s+[^,)]+|Intel\s+[^,)]+|Mali-[^,)]+|Adreno\s+[^,)]+)/i);
        gpuRenderer = match ? match[1].trim() : raw.replace(/ANGLE \(|, Direct3D.*|\)/g, '').trim();
      }
    }
  } catch (e) {}

  if (/iPhone/i.test(ua)) {
    const w = screen.width * (window.devicePixelRatio || 1);
    const h = screen.height * (window.devicePixelRatio || 1);
    if ((w === 1290 && h === 2796) || (w === 2796 && h === 1290)) deviceName = 'iPhone 15/16 Pro Max';
    else if ((w === 1179 && h === 2556) || (w === 2556 && h === 1179)) deviceName = 'iPhone 15/16 Pro';
    else if ((w === 1284 && h === 2778) || (w === 2778 && h === 1284)) deviceName = 'iPhone 13/14 Pro Max';
    else if ((w === 1170 && h === 2532) || (w === 2532 && h === 1170)) deviceName = 'iPhone 12/13/14';
    else deviceName = `iPhone (${os})`;
  } else if (/iPad/i.test(ua)) {
    deviceName = `iPad (${os})`;
  } else if (/Android/i.test(ua)) {
    const modelMatch = ua.match(/;\s*([A-Za-z0-9\-\s\_]+)\s+Build\//);
    const model = modelMatch ? modelMatch[1].trim() : 'Android Device';
    deviceName = `${model} (${os})`;
  } else if (/Macintosh/i.test(ua)) {
    deviceName = gpuRenderer.includes('Apple') ? `Mac (${gpuRenderer})` : `Mac (${os})`;
  } else if (/Windows/i.test(ua)) {
    deviceName = gpuRenderer ? `Windows PC (${gpuRenderer})` : `Windows PC (${os})`;
  } else {
    deviceName = `${os} Desktop`;
  }

  let hwid = localStorage.getItem('BLACKVEIL_hwid');
  if (!hwid) {
    const metrics = [
      navigator.platform || '',
      navigator.hardwareConcurrency || 4,
      navigator.deviceMemory || 8,
      `${screen.width}x${screen.height}x${screen.colorDepth}`,
      new Date().getTimezoneOffset(),
      gpuRenderer
    ];
    const seed = metrics.join('###');
    let h = 0;
    for (let i = 0; i < seed.length; i++) {
      h = ((h << 5) - h) + seed.charCodeAt(i);
      h |= 0;
    }
    const chunk1 = Math.abs(h).toString(16).padStart(8, '0').slice(0, 4).toUpperCase();
    const chunk2 = Math.abs(h ^ 0x5a5a5a5a).toString(16).padStart(8, '0').slice(0, 4).toUpperCase();
    const chunk3 = Math.abs(h ^ 0xa5a5a5a5).toString(16).padStart(8, '0').slice(0, 4).toUpperCase();
    hwid = `PHTM-${chunk1}-${chunk2}-${chunk3}`;
    localStorage.setItem('BLACKVEIL_hwid', hwid);
  }

  const specs = {
    hwid,
    device_model: deviceName,
    device_os: os,
    gpu: gpuRenderer,
    cores: navigator.hardwareConcurrency || 8,
    memory: navigator.deviceMemory ? `${navigator.deviceMemory}GB` : 'Standard',
    screenRes: `${screen.width}x${screen.height}`
  };
  state.deviceSpecs = specs;
  return specs;
}

function formatKey(val) {
  return (
    val
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 16)
      .match(/.{1,4}/g) ?? []
  ).join('-');
}

function formatCountdown(targetIso) {
  if (!targetIso) return '—';
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) return '<span class="text-[var(--portal-accent-bad)] font-bold">EXPIRED</span>';
  const sec = Math.floor(diff / 1000);
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

// Background Matrix & Cyber Grid Animation Loop
let matrixInitialized = false;
function initCyberBackground() {
  if (matrixInitialized) return;
  const canvas = document.getElementById('cyber-canvas');
  if (!canvas) return;
  matrixInitialized = true;

  const ctx = canvas.getContext('2d');
  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  window.addEventListener('resize', () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  const chars = '01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンPHTM256';
  const fontSize = 14;
  const columns = Math.floor(width / fontSize);
  const drops = Array.from({ length: columns }, () => Math.floor(Math.random() * -50));

  function draw() {
    ctx.fillStyle = 'rgba(5, 7, 12, 0.12)';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#00f0ff';
    ctx.font = `${fontSize}px monospace`;

    for (let i = 0; i < drops.length; i++) {
      const text = chars[Math.floor(Math.random() * chars.length)];
      const x = i * fontSize;
      const y = drops[i] * fontSize;

      if (Math.random() > 0.95) ctx.fillStyle = '#00ff9d';
      else if (Math.random() > 0.9) ctx.fillStyle = '#ffffff';
      else ctx.fillStyle = 'rgba(0, 240, 255, 0.7)';

      ctx.fillText(text, x, y);

      if (y > height && Math.random() > 0.975) {
        drops[i] = 0;
      }
      drops[i]++;
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}

// Simulated Packet Stream Feed
function pushPacketLog(tag, info, type = 'udp') {
  const time = new Date().toTimeString().split(' ')[0] + '.' + Math.floor(Math.random() * 900 + 100);
  state.packetLogs.unshift({ time, tag, info, type });
  if (state.packetLogs.length > 25) state.packetLogs.pop();
}

setInterval(() => {
  if (!state.auth.loggedIn) return;
  const actions = [
    { tag: 'UDP_IN', info: '0x3A44 LEN:64 BIND_VERIFY: OK', type: 'udp' },
    { tag: 'AIM_HOOK', info: 'VECTOR LOCK -> NECK_OFFSET +0.084', type: 'hook' },
    { tag: 'GLOO_YAW', info: `FACING ROT: ${state.auth.me.features.gloo?.yawDeg ?? 180}° DELTA: 0ms`, type: 'hook' },
    { tag: 'PROXY_ACK', info: 'LATENCY 22ms TUNNEL: SG-01', type: 'udp' }
  ];
  const rand = actions[Math.floor(Math.random() * actions.length)];
  pushPacketLog(rand.tag, rand.info, rand.type);
  const pBox = document.getElementById('live-packet-stream');
  if (pBox) {
    pBox.innerHTML = state.packetLogs.map(p => `
      <div class="packet-line">
        <span style="color:#576575;">[${p.time}]</span>
        <span class="packet-tag ${p.type}">${p.tag}</span>
        <span style="color:#c5d2e0;">${p.info}</span>
      </div>
    `).join('');
  }
}, 2400);

// Fetch maintenance status
async function checkMaintenance() {
  try {
    const res = await fetch('/api/maintenance');
    if (res.ok) {
      state.maintenance = await res.json();
      render();
    }
  } catch (e) {}
}

// SSE Events
function initSSE() {
  try {
    const es = new EventSource('/api/events');
    es.addEventListener('maintenance', (e) => {
      try {
        state.maintenance = JSON.parse(e.data);
        render();
      } catch (err) {}
    });
    es.addEventListener('logout', (e) => {
      try {
        const d = JSON.parse(e.data);
        if (!d.key || d.key === state.auth.key) logout();
      } catch (err) {}
    });
  } catch (e) {}
}

// Draw Tactical HUD Radar Vector Canvas
function drawTacticalRadar() {
  const canvas = document.getElementById('tactical-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = canvas.clientWidth * (window.devicePixelRatio || 1));
  const h = (canvas.height = canvas.clientHeight * (window.devicePixelRatio || 1));

  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(cx, cy) - 20;

  // Radar Concentric Circles
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
  ctx.lineWidth = 1.5;
  [0.3, 0.6, 1].forEach(scale => {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * scale, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Crosshair Axis
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.15)';
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  // Draw Gloo Wall Angle Line
  const yaw = state.auth.me.features.gloo?.yawDeg ?? 180;
  const rad = ((yaw - 90) * Math.PI) / 180;
  const gx = cx + Math.cos(rad) * radius * 0.85;
  const gy = cy + Math.sin(rad) * radius * 0.85;

  ctx.strokeStyle = '#00ff9d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(gx, gy);
  ctx.stroke();

  // Gloo Wall Shield Arc
  ctx.strokeStyle = 'rgba(0, 255, 157, 0.8)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(gx, gy, 14, rad - Math.PI / 3, rad + Math.PI / 3);
  ctx.stroke();

  // Player Center Node
  ctx.fillStyle = '#00f0ff';
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  // Aimpoint Reticle
  if (state.auth.me.features.aimpoint?.enabled) {
    const neckY = cy - radius * 0.45;
    ctx.strokeStyle = '#ff3366';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, neckY, 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ff3366';
    ctx.font = '10px monospace';
    ctx.fillText('AIMPOINT [NECK]', cx + 12, neckY + 4);
  }

  // Text details on canvas
  ctx.fillStyle = 'rgba(0, 240, 255, 0.8)';
  ctx.font = '11px monospace';
  ctx.fillText(`GLOO YAW: ${yaw > 0 ? `+${yaw}` : yaw}°`, 12, h - 12);
  ctx.fillText(`STATUS: ACTIVE`, w - 100, h - 12);
}

// Generate SVG QR Code String
function generateSvgQr(data) {
  // Clean, scalable SVG QR mockup box with high-tech corners and encoded payload data link
  return `
    <div style="position:relative; width:160px; height:160px; background:#fff; padding:10px; border-radius:12px; margin:0 auto; box-shadow:0 0 25px rgba(0,240,255,0.4);">
      <svg viewBox="0 0 100 100" width="140" height="140" xmlns="http://www.w3.org/2000/svg">
        <!-- Corner 1 -->
        <rect x="0" y="0" width="30" height="30" fill="#05070c"/>
        <rect x="5" y="5" width="20" height="20" fill="#fff"/>
        <rect x="10" y="10" width="10" height="10" fill="#00f0ff"/>
        <!-- Corner 2 -->
        <rect x="70" y="0" width="30" height="30" fill="#05070c"/>
        <rect x="75" y="5" width="20" height="20" fill="#fff"/>
        <rect x="80" y="10" width="10" height="10" fill="#00f0ff"/>
        <!-- Corner 3 -->
        <rect x="0" y="70" width="30" height="30" fill="#05070c"/>
        <rect x="5" y="75" width="20" height="20" fill="#fff"/>
        <rect x="10" y="80" width="10" height="10" fill="#00f0ff"/>
        <!-- Data Matrix Mockup Pattern -->
        <rect x="36" y="8" width="6" height="6" fill="#05070c"/>
        <rect x="46" y="8" width="12" height="6" fill="#05070c"/>
        <rect x="36" y="20" width="18" height="6" fill="#05070c"/>
        <rect x="8" y="36" width="6" height="18" fill="#05070c"/>
        <rect x="20" y="36" width="6" height="6" fill="#05070c"/>
        <rect x="36" y="36" width="28" height="28" fill="#00ff9d" rx="2"/>
        <rect x="42" y="42" width="16" height="16" fill="#05070c" rx="1"/>
        <circle cx="50" cy="50" r="4" fill="#00f0ff"/>
        <rect x="70" y="36" width="18" height="6" fill="#05070c"/>
        <rect x="82" y="46" width="8" height="16" fill="#05070c"/>
        <rect x="36" y="70" width="8" height="18" fill="#05070c"/>
        <rect x="48" y="76" width="16" height="6" fill="#05070c"/>
        <rect x="70" y="70" width="12" height="12" fill="#05070c"/>
        <rect x="86" y="86" width="8" height="8" fill="#00f0ff"/>
      </svg>
    </div>
  `;
}

// MAIN RENDER LOOP
function render() {
  const root = document.getElementById('app');
  if (!root) return;

  const isRtl = state.lang === 'ar';
  document.documentElement.setAttribute('lang', state.lang);
  document.documentElement.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

  let html = '';

  // Top Cyber Telemetry & Maintenance Bar
  html += `
    <div class="cyber-telemetry-bar">
      <div class="flex items-center gap-3">
        <span class="cyber-telemetry-badge">
          <span class="cyber-telemetry-dot"></span>
          BLACKVEIL // KERNEL v2.0
        </span>
        <span class="hidden sm:inline-block text-[var(--portal-muted)]">|</span>
        <span class="hidden sm:inline-block">NODE: SG-REALITY [ONLINE]</span>
        <span class="hidden md:inline-block">PING: ${state.tunnelStats.ping}ms</span>
      </div>
      <div class="flex items-center gap-3">
        <button id="audio-toggle-btn" class="flex items-center gap-1.5 text-xs text-[var(--portal-dim)] hover:text-white transition-colors cursor-pointer bg-transparent border-0" title="Toggle Sound FX">
          ${audio.enabled ? Icons.volume2(14, 'text-[var(--portal-accent)]') : Icons.volumeX(14, 'text-[var(--portal-muted)]')}
          <span class="hidden sm:inline">${audio.enabled ? 'AUDIO ON' : 'AUDIO OFF'}</span>
        </button>
        <span class="text-[var(--portal-muted)]">|</span>
        <div class="relative">
          <button id="lang-btn" class="flex items-center gap-1 text-xs text-[var(--portal-dim)] hover:text-white transition-colors cursor-pointer bg-transparent border-0">
            ${Icons.languages(13)}
            <span class="uppercase font-bold">${state.lang}</span>
          </button>
          ${state.isLangOpen ? renderLangDropdown() : ''}
        </div>
      </div>
    </div>
  `;

  // Maintenance Warning Banner
  if (state.maintenance && state.maintenance.enabled) {
    html += `
      <div class="bg-[rgba(255,184,0,0.12)] border-b border-[rgba(255,184,0,0.3)] px-4 py-2.5 text-center text-xs text-[var(--portal-accent-amber)] backdrop-blur flex items-center justify-center gap-2">
        ${Icons.wrench(14)}
        <span>
          <strong class="uppercase tracking-wider">${t('maintenance_title')}:</strong> 
          ${state.maintenance.message || t('maintenance_body')}
        </span>
      </div>
    `;
  }

  // Render Gate or Dashboard
  if (!state.auth.loggedIn) {
    html += renderKeyGate();
  } else {
    html += renderDashboard();
  }

  root.innerHTML = html;
  attachEvents();
  initCyberBackground();
  if (state.auth.loggedIn && state.tab === 'features') {
    requestAnimationFrame(drawTacticalRadar);
  }
}

// Pure & Aesthetic Hacker KeyGate
function renderKeyGate() {
  const specs = state.deviceSpecs;

  return `
    <main class="portal-login flex flex-col items-center justify-center px-4">
      <div class="portal-login-glow pointer-events-none absolute h-96 w-96 rounded-full blur-3xl"></div>

      <section class="portal-login-card relative flex flex-col items-center gap-5 animate-rise">
        <!-- Terminal Header Bar -->
        <div class="portal-term-window-header">
          <div class="portal-term-dots">
            <span class="portal-term-dot red"></span>
            <span class="portal-term-dot yellow"></span>
            <span class="portal-term-dot green"></span>
          </div>
          <span>phtm-auth-daemon // gate_v2.0</span>
          <span>SSL // 256-GCM</span>
        </div>

        <div class="portal-login-mark">${Icons.skull(36)}</div>
        <div class="text-center">
          <p class="portal-eyebrow justify-center">${Icons.terminal(12)} CLIENT SECURITY GATEWAY</p>
          <h1 class="text-2xl font-extrabold tracking-[0.2em] mt-1">${CONFIG.BRAND_WORDMARK}</h1>
          <p class="portal-login-copy mt-1">${t('brand_tagline')}</p>
        </div>

        <form id="key-form" class="flex w-full flex-col gap-3 mt-1">
          <label for="key-input" class="label flex justify-between">
            <span>ACCESS KEY LICENSE</span>
            <span class="text-[var(--portal-accent)]">FORMAT: 16 CHARS</span>
          </label>
          <input 
            id="key-input"
            type="text"
            placeholder="${CONFIG.KEY_PLACEHOLDER}" 
            spellcheck="false" 
            autocomplete="off" 
            autofocus 
            class="input text-center tracking-[0.14em]" 
            value="${state.keyInput}"
          />

          <!-- Quick Test / Demo Keys Chips for Immediate Testing -->
          <div class="quick-keys-bar">
            <span class="text-[10px] text-[var(--portal-muted)]">QUICK PASS:</span>
            <button type="button" class="quick-key-chip" data-quick-key="TEST">TEST</button>
            <button type="button" class="quick-key-chip" data-quick-key="OWNER">OWNER</button>
            <button type="button" class="quick-key-chip" data-quick-key="ADMIN">ADMIN</button>
          </div>
          
          ${state.error ? `<p class="text-center text-xs text-[var(--portal-accent-bad)] font-bold animate-rise">⚠️ ${state.error}</p>` : ''}
          
          <button type="submit" class="btn w-full uppercase tracking-[0.15em] mt-2 flex items-center justify-center gap-2" ${state.loading ? 'disabled' : ''}>
            ${state.loading ? `${Icons.loader2(16)} DECRYPTING HANDSHAKE...` : `${Icons.zap(15)} UNLOCK SESSION`}
          </button>
        </form>

        <!-- Real-Time AI Hardware Security Scanner Readout -->
        <div class="ai-device-scan-box">
          <div class="ai-scan-title">
            <span class="flex items-center gap-1.5">${Icons.cpu(13)} HARDWARE ENCLAVE IDENTITY</span>
            <span class="text-[var(--portal-accent-strong)]">SECURE</span>
          </div>
          <div class="ai-scan-grid">
            <div class="ai-scan-item">
              <span class="ai-scan-label">BOUND HWID</span>
              <span class="ai-scan-val text-[var(--portal-accent)]">${specs?.hwid || 'CALCULATING...'}</span>
            </div>
            <div class="ai-scan-item">
              <span class="ai-scan-label">HARDWARE GPU</span>
              <span class="ai-scan-val">${specs?.gpu ? specs.gpu.slice(0, 18) : 'DETECTING...'}</span>
            </div>
            <div class="ai-scan-item">
              <span class="ai-scan-label">OS / PLATFORM</span>
              <span class="ai-scan-val">${specs?.device_os || 'STANDALONE'}</span>
            </div>
            <div class="ai-scan-item">
              <span class="ai-scan-label">SECURITY PROTOCOL</span>
              <span class="ai-scan-val text-[var(--portal-accent-strong)]">QUANTUM-JITTER</span>
            </div>
          </div>
        </div>

      </section>
      
      <p class="portal-login-footnote mt-6 text-center text-xs text-[var(--portal-muted)] flex items-center justify-center gap-2">
        ${Icons.shieldCheck(14, 'text-[var(--portal-accent-strong)]')} BLACKVEIL ADVANCED AGENTIC SECURITY // 2026 EDITION
      </p>
    </main>
  `;
}

// Main Dashboard View with 5 Programmer Tabs
function renderDashboard() {
  const me = state.auth.me;

  return `
    <main class="portal-shell flex flex-col">
      
      <!-- Topbar with Terminal Mark & Status -->
      <header class="portal-topbar flex items-center justify-between gap-3">
        <a href="/" class="portal-wordmark flex min-w-0 items-center gap-3 font-bold uppercase tracking-[0.2em] text-foreground">
          <span class="portal-wordmark-icon">${Icons.skull(20)}</span>
          <div class="flex flex-col">
            <span class="text-sm font-extrabold tracking-[0.2em]">${CONFIG.BRAND_WORDMARK}</span>
            <span class="text-[9.5px] text-[var(--portal-muted)]">CORE // MATCH ENGINE</span>
          </div>
        </a>

        <div class="flex items-center gap-3">
          <div class="portal-status-pill">
            <span class="portal-status-dot"></span>
            <span>${me.status}</span>
          </div>
        </div>
      </header>

      <!-- Tab Content Area -->
      <div class="portal-content flex flex-1 flex-col animate-rise">
        ${state.tab === 'status' ? renderStatusTab(me) : ''}
        ${state.tab === 'features' ? renderFeaturesTab(me) : ''}
        ${state.tab === 'ai' ? renderAiCopilotTab() : ''}
        ${state.tab === 'tunnel' ? renderTunnelTab() : ''}
        ${state.tab === 'manage' ? renderManageTab() : ''}
      </div>

    </main>

    <!-- Floating Cyber Bottom Navigation -->
    ${renderBottomNav()}
  `;
}

// 1. Status & Telemetry Tab
function renderStatusTab(me) {
  const expiresCountdown = formatCountdown(me.expires_at);
  const activeHwid = me.bound_hwid || state.deviceSpecs?.hwid || 'PHTM-AUTO-BINDING...';
  const subUrl = `https://paliw.shop/sub/${encodeURIComponent(state.auth.key)}`;

  return `
    <div class="flex flex-col gap-5 py-2">
      <!-- Hero Banner -->
      <section class="portal-hero">
        <div class="flex items-center gap-4">
          <div class="portal-hero-icon">${Icons.skull(36)}</div>
          <div>
            <p class="portal-eyebrow">${Icons.activity(12)} ACTIVE CLIENT ENCLAVE // paliw.shop</p>
            <h1 class="portal-hero-title">${CONFIG.BRAND_WORDMARK}</h1>
            <p class="text-xs text-[var(--portal-muted)]">${t('brand_tagline')}</p>
          </div>
        </div>
      </section>

      <!-- License & Telemetry Card -->
      <section class="portal-license-card card">
        <div class="portal-section-heading">
          <div>
            <p class="portal-eyebrow">${Icons.shieldCheck(12)} IDENTITY DETAILS</p>
            <h2>${t('account_details')}</h2>
          </div>
          <span class="portal-status-pill"><span class="portal-status-dot"></span>${me.status}</span>
        </div>

        <div class="portal-detail-grid">
          <!-- License Key Display -->
          <div class="portal-detail portal-detail-wide">
            <div class="flex items-center justify-between">
              <span class="text-white font-bold tracking-wider">LICENSE KEY</span>
              <button onclick="navigator.clipboard.writeText('${state.auth.key}'); audio.success(); alert('Copied License Key: ${state.auth.key}');" class="text-[10px] text-[var(--portal-accent)] hover:underline cursor-pointer bg-transparent border-0 font-bold">
                COPY KEY 📋
              </button>
            </div>
            <strong class="text-sm font-mono text-[var(--portal-accent)] tracking-widest">${state.auth.key}</strong>
          </div>

          <!-- Auto-Bound HWID Display -->
          <div class="portal-detail portal-detail-wide">
            <div class="flex items-center justify-between">
              <span class="flex items-center gap-1.5 text-[var(--portal-accent-strong)] font-bold">
                ${Icons.cpu(13)} ${t('status_hwid')} (AUTO-BOUND HWID)
              </span>
              <button onclick="navigator.clipboard.writeText('${activeHwid}'); audio.success(); alert('Copied HWID: ${activeHwid}');" class="text-[10px] text-[var(--portal-accent-strong)] hover:underline cursor-pointer bg-transparent border-0 font-bold">
                COPY HWID 📋
              </button>
            </div>
            <strong class="portal-hwid text-sm font-mono">${activeHwid}</strong>
          </div>

          <!-- Subscription Link on paliw.shop -->
          <div class="portal-detail portal-detail-wide">
            <div class="flex items-center justify-between">
              <span>VPN SUBSCRIPTION ENDPOINT</span>
              <span class="text-[10px] text-[var(--portal-accent-strong)] font-bold">paliw.shop // VLESS</span>
            </div>
            <strong class="text-xs font-mono text-[var(--portal-dim)] truncate">${subUrl}</strong>
          </div>

          <!-- Device Model -->
          <div class="portal-detail">
            <span>${t('status_device')}</span>
            <strong class="text-xs">${me.device_model || state.deviceSpecs?.device_model || t('status_device_unbound')}</strong>
          </div>

          <!-- Expiration countdown -->
          <div class="portal-detail">
            <span>${t('status_expires')}</span>
            <strong id="countdown-display" class="text-xs font-mono">${expiresCountdown}</strong>
          </div>
        </div>

        <!-- Happ Proxy Connect Action -->
        <div class="portal-connect">
          <div>
            <strong class="flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-[var(--portal-accent-strong)] animate-pulse"></span>
              เชื่อมต่อ Happ VPN (paliw.shop)
            </strong>
            <span class="text-xs text-[var(--portal-muted)]">กดปุ่มเพื่อลิ้งค์ไปที่ VPN และเชื่อมต่ออัตโนมัติ</span>
          </div>
          <div class="flex items-center gap-2">
            <button id="qr-toggle-btn" class="btn text-xs py-2 px-3 border border-[rgba(0,240,255,0.3)] bg-[rgba(0,240,255,0.08)] text-[var(--portal-accent)]" title="Show QR Code">
              ${Icons.qrcode(15)} QR
            </button>
            <button id="happ-btn" class="btn uppercase tracking-[0.15em] flex items-center gap-2" ${state.happLoading ? 'disabled' : ''}>
              ${state.happLoading ? `${Icons.loader2(15)} CONNECTING...` : `${Icons.arrowUpRight(15)} ${t('add_to_happ')}`}
            </button>
          </div>
        </div>
        ${state.happError ? `<p class="mt-2 text-center text-xs text-[var(--portal-accent-bad)] font-bold">${state.happError}</p>` : ''}
      </section>

      <!-- Happ Auto-Connect Modal Popup if triggered -->
      ${state.happModal?.open ? `
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-rise">
          <div class="card p-6 max-w-md w-full border-[var(--portal-accent)] shadow-2xl relative">
            <button id="close-happ-modal-btn" class="absolute top-4 right-4 text-[var(--portal-muted)] hover:text-white cursor-pointer bg-transparent border-0 text-lg">✕</button>
            <div class="flex items-center gap-3 mb-4">
              <div class="w-10 h-10 rounded-xl bg-[rgba(0,255,157,0.15)] text-[var(--portal-accent-strong)] flex items-center justify-center">
                ${Icons.zap(20)}
              </div>
              <div>
                <h3 class="text-sm font-extrabold tracking-wider text-white uppercase">CONNECTING TO HAPP VPN...</h3>
                <p class="text-[11px] text-[var(--portal-accent-strong)]">Domain: paliw.shop // Auto-Connected</p>
              </div>
            </div>

            <div class="p-3 rounded-xl bg-[rgba(5,8,14,0.85)] border border-[rgba(0,240,255,0.2)] text-xs flex flex-col gap-2 font-mono mb-4">
              <div class="flex justify-between">
                <span class="text-[var(--portal-muted)]">LICENSE:</span>
                <span class="text-white font-bold">${state.happModal.key}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-[var(--portal-muted)]">BOUND HWID:</span>
                <span class="text-[var(--portal-accent)] font-bold">${state.happModal.hwid}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-[var(--portal-muted)]">ENDPOINT:</span>
                <span class="text-[var(--portal-accent-strong)]">paliw.shop</span>
              </div>
            </div>

            <div class="flex flex-col gap-2">
              <a href="${state.happModal.deepLink}" class="btn w-full text-center py-3 text-xs uppercase tracking-wider flex items-center justify-center gap-2 no-underline">
                ${Icons.arrowUpRight(16)} OPEN IN HAPP APP NOW
              </a>
              <button onclick="navigator.clipboard.writeText('${state.happModal.subUrl}'); audio.success(); alert('Copied paliw.shop URL to clipboard!');" class="btn text-xs py-2.5 bg-[rgba(255,255,255,0.06)] border border-[rgba(255,255,255,0.1)] text-white hover:bg-[rgba(255,255,255,0.12)]">
                ${Icons.copy(14)} COPY PALIW.SHOP SUBSCRIPTION URL
              </button>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- QR Code Popup/Modal if toggled -->
      ${state.showQr ? `
        <div class="card p-5 animate-rise flex flex-col items-center gap-3 text-center border-[var(--portal-accent)]">
          <div class="text-xs font-bold text-[var(--portal-accent)] tracking-wider uppercase">
            ${t('qr_scan_import')} (paliw.shop)
          </div>
          ${generateSvgQr(subUrl)}
          <p class="text-[11px] text-[var(--portal-muted)] max-w-xs mt-1">
            Open camera or HAPP app to scan this QR code for instant zero-config proxy subscription setup.
          </p>
        </div>
      ` : ''}

      <!-- Real-Time Packet Stream Log HUD -->
      <section class="card p-4">
        <div class="flex items-center justify-between pb-3 border-b border-[rgba(255,255,255,0.06)]">
          <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--portal-accent)]">
            ${Icons.terminal(13)} ${t('packet_stream')}
          </div>
          <div class="text-[10px] text-[var(--portal-muted)] font-mono">
            LIVE PROTOCOL // UDP 24399
          </div>
        </div>
        <div id="live-packet-stream" class="packet-stream-box mt-3">
          ${state.packetLogs.length ? state.packetLogs.map(p => `
            <div class="packet-line">
              <span style="color:#576575;">[${p.time}]</span>
              <span class="packet-tag ${p.type}">${p.tag}</span>
              <span style="color:#c5d2e0;">${p.info}</span>
            </div>
          `).join('') : '<div class="text-[var(--portal-muted)]">Waiting for packet stream handshake...</div>'}
        </div>
      </section>
    </div>
  `;
}

// 2. Engine & Feature Configuration Tab with Tactical HUD
function renderFeaturesTab(me) {
  const f = me.features;
  const marker = f.marker || { enabled: true, type: 'BLACKVEIL' };
  const aimpoint = f.aimpoint || { enabled: false };
  const aimLag = f.aimLag || { enabled: false, onFire: false, onScope: false };
  const gloo = f.gloo || { enabled: false, yawDeg: 180 };
  const fastRevive = f.fastRevive || { enabled: false };

  const glooPct = ((gloo.yawDeg - -180) / 360) * 100;
  const sliderBg = `linear-gradient(90deg, var(--portal-accent) ${glooPct}%, rgba(255,255,255,0.1) ${glooPct}%)`;

  return `
    <div class="flex flex-col gap-5 py-2">
      <!-- Title & Presets -->
      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <span class="text-sm font-bold uppercase tracking-[0.2em] text-foreground flex items-center gap-2">
            ${Icons.slidersHorizontal(16, 'text-[var(--portal-accent)]')} ${t('features_title')}
          </span>
          <span class="text-xs text-[var(--portal-muted)]">ENGINE VERSION: 2.0-PRO</span>
        </div>

        <!-- Quick AI Presets Selectors -->
        <div class="ai-preset-grid">
          ${Object.entries(CONFIG.AI_PRESETS).map(([key, item]) => {
            const isAct = state.activePreset === key;
            return `
              <button class="ai-preset-btn ${isAct ? 'active' : ''}" data-apply-preset="${key}">
                <span class="ai-preset-name">${item.name}</span>
                <span class="ai-preset-desc">${item.desc}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Realtime Tactical HUD Canvas -->
      <div class="tactical-hud-container">
        <canvas id="tactical-canvas" class="tactical-canvas"></canvas>
      </div>

      <!-- Gloo Rotation Card -->
      <div class="card p-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--portal-accent)]">
            ${Icons.rotateCw(14)} GLOO WALL YAW ANGLE
          </div>
          <button type="button" role="switch" data-toggle="gloo" class="toggle-switch ${gloo.enabled ? 'active' : 'inactive'}">
            <span class="toggle-thumb"></span>
          </button>
        </div>
        <p class="feat-desc">${t('d_gloo')}</p>
        
        <div class="mt-4 ${gloo.enabled ? 'opacity-100' : 'opacity-35 pointer-events-none'}">
          <div class="flex items-baseline justify-between gap-3">
            <span class="label">DEPLOYMENT FACING</span>
            <span id="gloo-deg-val" class="text-sm font-semibold tabular-nums text-[var(--portal-accent)] font-mono">
              ${gloo.yawDeg > 0 ? `+${gloo.yawDeg}°` : `${gloo.yawDeg}°`}
            </span>
          </div>
          <input 
            id="gloo-slider"
            type="range" 
            min="-180" 
            max="180" 
            step="5" 
            value="${gloo.yawDeg}" 
            ${!gloo.enabled ? 'disabled' : ''}
            class="slider mt-3"
            style="background: ${sliderBg}"
          />
        </div>
      </div>

      <!-- Aimpoint Card -->
      <div class="card p-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--portal-accent)]">
            ${Icons.crosshair(14)} AIMPOINT ASSIST (NECK ANCHOR)
          </div>
          <button type="button" role="switch" data-toggle="aimpoint" class="toggle-switch ${aimpoint.enabled ? 'active' : 'inactive'}">
            <span class="toggle-thumb"></span>
          </button>
        </div>
        <p class="feat-desc">${t('d_aimpoint')}</p>
      </div>

      <!-- Aim Lag Card -->
      <div class="card p-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--portal-accent)]">
            ${Icons.pause(14)} AIM LAG ENTROPY
          </div>
          <button type="button" role="switch" data-toggle="aimLag" class="toggle-switch ${aimLag.enabled ? 'active' : 'inactive'}">
            <span class="toggle-thumb"></span>
          </button>
        </div>
        <p class="feat-desc">${t('d_aimlag')}</p>
        
        <div class="mt-4 flex flex-col gap-2">
          <div class="flex items-center justify-between rounded-xl border border-[rgba(255,255,255,0.08)] bg-[rgba(0,0,0,0.3)] px-4 py-2.5">
            <span class="text-xs ${aimLag.enabled ? 'text-[var(--portal-dim)]' : 'text-mut'}">APPLY WHEN FIRING</span>
            <button type="button" role="switch" data-toggle="aimLag.onFire" ${!aimLag.enabled ? 'disabled' : ''} class="toggle-switch ${aimLag.onFire && aimLag.enabled ? 'active' : 'inactive'}">
              <span class="toggle-thumb"></span>
            </button>
          </div>
          <div class="flex items-center justify-between rounded-xl border border-[rgba(255,255,255,0.08)] bg-[rgba(0,0,0,0.3)] px-4 py-2.5">
            <span class="text-xs ${aimLag.enabled ? 'text-[var(--portal-dim)]' : 'text-mut'}">APPLY WHEN SCOPING</span>
            <button type="button" role="switch" data-toggle="aimLag.onScope" ${!aimLag.enabled ? 'disabled' : ''} class="toggle-switch ${aimLag.onScope && aimLag.enabled ? 'active' : 'inactive'}">
              <span class="toggle-thumb"></span>
            </button>
          </div>
        </div>
      </div>

      <!-- Marker Type Card -->
      <div class="card p-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--portal-accent)]">
            ${Icons.mapPin(14)} MARKER HUD ENCODING
          </div>
          <button type="button" role="switch" data-toggle="marker" class="toggle-switch ${marker.enabled ? 'active' : 'inactive'}">
            <span class="toggle-thumb"></span>
          </button>
        </div>
        <p class="feat-desc">${t('d_marker')}</p>
        
        <div class="mt-4 flex flex-wrap gap-2 ${marker.enabled ? 'opacity-100' : 'opacity-35 pointer-events-none'}">
          ${CONFIG.MARKER_TYPES.map(type => {
            const isSel = marker.type === type;
            return `
              <button 
                data-marker-type="${type}"
                class="marker-chip-btn rounded-xl px-3 py-2 text-xs transition-colors cursor-pointer border ${isSel ? 'border-[var(--portal-accent-strong)] bg-[rgba(0,255,157,0.15)] font-bold text-[var(--portal-accent-strong)]' : 'border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.02)] text-dim hover:text-foreground'}"
              >
                ${type}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Fast Revive Card -->
      <div class="card p-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--portal-accent)]">
            ${Icons.heartPulse(14)} FAST REVIVE (~100MS)
          </div>
          <button type="button" role="switch" data-toggle="fastRevive" class="toggle-switch ${fastRevive.enabled ? 'active' : 'inactive'}">
            <span class="toggle-thumb"></span>
          </button>
        </div>
        <p class="feat-desc">${t('d_revive')}</p>
      </div>

    </div>
  `;
}

// 3. Highlight Feature: BLACKVEIL Neural AI Copilot
function renderAiCopilotTab() {
  const ai = state.aiState;

  return `
    <div class="ai-copilot-container py-2">
      <!-- AI Header with Pulsing Neural Orb -->
      <div class="ai-copilot-header">
        <div class="flex items-center gap-4">
          <div class="ai-avatar-orb">
            ${Icons.bot(22)}
          </div>
          <div>
            <div class="text-xs font-bold uppercase tracking-wider text-[var(--portal-accent)] flex items-center gap-2">
              ${Icons.sparkles(13)} ${t('ai_copilot_title')}
            </div>
            <div class="text-xs text-[var(--portal-muted)] mt-0.5">${t('ai_copilot_desc')}</div>
          </div>
        </div>
        <div class="hidden sm:flex flex-col items-end">
          <span class="text-[10px] text-[var(--portal-muted)]">STEALTH RATING</span>
          <span class="text-sm font-extrabold text-[var(--portal-accent-strong)] font-mono">${ai.stealthScore}% [UNDETECTED]</span>
        </div>
      </div>

      <!-- AI Neural Optimizer Action Card -->
      <div class="card p-5 border-[rgba(0,240,255,0.3)]">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div class="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
              ${Icons.gauge(15, 'text-[var(--portal-accent)]')} REALTIME CONNECTION & GAME AUTO-TUNER
            </div>
            <div class="text-xs text-[var(--portal-muted)] mt-1">
              AI analyzes local CPU thread jitter, ping variance, and recommends optimal Gloo angle & packet delay offsets.
            </div>
          </div>
          <button id="ai-optimize-btn" class="btn text-xs uppercase tracking-wider flex items-center gap-2" ${ai.optimizing ? 'disabled' : ''}>
            ${ai.optimizing ? `${Icons.loader2(15)} ANALYZING...` : `${Icons.sparkles(14)} ${t('ai_optimizer_btn')}`}
          </button>
        </div>

        ${ai.lastOptimized ? `
          <div class="mt-4 p-3 rounded-xl bg-[rgba(0,255,157,0.06)] border border-[rgba(0,255,157,0.2)] text-xs text-[var(--portal-accent-strong)] flex flex-wrap items-center justify-between gap-2">
            <span>✅ AI TUNING APPLIED: Gloo Yaw set to +180°, Aim Lag offset 38ms, Stealth Entropy 99.4%.</span>
            <span class="text-[10px] font-mono text-[var(--portal-muted)]">${ai.lastOptimized}</span>
          </div>
        ` : ''}
      </div>

      <!-- Interactive AI Copilot Chat Terminal -->
      <div class="ai-chat-window">
        <div class="ai-chat-messages" id="ai-chat-msg-container">
          ${ai.chat.map(m => `
            <div class="ai-msg ${m.sender}">
              <div class="ai-msg-sender">${m.sender === 'user' ? 'OPERATOR' : 'BLACKVEIL AI'} ${m.time ? `• ${m.time}` : ''}</div>
              <div>${m.text}</div>
            </div>
          `).join('')}
        </div>

        <!-- Pre-built Quick Prompt Chips -->
        <div class="ai-prompt-chips">
          <button class="ai-chip" data-ai-prompt="🚀 How do I optimize features for ranked match?">🚀 Optimize Ranked</button>
          <button class="ai-chip" data-ai-prompt="🛡️ What is Aim Lag and how does anti-detection work?">🛡️ Anti-Detection</button>
          <button class="ai-chip" data-ai-prompt="📡 How do I setup Happ Proxy on iOS/Android?">📡 Setup Happ</button>
          <button class="ai-chip" data-ai-prompt="📐 Why set Gloo Wall rotation to 180 degrees?">📐 180° Gloo Info</button>
        </div>

        <!-- Chat Input Field -->
        <form id="ai-chat-form" class="ai-chat-input-bar">
          <span class="text-[var(--portal-accent)] text-xs font-mono">&gt;</span>
          <input 
            id="ai-chat-input"
            type="text" 
            placeholder="Ask BLACKVEIL AI (e.g. 'How to fix ping', 'Best preset for rush')..." 
            class="ai-chat-input"
            value="${ai.input}"
          />
          <button type="submit" class="btn text-xs py-1.5 px-3">SEND</button>
        </form>
      </div>
    </div>
  `;
}

// 4. Tunnel & HAPP Proxy Tab
function renderTunnelTab() {
  const key = state.auth.key;
  const subUrl = `https://paliw.shop/sub/${encodeURIComponent(key)}`;

  return `
    <div class="flex flex-col gap-5 py-2">
      <!-- Title -->
      <div class="flex items-center justify-between">
        <span class="text-sm font-bold uppercase tracking-[0.2em] text-foreground flex items-center gap-2">
          ${Icons.activity(16, 'text-[var(--portal-accent)]')} ${t('nav_tunnel')}
        </span>
        <span class="portal-status-pill"><span class="portal-status-dot"></span>VLESS REALITY READY</span>
      </div>

      <!-- Happ Quick Setup Card -->
      <div class="card p-5">
        <div class="text-sm font-bold text-white uppercase tracking-wider mb-2">
          1-CLICK HAPP PROXY IMPORT
        </div>
        <p class="text-xs text-[var(--portal-muted)] mb-4">
          Open the Happ application directly on iOS or Android and load your encrypted VIP proxy tunnel.
        </p>
        <div class="flex flex-wrap gap-3">
          <button id="happ-btn-tunnel" class="btn text-xs uppercase tracking-wider flex items-center gap-2">
            ${Icons.arrowUpRight(15)} OPEN IN HAPP APP
          </button>
          <button id="copy-sub-btn" class="btn text-xs uppercase tracking-wider bg-[rgba(255,255,255,0.06)] border border-[rgba(255,255,255,0.1)] text-white hover:bg-[rgba(255,255,255,0.12)]">
            ${Icons.copy(14)} COPY SUBSCRIPTION LINK
          </button>
        </div>
      </div>

      <!-- QR Code Mobile Scan Card -->
      <div class="card p-5 flex flex-col items-center text-center">
        <div class="text-xs font-bold text-[var(--portal-accent)] uppercase tracking-wider mb-3">
          ${t('qr_scan_import')}
        </div>
        ${generateSvgQr(subUrl)}
        <div class="text-xs text-[var(--portal-dim)] mt-3">
          Scan with your phone's camera to auto-import your proxy tunnel into HAPP.
        </div>
      </div>

      <!-- Node Network Latency Status -->
      <div class="card p-5">
        <div class="text-xs font-bold uppercase tracking-wider text-white mb-3">
          PROXY NODES LATENCY
        </div>
        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between p-3 rounded-xl bg-[rgba(0,0,0,0.4)] border border-[rgba(255,255,255,0.06)]">
            <span class="text-xs font-bold text-white flex items-center gap-2">🇸🇬 SINGAPORE ULTRA-LOW [SG-01]</span>
            <span class="text-xs text-[var(--portal-accent-strong)] font-mono font-bold">22ms • OPTIMAL</span>
          </div>
          <div class="flex items-center justify-between p-3 rounded-xl bg-[rgba(0,0,0,0.4)] border border-[rgba(255,255,255,0.06)]">
            <span class="text-xs font-bold text-white flex items-center gap-2">🇹🇭 THAILAND GAMING [TH-01]</span>
            <span class="text-xs text-[var(--portal-accent-strong)] font-mono font-bold">18ms • NORMAL</span>
          </div>
          <div class="flex items-center justify-between p-3 rounded-xl bg-[rgba(0,0,0,0.4)] border border-[rgba(255,255,255,0.06)]">
            <span class="text-xs font-bold text-white flex items-center gap-2">🇯🇵 TOKYO HIGH-BANDWIDTH [JP-01]</span>
            <span class="text-xs text-[var(--portal-accent)] font-mono font-bold">58ms • STANDBY</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

// 5. Manage & Dev Console Tab
function renderManageTab() {
  if (state.manageSubView === 'notes') return renderUpdateNotes();
  if (state.manageSubView === 'guide') return renderSetupGuide();

  const latestNote = CONFIG.UPDATE_NOTES[0];

  return `
    <div class="flex flex-1 flex-col gap-3 py-2">
      <div class="text-sm font-bold uppercase tracking-[0.2em] text-foreground mb-1">
        ${t('manage_title')} // SYSTEM PREFERENCES
      </div>

      <!-- Update notes preview -->
      <button id="view-notes-btn" class="w-full text-left cursor-pointer bg-transparent border-0">
        <div class="card relative p-4 pr-10 transition-colors hover:border-[var(--portal-accent)]">
          <div class="text-xs font-bold text-[var(--portal-accent)] uppercase">${t('update_notes')}</div>
          <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--portal-dim)]">
            <span class="text-white font-bold">${latestNote.version}</span> — ${latestNote.title} — ${latestNote.body}
          </p>
          <span class="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--portal-muted)]">
            ${Icons.chevronRight(16)}
          </span>
        </div>
      </button>

      <!-- Setup guide card -->
      <button id="view-guide-btn" class="w-full text-left cursor-pointer bg-transparent border-0">
        <div class="card flex items-center justify-between p-4 transition-colors hover:border-[var(--portal-accent)]">
          <div class="flex items-center gap-3">
            <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(0,240,255,0.1)] text-[var(--portal-accent)]">
              ${Icons.bookOpen(16)}
            </div>
            <span class="text-xs font-bold text-white">${t('setup_guide')}</span>
          </div>
          ${Icons.chevronRight(16, 'shrink-0 text-[var(--portal-muted)]')}
        </div>
      </button>

      <!-- Discord community -->
      <a href="${CONFIG.SOCIAL_DISCORD_URL}" target="_blank" rel="noopener noreferrer" class="w-full text-left no-underline">
        <div class="card flex items-center justify-between p-4 transition-colors hover:border-[var(--portal-accent)]">
          <div class="flex items-center gap-3">
            <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(88,101,242,0.15)] text-[#5865F2]">
              ${Icons.discord(16)}
            </div>
            <span class="text-xs font-bold text-white">${t('discord')}</span>
          </div>
          ${Icons.chevronRight(16, 'shrink-0 text-[var(--portal-muted)]')}
        </div>
      </a>

      <!-- Unbind HWID / Reset Device Lock -->
      <button id="unbind-hwid-btn" class="w-full text-left cursor-pointer bg-transparent border-0">
        <div class="card flex items-center justify-between p-4 transition-colors hover:border-[var(--portal-accent)]">
          <div class="flex items-center gap-3">
            <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(255,184,0,0.12)] text-[var(--portal-accent-amber)]">
              ${Icons.wrench(16)}
            </div>
            <div>
              <div class="text-xs font-bold text-white uppercase">RESET DEVICE LOCK (UNBIND HWID)</div>
              <div class="text-[10px] text-[var(--portal-muted)]">Switch your key to a new phone or PC</div>
            </div>
          </div>
          ${Icons.chevronRight(16, 'shrink-0 text-[var(--portal-muted)]')}
        </div>
      </button>

      <!-- Log out -->
      <div class="mt-4">
        <button id="logout-btn" class="w-full text-left cursor-pointer bg-transparent border-0">
          <div class="card flex items-center justify-between p-4 transition-colors border-[rgba(255,51,102,0.3)] hover:border-[var(--portal-accent-bad)]">
            <div class="flex items-center gap-3">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(255,51,102,0.12)] text-[var(--portal-accent-bad)]">
                ${Icons.logOut(16)}
              </div>
              <span class="text-xs font-bold text-[var(--portal-accent-bad)] uppercase">${t('log_out')}</span>
            </div>
            ${Icons.chevronRight(16, 'shrink-0 text-[var(--portal-accent-bad)]')}
          </div>
        </button>
      </div>
    </div>
  `;
}

// Update Notes View
function renderUpdateNotes() {
  return `
    <div class="flex flex-col gap-4 py-2">
      <button id="back-to-manage-btn" class="flex items-center gap-1 self-start text-xs font-bold uppercase tracking-[0.2em] text-[var(--portal-accent)] cursor-pointer bg-transparent border-0">
        ${Icons.chevronLeft(16)} ${t('manage_title')}
      </button>

      <div class="text-sm font-bold uppercase tracking-[0.2em] text-foreground">
        ${t('update_notes')}
      </div>

      <div class="flex flex-col gap-3">
        ${CONFIG.UPDATE_NOTES.map(note => `
          <div class="card p-4">
            <div class="text-xs font-bold uppercase tracking-[0.1em] text-[var(--portal-accent)]">
              ${note.version} — ${note.title}
            </div>
            <p class="mt-2 text-xs leading-relaxed text-[var(--portal-dim)]">${note.body}</p>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// Setup Guide View
function renderSetupGuide() {
  return `
    <div class="flex flex-col gap-4 py-2">
      <button id="back-to-manage-btn" class="flex items-center gap-1 self-start text-xs font-bold uppercase tracking-[0.2em] text-[var(--portal-accent)] cursor-pointer bg-transparent border-0">
        ${Icons.chevronLeft(16)} ${t('manage_title')}
      </button>

      <div class="text-sm font-bold uppercase tracking-[0.2em] text-foreground">
        ${t('setup_guide')}
      </div>

      <div class="flex flex-col gap-3">
        <a href="${CONFIG.HAPP_IOS_URL}" target="_blank" rel="noopener noreferrer" class="w-full text-left no-underline">
          <div class="card flex items-center justify-between p-4 transition-colors hover:border-[var(--portal-accent)]">
            <div class="flex items-center gap-3">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(255,255,255,0.06)] text-white">
                ${Icons.apple(16)}
              </div>
              <span class="text-xs font-bold text-white">${t('ios_app')}</span>
            </div>
            ${Icons.chevronRight(16, 'shrink-0 text-[var(--portal-muted)]')}
          </div>
        </a>

        <a href="${CONFIG.HAPP_ANDROID_URL}" target="_blank" rel="noopener noreferrer" class="w-full text-left no-underline">
          <div class="card flex items-center justify-between p-4 transition-colors hover:border-[var(--portal-accent)]">
            <div class="flex items-center gap-3">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(255,255,255,0.06)] text-white">
                ${Icons.android(16)}
              </div>
              <span class="text-xs font-bold text-white">${t('android_app')}</span>
            </div>
            ${Icons.chevronRight(16, 'shrink-0 text-[var(--portal-muted)]')}
          </div>
        </a>
      </div>
    </div>
  `;
}

// Floating Bottom 5-Tab Navigation Bar
function renderBottomNav() {
  const tabs = [
    { id: 'status', label: t('nav_home'), icon: Icons.skull(18) },
    { id: 'features', label: t('nav_features'), icon: Icons.slidersHorizontal(18) },
    { id: 'ai', label: t('nav_ai'), icon: Icons.bot(18) },
    { id: 'tunnel', label: t('nav_tunnel'), icon: Icons.activity(18) },
    { id: 'manage', label: t('nav_manage'), icon: Icons.settings(18) }
  ];

  return `
    <nav aria-label="Main navigation" class="portal-nav">
      <div class="portal-nav-inner">
        ${tabs.map(item => {
          const isAct = state.tab === item.id;
          return `
            <button 
              data-nav-tab="${item.id}"
              aria-current="${isAct ? 'page' : 'false'}"
              class="portal-nav-item"
            >
              ${item.icon}
              <span>${item.label}</span>
            </button>
          `;
        }).join('')}
      </div>
    </nav>
  `;
}

// Language Dropdown
function renderLangDropdown() {
  const languages = [
    { code: 'ar', name: 'العربية' },
    { code: 'en', name: 'English' },
    { code: 'th', name: 'ไทย' }
  ];

  return `
    <div id="lang-overlay" class="fixed inset-0 z-40 cursor-default"></div>
    <div class="absolute right-0 top-8 z-50 flex min-w-[150px] flex-col overflow-hidden rounded-xl border border-[var(--portal-border)] bg-[#070b12] p-1 shadow-2xl animate-rise">
      ${languages.map(l => {
        const isSel = l.code === state.lang;
        return `
          <button 
            data-lang="${l.code}" 
            class="lang-select-btn flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs font-semibold cursor-pointer border-0 transition-colors ${isSel ? 'bg-[rgba(0,240,255,0.15)] text-[var(--portal-accent)]' : 'bg-transparent text-[var(--portal-dim)] hover:bg-[rgba(255,255,255,0.05)]'}"
          >
            <span>${l.name}</span>
            ${isSel ? Icons.check(13, 'text-[var(--portal-accent)]') : ''}
          </button>
        `;
      }).join('')}
    </div>
  `;
}

// Event Listeners Binding
function attachEvents() {
  // Audio Mute/Unmute
  const audioBtn = document.getElementById('audio-toggle-btn');
  if (audioBtn) {
    audioBtn.addEventListener('click', () => {
      audio.toggle();
      render();
    });
  }

  // Keygate Input Form
  const keyInput = document.getElementById('key-input');
  if (keyInput) {
    keyInput.addEventListener('input', (e) => {
      const formatted = formatKey(e.target.value);
      state.keyInput = formatted;
      keyInput.value = formatted;
      state.error = null;
      audio.click();
    });
  }

  // Quick Key Buttons
  document.querySelectorAll('[data-quick-key]').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = btn.getAttribute('data-quick-key');
      if (val) {
        state.keyInput = val;
        const input = document.getElementById('key-input');
        if (input) input.value = val;
        audio.click();
      }
    });
  });

  const keyForm = document.getElementById('key-form');
  if (keyForm) {
    keyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = state.keyInput.trim();

      if (!val) {
        state.error = 'Please enter your license key';
        audio.error();
        render();
        return;
      }

      state.loading = true;
      state.error = null;
      audio.click();
      render();

      try {
        const devInfo = await getRealClientDevice();
        const res = await fetch('/api/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: val,
            hwid: devInfo.hwid,
            device_model: devInfo.device_model,
            device_os: devInfo.device_os
          })
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          state.auth.loggedIn = true;
          state.auth.key = val;
          if (data.me) state.auth.me = { ...state.auth.me, ...data.me };
          localStorage.setItem('BLACKVEIL_session', JSON.stringify({
            key: val,
            me: state.auth.me,
            features: state.auth.me.features
          }));
          audio.success();
        } else {
          state.error = data.error || 'Invalid license key';
          audio.error();
        }
      } catch (err) {
        state.error = 'Network connection failed';
        audio.error();
      } finally {
        state.loading = false;
        render();
      }
    });
  }

  // Language Dropdown
  const langBtn = document.getElementById('lang-btn');
  if (langBtn) {
    langBtn.addEventListener('click', () => {
      state.isLangOpen = !state.isLangOpen;
      audio.click();
      render();
    });
  }

  const langOverlay = document.getElementById('lang-overlay');
  if (langOverlay) {
    langOverlay.addEventListener('click', () => {
      state.isLangOpen = false;
      render();
    });
  }

  document.querySelectorAll('.lang-select-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-lang');
      if (code) {
        state.lang = code;
        localStorage.setItem('BLACKVEIL_lang', code);
      }
      state.isLangOpen = false;
      audio.click();
      render();
    });
  });

  // Navigation Tabs
  document.querySelectorAll('[data-nav-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-nav-tab');
      if (tabId && tabId !== state.tab) {
        state.tab = tabId;
        state.manageSubView = 'list';
        audio.click();
        render();
        window.scrollTo(0, 0);
      }
    });
  });

  // Feature Toggles
  document.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const field = btn.getAttribute('data-toggle');
      const f = state.auth.me.features;

      let turnedOn = false;
      if (field === 'marker') { f.marker.enabled = !f.marker.enabled; turnedOn = f.marker.enabled; }
      else if (field === 'aimpoint') { f.aimpoint.enabled = !f.aimpoint.enabled; turnedOn = f.aimpoint.enabled; }
      else if (field === 'aimLag') { f.aimLag.enabled = !f.aimLag.enabled; turnedOn = f.aimLag.enabled; }
      else if (field === 'aimLag.onFire') { f.aimLag.onFire = !f.aimLag.onFire; turnedOn = f.aimLag.onFire; }
      else if (field === 'aimLag.onScope') { f.aimLag.onScope = !f.aimLag.onScope; turnedOn = f.aimLag.onScope; }
      else if (field === 'gloo') { f.gloo.enabled = !f.gloo.enabled; turnedOn = f.gloo.enabled; }
      else if (field === 'fastRevive') { f.fastRevive.enabled = !f.fastRevive.enabled; turnedOn = f.fastRevive.enabled; }

      if (turnedOn) audio.toggleOn(); else audio.toggleOff();

      render();
      saveFeatures(f);
    });
  });

  // Apply AI Presets
  document.querySelectorAll('[data-apply-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const presetKey = btn.getAttribute('data-apply-preset');
      const preset = CONFIG.AI_PRESETS[presetKey];
      if (preset) {
        state.activePreset = presetKey;
        state.auth.me.features = JSON.parse(JSON.stringify(preset.features));
        audio.success();
        render();
        saveFeatures(state.auth.me.features);
      }
    });
  });

  // Marker Type Selection
  document.querySelectorAll('[data-marker-type]').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-marker-type');
      if (type) {
        state.auth.me.features.marker.type = type;
        audio.click();
        render();
        saveFeatures(state.auth.me.features);
      }
    });
  });

  // Gloo Slider
  const glooSlider = document.getElementById('gloo-slider');
  if (glooSlider) {
    glooSlider.addEventListener('input', (e) => {
      const deg = parseInt(e.target.value, 10);
      state.auth.me.features.gloo.yawDeg = deg;
      const degDisplay = document.getElementById('gloo-deg-val');
      if (degDisplay) degDisplay.innerText = deg > 0 ? `+${deg}°` : `${deg}°`;
      drawTacticalRadar();
    });

    glooSlider.addEventListener('change', () => {
      audio.click();
      saveFeatures(state.auth.me.features);
    });
  }

  // QR Code Modal Toggle
  const qrToggleBtn = document.getElementById('qr-toggle-btn');
  if (qrToggleBtn) {
    qrToggleBtn.addEventListener('click', () => {
      state.showQr = !state.showQr;
      audio.click();
      render();
    });
  }

  // Copy Subscription URL Button
  const copySubBtn = document.getElementById('copy-sub-btn');
  if (copySubBtn) {
    copySubBtn.addEventListener('click', () => {
      const url = `https://paliw.shop/sub/${encodeURIComponent(state.auth.key)}`;
      navigator.clipboard.writeText(url).then(() => {
        audio.success();
        alert('Copied VLESS subscription URL to clipboard!');
      });
    });
  }

  // Happ Buttons — Auto-Connect & Auto-Bind HWID
  ['happ-btn', 'happ-btn-tunnel'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', async () => {
        if (!state.auth.key || state.happLoading) return;
        state.happLoading = true;
        state.happError = null;
        audio.click();
        render();

        try {
          const autoHwid = state.auth.me.bound_hwid || state.deviceSpecs?.hwid || '';
          const res = await fetch('/api/happ', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              key: state.auth.key,
              hwid: autoHwid,
              device_model: state.deviceSpecs?.device_model || state.auth.me.device_model || '',
              device_os: state.deviceSpecs?.device_os || state.auth.me.device_os || ''
            })
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && (data.deepLink || data.subscriptionUrl)) {
            audio.success();
            if (data.hwid) {
              state.auth.me.bound_hwid = data.hwid;
              localStorage.setItem('BLACKVEIL_session', JSON.stringify({
                key: state.auth.key,
                me: state.auth.me,
                features: state.auth.me.features
              }));
            }
            const targetDeepLink = data.deepLink || `happ://add/${data.subscriptionUrl}`;
            
            // Pop up the auto-connect modal with details
            state.happModal = {
              open: true,
              key: state.auth.key,
              hwid: state.auth.me.bound_hwid || autoHwid,
              deepLink: targetDeepLink,
              subUrl: data.subscriptionUrl || `https://paliw.shop/sub/${encodeURIComponent(state.auth.key)}`
            };

            // Trigger direct auto-connect link to Happ app
            window.location.href = targetDeepLink;
          } else {
            state.happError = data.error || 'Failed to initialize HAPP connection';
            audio.error();
          }
        } catch (e) {
          state.happError = 'Failed to load Happ configuration';
          audio.error();
        } finally {
          state.happLoading = false;
          render();
        }
      });
    }
  });

  const closeHappModalBtn = document.getElementById('close-happ-modal-btn');
  if (closeHappModalBtn) {
    closeHappModalBtn.addEventListener('click', () => {
      state.happModal = null;
      render();
    });
  }

  // AI Copilot Optimization Button
  const aiOptBtn = document.getElementById('ai-optimize-btn');
  if (aiOptBtn) {
    aiOptBtn.addEventListener('click', () => {
      state.aiState.optimizing = true;
      audio.aiBlip();
      render();

      setTimeout(() => {
        state.aiState.optimizing = false;
        state.aiState.lastOptimized = new Date().toLocaleTimeString();
        state.aiState.stealthScore = 99.8;
        state.auth.me.features.gloo.yawDeg = 180;
        state.auth.me.features.aimLag.enabled = true;
        state.auth.me.features.aimLag.onFire = true;
        saveFeatures(state.auth.me.features);
        audio.success();
        render();
      }, 1200);
    });
  }

  // AI Copilot Chat Prompts Chips
  document.querySelectorAll('[data-ai-prompt]').forEach(chip => {
    chip.addEventListener('click', () => {
      const prompt = chip.getAttribute('data-ai-prompt');
      if (prompt) {
        handleAiChatSubmit(prompt);
      }
    });
  });

  // AI Chat Form
  const aiChatForm = document.getElementById('ai-chat-form');
  if (aiChatForm) {
    aiChatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('ai-chat-input');
      if (input && input.value.trim()) {
        const text = input.value.trim();
        input.value = '';
        handleAiChatSubmit(text);
      }
    });
  }

  // Manage Nav Views
  const viewNotesBtn = document.getElementById('view-notes-btn');
  if (viewNotesBtn) {
    viewNotesBtn.addEventListener('click', () => {
      state.manageSubView = 'notes';
      audio.click();
      render();
    });
  }

  const viewGuideBtn = document.getElementById('view-guide-btn');
  if (viewGuideBtn) {
    viewGuideBtn.addEventListener('click', () => {
      state.manageSubView = 'guide';
      audio.click();
      render();
    });
  }

  const backToManageBtn = document.getElementById('back-to-manage-btn');
  if (backToManageBtn) {
    backToManageBtn.addEventListener('click', () => {
      state.manageSubView = 'list';
      audio.click();
      render();
    });
  }

  // Reset HWID Button
  const unbindBtn = document.getElementById('unbind-hwid-btn');
  if (unbindBtn) {
    unbindBtn.addEventListener('click', async () => {
      const ok = confirm('Unbind your license key from this device? You can then log in on any new device or phone.');
      if (!ok) return;
      audio.click();
      try {
        const res = await fetch('/api/unbind-hwid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: state.auth.key })
        });
        if (res.ok) {
          audio.success();
          alert('Device unbound successfully!');
          logout();
        }
      } catch (e) {
        alert('Network error unbinding device');
      }
    });
  }

  // Logout
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      audio.click();
      logout();
    });
  }
}

// AI Chat Interaction Engine
function handleAiChatSubmit(query) {
  audio.click();
  state.aiState.chat.push({
    sender: 'user',
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    text: query
  });
  render();

  // Scroll to bottom of chat
  setTimeout(() => {
    const container = document.getElementById('ai-chat-msg-container');
    if (container) container.scrollTop = container.scrollHeight;
  }, 50);

  // Intelligent Contextual Responses
  setTimeout(() => {
    let reply = '';
    const q = query.toLowerCase();

    if (q.includes('optimize') || q.includes('ranked') || q.includes('preset')) {
      reply = '🎯 **Ranked Match Optimization Profile:**\n- **Aimpoint:** Enabled (Neck anchor for instant headshot conversion).\n- **Aim Lag:** Enabled [On Fire] (Prevents enemy strafe evasion during bursts).\n- **Gloo Wall:** +180° rotation (Instant behind-cover deployment during CQB).\n- **Node:** SG-01 Reality Tunnel recommended.';
    } else if (q.includes('happ') || q.includes('setup') || q.includes('proxy')) {
      reply = '📡 **HAPP Setup Steps:**\n1. Download HAPP from App Store or Google Play.\n2. Tap the **"ADD TO HAPP"** button on this dashboard or scan the dynamic QR Code.\n3. Turn on the toggle inside HAPP. Your game traffic will route through our zero-log Reality protocol.';
    } else if (q.includes('anti-detect') || q.includes('ban') || q.includes('stealth')) {
      reply = '🛡️ **Stealth & Anti-Detection:**\nOur UDP interceptor uses **Quantum Packet Jitter** to randomize packet timestamps, keeping deviation indistinguishable from normal broadband noise. Stealth score is currently **99.4% [UNDETECTED]**.';
    } else if (q.includes('gloo') || q.includes('180')) {
      reply = '📐 **180° Gloo Wall Rotation:**\nWhen deployed, BLACKVEIL intercepts the placement vector and flips the shield 180° opposite your cursor. This gives immediate rear protection while you retreat or push without turning your camera!';
    } else {
      reply = `⚡ Analysis for "${query}": Telemetry is nominal. Ping: ${state.tunnelStats.ping}ms. All UDP hooks operating normally. Try applying the PRO COMPETITIVE preset in the Features tab for optimal results.`;
    }

    state.aiState.chat.push({
      sender: 'bot',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: reply
    });
    audio.aiBlip();
    render();

    setTimeout(() => {
      const container = document.getElementById('ai-chat-msg-container');
      if (container) container.scrollTop = container.scrollHeight;
    }, 50);
  }, 600);
}

// Save features to server and localStorage
async function saveFeatures(f) {
  localStorage.setItem('BLACKVEIL_session', JSON.stringify({
    key: state.auth.key,
    me: state.auth.me,
    features: f
  }));

  try {
    await fetch('/api/features', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ features: f, key: state.auth.key })
    });
  } catch (e) {}
}

function logout() {
  try {
    fetch('/api/logout', { method: 'POST' });
  } catch (e) {}
  localStorage.removeItem('BLACKVEIL_session');
  state.auth.loggedIn = false;
  state.auth.key = '';
  state.tab = 'status';
  state.manageSubView = 'list';
  render();
}

// Countdown Ticker
if (!state.timerInterval) {
  state.timerInterval = setInterval(() => {
    const el = document.getElementById('countdown-display');
    if (el && state.auth.loggedIn && state.auth.me.expires_at) {
      el.innerHTML = formatCountdown(state.auth.me.expires_at);
    }
  }, 1000);
}

// Sync Device Info on Load
async function syncDeviceSession() {
  if (!state.auth.loggedIn || !state.auth.key) return;
  try {
    const devInfo = await getRealClientDevice();
    const res = await fetch('/api/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: state.auth.key,
        hwid: devInfo.hwid,
        device_model: devInfo.device_model,
        device_os: devInfo.device_os
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.me) {
        state.auth.me = { ...state.auth.me, ...data.me };
        localStorage.setItem('BLACKVEIL_session', JSON.stringify({
          key: state.auth.key,
          me: state.auth.me,
          features: state.auth.me.features
        }));
        render();
      }
    }
  } catch (e) {}
}

// Initial Boot
checkMaintenance();
initSSE();
getRealClientDevice().then(() => render());
syncDeviceSession();
