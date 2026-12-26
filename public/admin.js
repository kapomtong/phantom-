// Admin Panel Client Logic
let allKeys = [];
let currentFilter = 'all';
const escapeHtml = (v) => String(v ?? '').replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));
async function checkAdminSession() {
  try { const r = await fetch('/api/admin/session'); const d = await r.json(); if (d.authenticated) { document.getElementById('admin-login-overlay').style.display='none'; loadOverview(); loadKeys(); loadAudit(); } } catch {}
}
async function checkClientUpdate() { try { const r=await fetch('/api/client/version'); const d=await r.json(); if(d.update_available){ const status=document.getElementById('header-status'); if(status){status.textContent=`Update available: ${d.latest_version}`;status.style.color='#f59e0b';} } } catch {} }
async function loadAudit() {
  const tbody=document.getElementById('audit-tbody'); if(!tbody) return;
  try { const r=await fetch('/api/admin/audit?limit=100'); if(!r.ok) return; const d=await r.json();
    tbody.innerHTML=(d.logs||[]).map(x=>`<tr><td style="padding:9px;border-top:1px solid #222228;white-space:nowrap;">${escapeHtml(new Date(x.created_at).toLocaleString())}</td><td style="padding:9px;border-top:1px solid #222228;">${escapeHtml(x.event)}</td><td style="padding:9px;border-top:1px solid #222228;">${escapeHtml(x.license_key||'—')}</td><td style="padding:9px;border-top:1px solid #222228;">${escapeHtml(x.ip||'—')}</td><td style="padding:9px;border-top:1px solid #222228;max-width:300px;overflow-wrap:anywhere;">${escapeHtml(JSON.stringify(x.details||{}))}</td></tr>`).join('') || '<tr><td colspan="5" style="padding:16px;">No audit events yet.</td></tr>';
  } catch(e) { console.error(e); }
}
async function clearAudit() {
  if (!confirm('Delete all audit log history? This cannot be undone.')) return;
  try {
    const r = await fetch('/api/admin/audit', { method:'DELETE' });
    const d = await r.json();
    if (!r.ok) { showToast(d.error || 'Failed to delete audit logs'); return; }
    await loadAudit();
    showToast('Audit log history deleted');
  } catch (e) {
    console.error('Failed to delete audit logs:', e);
    showToast('Failed to delete audit logs');
  }
}

function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.innerText = msg;
  t.style.display = 'flex';
  setTimeout(() => {
    t.style.display = 'none';
  }, 3000);
}

// Format date relative or concise
function formatExpiry(iso) {
  if (!iso) return 'Lifetime';
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return '<span style="color:#f87171;">Expired</span>';
  const days = Math.floor(diff / (24 * 3600 * 1000));
  const hours = Math.floor((diff % (24 * 3600 * 1000)) / (3600 * 1000));
  if (days > 365) return 'Lifetime';
  if (days > 0) return `${days}d ${hours}h left`;
  return `${hours}h left`;
}

// Fetch and render overview statistics
async function loadOverview() {
  try {
    const res = await fetch('/api/admin/overview');
    if (!res.ok) return;
    const data = await res.json();

    document.getElementById('stat-total-keys').innerText = data.totalKeys;
    document.getElementById('stat-active-keys').innerText = data.activeKeys;
    const expiredEl = document.getElementById('stat-expired-keys'); if (expiredEl) expiredEl.innerText = data.expiredKeys ?? 0;
    document.getElementById('stat-unbound-keys').innerText = data.unboundKeys;
    document.getElementById('stat-connected-users').innerText = `${data.totalUsers} users`;
    
    const maintEl = document.getElementById('stat-maintenance-status');
    if (data.maintenance && data.maintenance.enabled) {
      maintEl.innerText = 'ON (Paused)';
      maintEl.style.color = '#f59e0b';
    } else {
      maintEl.innerText = 'OFF (Normal)';
      maintEl.style.color = '#10b981';
    }

    // Set maintenance form
    const mToggle = document.getElementById('maint-toggle');
    const mAllowed = document.getElementById('maint-allowed');
    const mMsg = document.getElementById('maint-msg');
    if (mToggle && data.maintenance) {
      mToggle.checked = !!data.maintenance.enabled;
      mAllowed.value = (data.maintenance.allowed_logins || []).join(', ');
      mMsg.value = data.maintenance.message || '';
    }

    // Render nodes
    const nodesList = document.getElementById('nodes-list');
    if (nodesList && data.nodes) {
      nodesList.innerHTML = data.nodes.map(n => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; background:rgba(5,8,14,0.7); border:1px solid var(--card-border); border-radius:10px; font-size:11px;">
          <div>
            <span style="font-size:13px; margin-right:4px;">${n.flag}</span>
            <span style="font-weight:700; color:#fff;">${n.name}</span>
          </div>
          <div style="display:flex; gap:10px; align-items:center;">
            <span style="color:var(--accent-green); font-weight:700; font-family:var(--font-mono);">${n.ping}ms</span>
            <span style="color:#7b8b9f;">${n.users || 0} active</span>
          </div>
        </div>
      `).join('');
    }
  } catch (e) {
    console.error('Failed to load overview:', e);
  }
}

// Fetch and render keys table
async function loadKeys() {
  try {
    const res = await fetch('/api/admin/keys');
    if (!res.ok) return;
    const data = await res.json();
    allKeys = data.keys || [];
    renderKeysTable();
  } catch (e) {
    console.error('Failed to load keys:', e);
  }
}

function renderKeysTable() {
  const tbody = document.getElementById('keys-tbody');
  if (!tbody) return;

  const search = (document.getElementById('key-search').value || '').trim().toLowerCase();

  const filtered = allKeys.filter(k => {
    // Search match
    const matchSearch = !search || 
      k.key.toLowerCase().includes(search) || 
      (k.bound_hwid && k.bound_hwid.toLowerCase().includes(search)) ||
      (k.note && k.note.toLowerCase().includes(search)) ||
      (k.devices || []).some(d => String(d.hwid||'').toLowerCase().includes(search));

    if (!matchSearch) return false;

    // Filter tab
    const isExpired = !!k.expires_at && new Date(k.expires_at).getTime() <= Date.now();
    if (currentFilter === 'active') return k.status === 'active' && !isExpired;
    if (currentFilter === 'unbound') return !k.bound_hwid && k.status === 'active';
    if (currentFilter === 'expired') return isExpired;
    if (currentFilter === 'revoked') return k.status === 'revoked';
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:#8a8a8e;">No license keys match the selected filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(k => {
    const isExpired = !!k.expires_at && new Date(k.expires_at).getTime() <= Date.now();
    let badgeClass = 'badge-active';
    let badgeLabel = 'Active';

    if (k.status === 'revoked') {
      badgeClass = 'badge-revoked';
      badgeLabel = 'Revoked';
    } else if (isExpired) {
      badgeClass = 'badge-expired';
      badgeLabel = 'Expired';
    } else if (!k.bound_hwid) {
      badgeClass = 'badge-unbound';
      badgeLabel = 'Unbound';
    }

    return `
      <tr>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <code style="font-weight:700; color:var(--accent); font-size:12px;">${escapeHtml(k.key)}</code>
            <button onclick="copyText('${escapeHtml(k.key)}')" class="btn-action" style="padding:2px 5px;" title="Copy Key">📋</button>
          </div>
        </td>
        <td>
          <span class="badge ${badgeClass}">${badgeLabel}</span>
        </td>
        <td>
          ${(k.devices && k.devices.length) ? k.devices.map(d => `<div style="margin-bottom:5px;"><span style="font-size:11px;font-weight:700;color:#fff;">${escapeHtml(d.device_model || 'Unknown Device')}</span><br/><span style="font-size:10px;color:#8a8a8e;">${escapeHtml(d.hwid)}</span> <button class="btn-action" onclick="unbindOneDevice('${escapeHtml(k.key)}','${escapeHtml(d.hwid)}')" title="Unbind this device">Unbind</button></div>`).join('') : `<span style="color:#60a5fa;font-size:11px;">(Ready for binding)</span>`
          }
        </td>
        <td style="font-size:11px;">
          ${formatExpiry(k.expires_at)}
        </td>
        <td style="font-size:11px; color:#8a8a8e;">
          ${escapeHtml(k.note || '—')}
        </td>
        <td style="text-align:right;">
          <div class="action-group" style="justify-content:flex-end;">
            ${k.bound_hwid ? `<button onclick="unbindKey('${escapeHtml(k.key)}')" class="btn-action" title="Reset device lock">Unbind</button>` : ''}
            <button onclick="setDeviceLimit('${escapeHtml(k.key)}')" class="btn-action" title="Set device limit">Devices: ${Number(k.device_limit)||1}</button>
            <button onclick="extendKey('${escapeHtml(k.key)}')" class="btn-action" title="Extend 30 Days">+30d</button>
            <button onclick="toggleKeyStatus('${escapeHtml(k.key)}')" class="btn-action" style="${k.status === 'revoked' ? 'color:#34d399;' : 'color:#f87171;'}">
              ${k.status === 'revoked' ? 'Reactivate' : 'Revoke'}
            </button>
            <button onclick="deleteKey('${escapeHtml(k.key)}')" class="btn-action btn-admin-danger">✕</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// Copy helper
window.copyText = function(text) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(`Copied to clipboard: ${text}`);
  }).catch(() => {
    showToast(`Key: ${text}`);
  });
};

// Key Actions
window.unbindKey = async function(key) {
  try {
    const res = await fetch(`/api/admin/keys/${encodeURIComponent(key)}/unbind`, { method: 'POST' });
    if (res.ok) {
      showToast(`Device lock removed for ${key}`);
      loadKeys();
      loadOverview();
    }
  } catch (e) {
    showToast('Failed to unbind device');
  }
};

window.extendKey = async function(key) {
  try {
    const res = await fetch(`/api/admin/keys/${encodeURIComponent(key)}/extend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days: 30 })
    });
    if (res.ok) {
      showToast(`Extended ${key} by 30 days`);
      loadKeys();
      loadOverview();
    }
  } catch (e) {
    showToast('Failed to extend key');
  }
};

window.toggleKeyStatus = async function(key) {
  try {
    const res = await fetch(`/api/admin/keys/${encodeURIComponent(key)}/toggle-status`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      showToast(`Key status updated to: ${data.status}`);
      loadKeys();
      loadOverview();
    }
  } catch (e) {
    showToast('Failed to change key status');
  }
};

window.deleteKey = async function(key) {
  if (!confirm(`Are you sure you want to permanently delete license ${key}?`)) return;
  try {
    const res = await fetch(`/api/admin/keys/${encodeURIComponent(key)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`Deleted key ${key}`);
      loadKeys();
      loadOverview();
    }
  } catch (e) {
    showToast('Failed to delete key');
  }
};

window.unbindOneDevice = async function(key, hwid) { if(!confirm('Unbind this device?')) return; try { const r=await fetch(`/api/admin/keys/${encodeURIComponent(key)}/devices/unbind`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hwid})}); const d=await r.json(); if(r.ok){showToast('Device unbound');loadKeys();loadOverview();}else showToast(d.error||'Failed to unbind'); } catch { showToast('Failed to unbind device'); } };
window.setDeviceLimit = async function(key) { const current=allKeys.find(k=>k.key===key)?.device_limit||1; const value=prompt('Set device limit (1–20):',String(current)); if(value===null)return; const limit=Number(value); if(!Number.isInteger(limit)||limit<1||limit>20){showToast('Enter a number from 1 to 20');return;} const r=await fetch(`/api/admin/keys/${encodeURIComponent(key)}/device-limit`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({limit})}); const d=await r.json(); if(r.ok){showToast(`Device limit set to ${limit}`);loadKeys();}else showToast(d.error||'Failed to update device limit'); };

// Theme preference (saved in this browser only)
function applyTheme(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  document.body.setAttribute('data-theme', normalized);
  const button = document.getElementById('theme-toggle');
  if (button) {
    button.innerHTML = normalized === 'dark' ? '☀️ Light mode' : '🌙 Dark mode';
    button.setAttribute('aria-pressed', normalized === 'light' ? 'true' : 'false');
    button.setAttribute('aria-label', normalized === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }
}

function initThemeToggle() {
  let savedTheme = 'dark';
  try { savedTheme = localStorage.getItem('BLACKVEIL-admin-theme') || 'dark'; } catch (_) {}
  applyTheme(savedTheme);
  const button = document.getElementById('theme-toggle');
  if (!button) return;
  button.addEventListener('click', () => {
    const nextTheme = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    try { localStorage.setItem('BLACKVEIL-admin-theme', nextTheme); } catch (_) {}
  });
}

// Event Listeners Setup
document.addEventListener('DOMContentLoaded', () => {
  initThemeToggle();
  checkAdminSession();
  checkClientUpdate();

  const loginForm = document.getElementById('admin-login-form');
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault(); const errorEl=document.getElementById('admin-login-error'); errorEl.style.display='none';
    try { const r=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:document.getElementById('admin-password').value})}); const d=await r.json();
      if(!r.ok) { errorEl.textContent=d.error||'Login failed'; errorEl.style.display='block'; return; }
      document.getElementById('admin-login-overlay').style.display='none'; document.getElementById('admin-password').value=''; loadOverview(); loadKeys(); loadAudit(); showToast('Admin login successful');
    } catch { errorEl.textContent='Cannot connect to server'; errorEl.style.display='block'; }
  });
  document.getElementById('refresh-audit-btn')?.addEventListener('click',loadAudit);
  document.getElementById('clear-audit-btn')?.addEventListener('click',clearAudit);

  // Search input
  const searchInput = document.getElementById('key-search');
  if (searchInput) {
    searchInput.addEventListener('input', renderKeysTable);
  }

  // Refresh button
  const refreshBtn = document.getElementById('refresh-keys-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      loadOverview();
      loadKeys();
      showToast('Data refreshed');
    });
  }

  // Filter tabs
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      document.querySelectorAll('.filter-tab').forEach(t => {
        t.style.background = 'rgba(255, 255, 255, 0.05)';
        t.style.color = '#cacaca';
        t.style.fontWeight = 'normal';
      });
      tab.style.background = '#fff';
      tab.style.color = '#000';
      tab.style.fontWeight = '700';
      currentFilter = tab.getAttribute('data-filter') || 'all';
      renderKeysTable();
    });
  });

  // AI Natural Language Key Generator Parser
  const aiParseBtn = document.getElementById('ai-parse-btn');
  const aiPromptInput = document.getElementById('ai-gen-prompt');

  if (aiParseBtn && aiPromptInput) {
    aiParseBtn.addEventListener('click', () => {
      const prompt = aiPromptInput.value.trim();
      if (!prompt) {
        showToast('Enter a prompt for AI Generator');
        return;
      }

      // Intelligent natural language parsing (Thai & English)
      let count = 1;
      let days = 30;
      let limit = 1;
      let prefix = 'BLVL';
      let note = '';

      // Match count
      const countMatch = prompt.match(/(\d+)\s*(key|keys|คีย์|อัน|ใบ)/i) || prompt.match(/^(\d+)\b/);
      if (countMatch) count = Math.min(25, Math.max(1, parseInt(countMatch[1], 10)));

      // Match days / duration
      if (/lifetime|ถาวร|ตลอดชีพ/i.test(prompt)) {
        days = 9999;
      } else if (/(\d+)\s*(year|years|ปี)/i.test(prompt)) {
        days = 365;
      } else if (/(\d+)\s*(month|months|เดือน)/i.test(prompt)) {
        const m = prompt.match(/(\d+)\s*(month|months|เดือน)/i);
        days = parseInt(m[1], 10) >= 3 ? 90 : 30;
      } else if (/(\d+)\s*(day|days|วัน)/i.test(prompt)) {
        const d = prompt.match(/(\d+)\s*(day|days|วัน)/i);
        const num = parseInt(d[1], 10);
        if (num <= 1) days = 1;
        else if (num <= 7) days = 7;
        else if (num <= 30) days = 30;
        else if (num <= 90) days = 90;
        else days = 365;
      }

      // Match device limit
      const limitMatch = prompt.match(/(limit|ลิมิต|เครื่อง|device|devices)\s*[:=]?\s*(\d+)/i) || prompt.match(/(\d+)\s*(เครื่อง|device|devices)/i);
      if (limitMatch) limit = Math.min(20, Math.max(1, parseInt(limitMatch[2] || limitMatch[1], 10)));

      // Match prefix
      if (/vip/i.test(prompt)) prefix = 'VIP';
      else if (/pro/i.test(prompt)) prefix = 'PRO';
      else if (/test/i.test(prompt)) prefix = 'TEST';

      // Match note
      const noteMatch = prompt.match(/(note|โน้ต|สำหรับ|for|seller|ลูกค้า)\s*[:=]?\s*(.+)$/i);
      if (noteMatch) {
        note = noteMatch[2].trim();
      } else {
        note = `AI Generated: ${prompt.slice(0, 30)}`;
      }

      // Apply to form
      const elCount = document.getElementById('gen-count');
      const elDays = document.getElementById('gen-duration');
      const elLimit = document.getElementById('gen-device-limit');
      const elPrefix = document.getElementById('gen-prefix');
      const elNote = document.getElementById('gen-note');

      if (elCount) elCount.value = count;
      if (elDays) elDays.value = days;
      if (elLimit) elLimit.value = limit;
      if (elPrefix) elPrefix.value = prefix;
      if (elNote) elNote.value = note;

      showToast(`🤖 AI Parsed: ${count} keys, ${days > 999 ? 'Lifetime' : `${days}d`}, limit ${limit}`);
    });
  }

  // Generate Key Form
  const genForm = document.getElementById('gen-key-form');
  if (genForm) {
    genForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const prefix = document.getElementById('gen-prefix').value.trim() || 'BLVL';
      const days = document.getElementById('gen-duration').value;
      const count = document.getElementById('gen-count').value;
      const note = document.getElementById('gen-note').value.trim();

      try {
        const res = await fetch('/api/admin/keys/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefix, days, count, note, device_limit: document.getElementById('gen-device-limit').value })
        });
        const data = await res.json();
        if (res.ok && data.keys && data.keys.length > 0) {
          const latest = data.keys[0].key;
          document.getElementById('gen-result-key').innerText = latest;
          document.getElementById('gen-result').style.display = 'block';
          
          document.getElementById('copy-latest-key-btn').onclick = () => {
            copyText(latest);
          };

          showToast(`Successfully created ${data.keys.length} key(s)!`);
          loadKeys();
          loadOverview();
        }
      } catch (err) {
        showToast('Error generating keys');
      }
    });
  }

  // Maintenance Form
  const maintForm = document.getElementById('maint-form');
  if (maintForm) {
    maintForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const enabled = document.getElementById('maint-toggle').checked;
      const allowed_logins = document.getElementById('maint-allowed').value;
      const message = document.getElementById('maint-msg').value;

      try {
        const res = await fetch('/api/admin/maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled, allowed_logins, message })
        });
        if (res.ok) {
          showToast('Maintenance settings saved and broadcasted to clients');
          loadOverview();
        }
      } catch (err) {
        showToast('Error saving maintenance settings');
      }
    });
  }
});
