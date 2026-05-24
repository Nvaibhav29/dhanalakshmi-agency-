// ============================================================
//  SHARED UTILITIES — auth, formatting, UI helpers
// ============================================================

// --- Toast Notifications ---
function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span style="font-size:18px">${icons[type]||'ℹ️'}</span><span class="toast-msg">${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => { toast.style.animation = 'fadeOut 0.4s ease forwards'; setTimeout(() => toast.remove(), 400); }, 2800);
}

// --- Currency Formatter (₹ Indian) ---
function fmt(amount) {
  return '₹' + Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// --- Date Formatters ---
function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true
  });
}
function todayISO() { return new Date().toISOString().split('T')[0]; }

// --- Base path helper (so pages in subdirs can link to root) ---
function basePath() {
  const p = window.location.pathname;
  return (p.includes('/owner/') || p.includes('/employee/')) ? '../' : '';
}

// --- Auth helpers ---
async function getSession()   { const { data } = await _supabase.auth.getSession(); return data.session; }
async function getUser()      { const s = await getSession(); return s?.user || null; }
async function getUserProfile() {
  const u = await getUser();
  if (!u) return null;
  const { data } = await _supabase.from('profiles').select('*').eq('id', u.id).single();
  return data;
}

async function requireAuth(expectedRole = null) {
  const session = await getSession();
  if (!session) { window.location.href = basePath() + 'index.html'; return null; }
  const profile = await getUserProfile();
  if (!profile) { await _supabase.auth.signOut(); window.location.href = basePath() + 'index.html'; return null; }
  if (expectedRole && profile.role !== expectedRole) {
    window.location.href = basePath() + (profile.role === 'owner' ? 'owner/dashboard.html' : 'employee/dashboard.html');
    return null;
  }
  return profile;
}

async function logout() {
  await _supabase.auth.signOut();
  window.location.href = basePath() + 'index.html';
}

// --- Status Badge HTML ---
function statusBadge(status) {
  const map = {
    paid:    '<span class="badge badge-success">✓ Paid</span>',
    partial: '<span class="badge badge-warning">◑ Partial</span>',
    pending: '<span class="badge badge-danger">○ Pending</span>'
  };
  return map[status] || '<span class="badge badge-neutral">Unknown</span>';
}

// --- Button loading state ---
function btnLoading(btn, loading, original) {
  btn.disabled = loading;
  btn.innerHTML = loading ? '<span class="spinner"></span> Saving...' : original;
}

// --- Setup shared sidebar (user info + hamburger + logout) ---
function setupSidebar(profile) {
  const el = (id) => document.getElementById(id);
  if (el('user-name'))   el('user-name').textContent   = profile.name;
  if (el('user-role'))   el('user-role').textContent   = profile.role.charAt(0).toUpperCase() + profile.role.slice(1);
  if (el('user-avatar')) el('user-avatar').textContent = profile.name.charAt(0).toUpperCase();
  if (el('logout-btn'))  el('logout-btn').addEventListener('click', logout);

  const ham     = el('hamburger');
  const sidebar = el('sidebar');
  const overlay = el('overlay');
  if (ham && sidebar && overlay) {
    ham.addEventListener('click', () => { sidebar.classList.toggle('open'); overlay.classList.toggle('show'); });
    overlay.addEventListener('click', () => { sidebar.classList.remove('open'); overlay.classList.remove('show'); });
  }
}

// --- Modal helpers ---
function openModal(id)  { document.getElementById(id).style.display = 'flex'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }
