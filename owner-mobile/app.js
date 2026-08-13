// ============================================================
//  OWNER MOBILE — Shared App JS (Supabase + Utils)
// ============================================================

// ── Supabase Init ────────────────────────────────────────────
const SUPABASE_URL  = 'https://qfuguaeeuokhkgmuwizj.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmdWd1YWVldW9raGtnbXV3aXpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2MjE0NzksImV4cCI6MjA5NTE5NzQ3OX0.v5_8ZKCD6UFMu6u3UIWmml6ybRCtnYepcQoE50k5gTg';
const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

// ── Auth ─────────────────────────────────────────────────────
async function getSession()   { const { data } = await db.auth.getSession(); return data.session; }
async function getUser()      { const s = await getSession(); return s?.user || null; }
async function getProfile()   {
  const u = await getUser(); if (!u) return null;
  const { data } = await db.from('profiles').select('*').eq('id', u.id).single();
  return data;
}
async function requireOwner() {
  const s = await getSession();
  if (!s) { location.href = 'index.html'; return null; }
  const p = await getProfile();
  if (!p || p.role !== 'owner') { await db.auth.signOut(); location.href = 'index.html'; return null; }
  return p;
}
async function logout() { await db.auth.signOut(); location.href = 'index.html'; }

// ── Format helpers ───────────────────────────────────────────
function fmt(n) { return '₹' + Number(n||0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
function fmtDate(d) { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
function fmtTime(d) { if (!d) return '—'; return new Date(d).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }); }
function fmtDateTime(d) { if (!d) return '—'; return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }); }
function todayIST() { return new Date(Date.now() + 5.5*60*60*1000).toISOString().split('T')[0]; }

// ── Toast ─────────────────────────────────────────────────────
function showToast(msg, type = 'info') {
  let c = document.getElementById('toast-container');
  if (!c) { c = document.createElement('div'); c.id = 'toast-container'; c.className = 'toast-container'; document.body.appendChild(c); }
  const icons = { success:'✅', error:'❌', warning:'⚠️', info:'ℹ️' };
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.innerHTML = `<span style="font-size:18px">${icons[type]||'ℹ️'}</span><span>${msg}</span>`;
  c.appendChild(t);
  setTimeout(() => { t.style.animation = 'fadeOut 0.4s ease forwards'; setTimeout(() => t.remove(), 400); }, 2800);
}

// ── Status badge ─────────────────────────────────────────────
function statusBadge(s) {
  const m = { paid: 'badge-success', partial: 'badge-warning', pending: 'badge-danger', matched: 'badge-success', notfound: 'badge-warning', added: 'badge-accent', error: 'badge-danger' };
  const l = { paid: '✓ Paid', partial: '◑ Partial', pending: '○ Pending', matched: '✓ Matched', notfound: '? Not Found', added: '+ Added', error: '✕ Error' };
  return `<span class="badge ${m[s]||'badge-neutral'}">${l[s]||s}</span>`;
}

// ── Button loading ───────────────────────────────────────────
function btnLoading(btn, on, orig) { btn.disabled = on; btn.innerHTML = on ? '<span class="spinner"></span>' : orig; }

// ── Modal ─────────────────────────────────────────────────────
function openModal(id)  { const el = document.getElementById(id); if (el) el.style.display = 'flex'; }
function closeModal(id) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }

// ── Setup top bar profile ─────────────────────────────────────
function setupTopBar(profile) {
  const av = document.getElementById('user-avatar');
  if (av) av.textContent = profile.name.charAt(0).toUpperCase();
  const nm = document.getElementById('user-name');
  if (nm) nm.textContent = profile.name.split(' ')[0];
  const lb = document.getElementById('logout-btn');
  if (lb) lb.addEventListener('click', logout);
}
