// ===== My Crochet: app.js (setup, sign-in, pattern list, editor, settings) =====
const SB_URL = 'https://umlhppbviurxugvkvnsb.supabase.co';
const SB_KEY = 'sb_publishable_mOaiP39Odmea9DaEhRKg7A_kwhC4rJE';
const sb = supabase.createClient(SB_URL, SB_KEY, {
  auth: { storageKey: 'crochet-auth', persistSession: true, autoRefreshToken: true }
});

const $ = s => document.querySelector(s);
const app = $('#app');
const S = { user: null, patterns: [], filter: 'in_progress', q: '' };
const STATUSES = [['in_progress', 'In Progress'], ['wishlist', 'Wishlist'], ['finished', 'Finished']];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function today() { return new Date().toLocaleDateString('en-CA'); }
function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }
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
  if (!S.user) return showLogin();
  const [page, id] = location.hash.slice(1).split('/');
  if (page === 'p' && id) return showPattern(id);
  if (page === 'edit' && id) return showEdit(id);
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

/* ---------- Pattern list ---------- */
function progress(steps) {
  const real = (steps || []).filter(s => !s.is_heading);
  const d = real.filter(s => s.done).length;
  return { d, t: real.length, pct: real.length ? Math.round(d * 100 / real.length) : 0 };
}

async function showHome() {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const { data, error } = await sb.from('crochet_patterns')
    .select('*, crochet_steps(done, is_heading)')
    .order('updated_at', { ascending: false });
  if (error) { app.innerHTML = `<p class="center pad">Couldn't load patterns: ${esc(error.message)}</p>`; return; }
  S.patterns = data;
  const tabs = [...STATUSES, ['all', 'All']];
  app.innerHTML = `<header class="top"><h1>🧶 My Crochet</h1><a class="icon" href="#settings" aria-label="Settings">⚙️</a></header>
  <div class="wrap">
    <input class="search" id="q" type="search" placeholder="Search name, tag, yarn, hook…" value="${esc(S.q)}">
    <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${S.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    <div id="list"></div>
  </div>
  <a class="fab" href="#edit/new" aria-label="Add pattern">+</a>`;
  $('#q').oninput = e => { S.q = e.target.value; renderList(); };
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    S.filter = b.dataset.f;
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === b));
    renderList();
  });
  renderList();
}

function renderList() {
  const q = S.q.trim().toLowerCase();
  const list = S.patterns.filter(p =>
    (S.filter === 'all' || p.status === S.filter) &&
    (!q || [p.title, p.notes, p.yarn, p.hook_size, p.yarn_weight, (p.tags || []).join(' ')].join(' ').toLowerCase().includes(q)));
  $('#list').innerHTML = list.length ? list.map(card).join('')
    : `<p class="muted center pad">${q ? 'No matches.' : 'No patterns here yet. Tap + to add one.'}</p>`;
}

function card(p) {
  const pr = progress(p.crochet_steps);
  return `<a class="card" href="#p/${p.id}">
    <div class="row"><b>${esc(p.title)}</b>${p.pdf_path ? '<span class="chip">PDF</span>' : ''}</div>
    ${p.tags?.length ? `<div class="tags">${p.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${pr.t ? `<div class="bar"><i style="width:${pr.pct}%"></i></div><div class="small muted">${pr.d} of ${pr.t} steps · ${pr.pct}%</div>` : ''}
  </a>`;
}

/* ---------- Add / edit pattern ---------- */
function parseSteps(text) {
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => ({
    body: l,
    is_heading: /:$/.test(l) && !/\d/.test(l) && l.length < 60
  }));
}

async function showEdit(id) {
  let p = { title: '', status: 'wishlist', tags: [], hook_size: '', yarn: '', yarn_weight: '', terms: 'US', source_url: '', notes: '' };
  let steps = [];
  if (id !== 'new') {
    app.innerHTML = `<p class="muted center pad">Loading…</p>`;
    const r = await sb.from('crochet_patterns').select('*').eq('id', id).single();
    if (r.error) return toast(r.error.message);
    p = r.data;
    const s = await sb.from('crochet_steps').select('*').eq('pattern_id', id).order('position');
    steps = s.data || [];
  }
  const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
  app.innerHTML = `<header class="top"><a class="icon" href="${id === 'new' ? '#' : '#p/' + id}" aria-label="Back">←</a>
    <h1>${id === 'new' ? 'New pattern' : 'Edit pattern'}</h1><span class="icon"></span></header>
  <div class="wrap form">
    <label>Pattern link <span class="small muted">(paste it, then tap Fill in)</span><input id="f_url" type="url" value="${esc(p.source_url)}" placeholder="https://"></label>
    <button class="btn" id="fill">✨ Fill in from link</button>
    <label>Name<input id="f_title" value="${esc(p.title)}"></label>
    <label>Status<select id="f_status">${STATUSES.map(([k, l]) => opt(k, p.status, l)).join('')}</select></label>
    <label>Tags <span class="small muted">(commas between: hat, amigurumi, gift)</span><input id="f_tags" value="${esc((p.tags || []).join(', '))}"></label>
    <div class="two">
      <label>Hook size<input id="f_hook" value="${esc(p.hook_size)}" placeholder="5 mm / H-8"></label>
      <label>Yarn weight<input id="f_weight" value="${esc(p.yarn_weight)}" placeholder="Worsted (4)"></label>
    </div>
    <label>Yarn <span class="small muted">(brand, color, amount)</span><input id="f_yarn" value="${esc(p.yarn)}"></label>
    <label>Pattern is written in<select id="f_terms">${opt('US', p.terms, 'US terms')}${opt('UK', p.terms, 'UK terms')}</select></label>
    <label>Instructions <span class="small muted">One step per line. A line ending in ":" (like "Body:") becomes a section heading.</span>
      <textarea id="f_steps" rows="12">${esc(steps.map(s => s.body).join('\n'))}</textarea></label>
    <label>Notes<textarea id="f_notes" rows="4">${esc(p.notes)}</textarea></label>
    <button class="btn primary" id="save">Save</button>
    ${id !== 'new' ? '<button class="btn danger" id="del">Delete pattern</button>' : ''}
  </div>`;
  $('#save').onclick = () => savePattern(id, p, steps);
  $('#fill').onclick = fillFromLink;
  if ($('#del')) $('#del').onclick = () => deletePattern(id);
}

/* Reads the pattern page through the import-pattern helper and fills in the form */
async function fillFromLink() {
  const url = $('#f_url').value.trim();
  if (!safeUrl(url)) return toast('Paste the full link first (starting with https://)');
  const btn = $('#fill');
  btn.disabled = true;
  btn.textContent = 'Reading the pattern…';
  try {
    const { data, error } = await sb.functions.invoke('import-pattern', { body: { url } });
    if (error) throw error;
    if (data.error) return toast(data.error);
    const fillIfEmpty = (sel, v) => { if (v && !$(sel).value.trim()) $(sel).value = v; };
    fillIfEmpty('#f_title', data.title);
    fillIfEmpty('#f_hook', data.hook_size);
    fillIfEmpty('#f_weight', data.yarn_weight);
    fillIfEmpty('#f_yarn', data.yarn);
    fillIfEmpty('#f_notes', data.notes);
    if (data.tags?.length) fillIfEmpty('#f_tags', data.tags.join(', '));
    if (data.terms === 'UK') $('#f_terms').value = 'UK';
    if (data.steps?.length) {
      const box = $('#f_steps');
      if (!box.value.trim() || confirm('Replace the instructions already in the box?')) box.value = data.steps.join('\n');
      toast(`Found ${data.steps.length} lines. Look them over, then tap Save.`);
    } else {
      toast("Filled in what I could, but couldn't find the instructions. Paste them into the box.");
    }
  } catch (e) {
    toast('Could not load: ' + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = '✨ Fill in from link';
  }
}

async function savePattern(id, old, oldSteps) {
  const btn = $('#save');
  btn.disabled = true;
  const fail = msg => { toast(msg); btn.disabled = false; };
  const rec = {
    title: $('#f_title').value.trim() || 'Untitled pattern',
    status: $('#f_status').value,
    tags: $('#f_tags').value.split(',').map(t => t.trim()).filter(Boolean),
    hook_size: $('#f_hook').value.trim(),
    yarn_weight: $('#f_weight').value.trim(),
    yarn: $('#f_yarn').value.trim(),
    terms: $('#f_terms').value,
    source_url: $('#f_url').value.trim(),
    notes: $('#f_notes').value.trim(),
    updated_at: new Date().toISOString()
  };
  if (rec.status === 'in_progress' && !old.started_on) rec.started_on = today();
  if (rec.status === 'finished' && !old.finished_on) rec.finished_on = today();

  let pid = id;
  if (id === 'new') {
    const r = await sb.from('crochet_patterns').insert(rec).select().single();
    if (r.error) return fail(r.error.message);
    pid = r.data.id;
  } else {
    const r = await sb.from('crochet_patterns').update(rec).eq('id', id);
    if (r.error) return fail(r.error.message);
  }

  // Replace steps only if the instructions changed; keep checkmarks/counters on unchanged lines
  const parsed = parseSteps($('#f_steps').value);
  if (parsed.map(s => s.body).join('\n') !== oldSteps.map(s => s.body).join('\n')) {
    const pool = {};
    oldSteps.forEach(s => (pool[s.body] = pool[s.body] || []).push(s));
    const rows = parsed.map((s, i) => {
      const m = (pool[s.body] || []).shift();
      return { pattern_id: pid, position: i, body: s.body, is_heading: s.is_heading,
        done: m ? m.done : false, row_count: m ? m.row_count : 0, repeat_count: m ? m.repeat_count : 0 };
    });
    if (rows.length) {
      const ins = await sb.from('crochet_steps').insert(rows);
      if (ins.error) return fail('Steps not saved: ' + ins.error.message);
    }
    if (oldSteps.length) {
      const del = await sb.from('crochet_steps').delete().in('id', oldSteps.map(s => s.id));
      if (del.error) return fail(del.error.message);
    }
  }
  location.hash = '#p/' + pid;
}

async function deletePattern(id) {
  if (!confirm('Delete this pattern and all its progress? This cannot be undone.')) return;
  const { error } = await sb.from('crochet_patterns').delete().eq('id', id);
  if (error) return toast(error.message);
  location.hash = '';
}

/* ---------- Settings ---------- */
function showSettings() {
  const t = localStorage.getItem('crochet-theme') || 'system';
  app.innerHTML = `<header class="top"><a class="icon" href="#" aria-label="Back">←</a><h1>Settings</h1><span class="icon"></span></header>
  <div class="wrap">
    <div class="card"><b>Appearance</b>
      <div class="seg">${[['light', 'Light'], ['dark', 'Dark'], ['system', 'Phone default']]
        .map(([k, l]) => `<button class="${t === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    </div>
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
}
