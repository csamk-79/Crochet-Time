// ===== My Crochet: app.js (setup, sign-in, page routing, settings) =====
const SB_URL = 'https://umlhppbviurxugvkvnsb.supabase.co';
const SB_KEY = 'sb_publishable_mOaiP39Odmea9DaEhRKg7A_kwhC4rJE';
const sb = supabase.createClient(SB_URL, SB_KEY, {
  auth: { storageKey: 'crochet-auth', persistSession: true, autoRefreshToken: true }
});

const $ = s => document.querySelector(s);
const app = $('#app');
const S = { user: null, patterns: [], filter: localStorage.getItem('crochet-tab') || 'wishlist', q: '', cat: '', sel: new Set() };
const TABS = [['wishlist', 'Want to Make'], ['in_progress', 'In Progress'], ['archived', 'Archived'], ['album', 'Album']];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function today() { return new Date().toLocaleDateString('en-CA'); }
function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }
function progress(steps) {
  const real = (steps || []).filter(s => !s.is_heading);
  const d = real.filter(s => s.done).length;
  return { d, t: real.length, pct: real.length ? Math.round(d * 100 / real.length) : 0 };
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 4500);
}

/* ---------- Appearance ---------- */
function applyTheme() {
  const t = localStorage.getItem('crochet-theme') || 'system';
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

/* ---------- Start + page routing ---------- */
async function start() {
  const { data } = await sb.auth.getSession();
  S.user = data.session?.user || null;
  sb.auth.onAuthStateChange((_e, session) => {
    const had = !!S.user;
    S.user = session?.user || null;
    if (had !== !!S.user) route();
  });
  window.addEventListener('hashchange', route);
  route();
}

function route() {
  stopWake();
  // close any pop-up (photo, sheet, big counter) when moving to another page
  document.querySelectorAll('.photoview, .sheetbg, .bigc').forEach(x => x.remove());
  if (!S.user) return showLogin();
  const [page, id] = location.hash.slice(1).split('/');
  if (page === 'p' && id) return showPattern(id);
  if (page === 'edit' && id) return showEdit(id);
  if (page === 'pdf' && id) return showPdf(id);
  if (page === 'share') return showShared();
  if (page === 'stitches') return showStitches();
  if (page === 'stitch' && id) return showStitch(id);
  if (page === 'stitchedit' && id) return showStitchEdit(id);
  if (page === 'photopats') return showPhotoPats();
  if (page === 'photopat' && id) return showPhotoPat(id);
  if (page === 'pphotos' && id) return showPatternPhotos(id);
  if (page === 'settings') return showSettings();
  showHome();
}

/* ---------- Sign in ---------- */
function showLogin() {
  app.innerHTML = `<div class="wrap"><div class="card login">
    <div class="logo">🧶</div><h1>My Crochet</h1>
    <input id="em" type="email" placeholder="Email" autocomplete="username">
    <input id="pw" type="password" placeholder="Password" autocomplete="current-password">
    <button class="btn primary" id="go">Sign in</button>
    <p class="small muted">Use the same login as your recipes app.</p>
  </div></div>`;
  $('#go').onclick = async () => {
    $('#go').disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
    if (error) { toast(error.message); $('#go').disabled = false; }
  };
}

/* The add / edit pattern page lives in edit.js */

/* ---------- Settings ---------- */
function showSettings() {
  const t = localStorage.getItem('crochet-theme') || 'system';
  app.innerHTML = `<header class="top"><a class="icon" href="#" aria-label="Back">←</a><h1>Settings</h1><span class="icon"></span></header>
  <div class="wrap">
    <div class="card"><b>Appearance</b>
      <div class="seg">${[['light', 'Light'], ['dark', 'Dark'], ['system', 'Phone default']]
        .map(([k, l]) => `<button class="${t === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    </div>
    <div class="card" id="backupcard"></div>
    <div class="card"><b>Account</b><p class="small muted">${esc(S.user.email)}</p>
      <button class="btn" id="out">Sign out</button></div>
    <button class="btn" id="reload">Refresh app</button>
  </div>`;
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    localStorage.setItem('crochet-theme', b.dataset.t);
    applyTheme();
    showSettings();
  });
  $('#out').onclick = async () => { await sb.auth.signOut(); location.hash = ''; };
  $('#reload').onclick = () => location.reload();
  renderBackupCard();
}
