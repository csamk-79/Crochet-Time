// ===== My Crochet: app.js (setup, sign-in, add/edit pattern, settings) =====
const SB_URL = 'https://umlhppbviurxugvkvnsb.supabase.co';
const SB_KEY = 'sb_publishable_mOaiP39Odmea9DaEhRKg7A_kwhC4rJE';
const sb = supabase.createClient(SB_URL, SB_KEY, {
  auth: { storageKey: 'crochet-auth', persistSession: true, autoRefreshToken: true }
});

const $ = s => document.querySelector(s);
const app = $('#app');
const S = { user: null, patterns: [], filter: localStorage.getItem('crochet-tab') || 'wishlist', q: '', cat: '', sel: new Set() };
const TABS = [['wishlist', 'Want to Make'], ['in_progress', 'In Progress'], ['archived', '📦 Archived']];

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
  if (!S.user) return showLogin();
  const [page, id] = location.hash.slice(1).split('/');
  if (page === 'p' && id) return showPattern(id);
  if (page === 'edit' && id) return showEdit(id);
  if (page === 'pdf' && id) return showPdf(id);
  if (page === 'share') return showShared();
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

/* ---------- Add / edit pattern ---------- */
function parseSteps(text) {
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => ({
    body: l,
    is_heading: /:$/.test(l) && !/\d/.test(l) && l.length < 60
  }));
}

let editCats = new Set();
let pendingPdf = null, removePdf = false, editP = {};

/* The PDF part of the entry page: attach, replace or remove */
function renderPdfBox(p) {
  const has = pendingPdf || (p.pdf_path && !removePdf);
  $('#pdfbox').innerHTML = has
    ? `<div class="pdfrow">📄 <span class="ellip">${esc(pendingPdf ? pendingPdf.name : 'PDF attached')}</span>
        <button type="button" class="sbtn" id="pdfrep">Replace</button>
        <button type="button" class="sbtn danger" id="pdfrm">Remove</button></div>`
    : '<button type="button" class="btn" id="pdfadd">📄 Attach a downloaded PDF</button>';
  const pick = () => $('#pdfin').click();
  if ($('#pdfadd')) $('#pdfadd').onclick = pick;
  if ($('#pdfrep')) $('#pdfrep').onclick = pick;
  if ($('#pdfrm')) $('#pdfrm').onclick = () => { pendingPdf = null; removePdf = true; renderPdfBox(p); };
}
function renderCats() {
  $('#f_cats').innerHTML = allCategories([...editCats]).map(c =>
    `<button type="button" class="chipbtn ${editCats.has(c) ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('') +
    '<button type="button" class="chipbtn add" id="addcat">+ New</button>';
}

async function showEdit(id, preset) {
  let p = { title: '', status: 'wishlist', tags: [], categories: [], hook_size: '', yarn: '', yarn_weight: '', terms: 'US', source_url: '', notes: '' };
  let steps = [];
  if (id !== 'new') {
    app.innerHTML = `<p class="muted center pad">Loading…</p>`;
    const r = await sb.from('crochet_patterns').select('*').eq('id', id).single();
    if (r.error) return toast(r.error.message);
    p = r.data;
    const s = await sb.from('crochet_steps').select('*').eq('pattern_id', id).order('position');
    steps = s.data || [];
  }
  editCats = new Set(p.categories || []);
  editP = p;
  pendingPdf = preset?.pdf || null;
  removePdf = false;
  if (preset?.url) p.source_url = preset.url;
  if (preset?.title && !p.title) p.title = preset.title;
  const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
  app.innerHTML = `<header class="top"><a class="icon" href="${id === 'new' ? '#' : '#p/' + id}" aria-label="Back">←</a>
    <h1>${id === 'new' ? 'New pattern' : 'Edit pattern'}</h1><span class="icon"></span></header>
  <div class="wrap form">
    <label>Pattern link <span class="small muted">(paste it, then tap Fill in)</span><input id="f_url" type="url" value="${esc(p.source_url)}" placeholder="https://"></label>
    <button class="btn" id="fill">✨ Fill in from link</button>
    <button class="btn" id="scan">📷 Scan a page (photo, picture or scanned PDF)</button>
    <input type="file" id="scanin" accept="image/*,application/pdf,.pdf" multiple hidden>
    <div class="flabel">Pattern PDF <span class="small muted">(for patterns you've downloaded)</span></div>
    <div id="pdfbox"></div>
    <input type="file" id="pdfin" accept="application/pdf,.pdf" hidden>
    <label>Name<input id="f_title" value="${esc(p.title)}"></label>
    <div class="flabel">Categories <span class="small muted">(tap to pick one or more)</span></div>
    <div class="chips" id="f_cats"></div>
    <label>Tags <span class="small muted">(extra words to search by, commas between)</span><input id="f_tags" value="${esc((p.tags || []).join(', '))}"></label>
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
  renderCats();
  renderPdfBox(p);
  $('#pdfin').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    pendingPdf = f;
    removePdf = false;
    if (!$('#f_title').value.trim()) $('#f_title').value = f.name.replace(/\.pdf$/i, '');
    renderPdfBox(p);
  };
  $('#f_cats').onclick = e => {
    const b = e.target.closest('.chipbtn');
    if (!b) return;
    if (b.id === 'addcat') {
      const name = (prompt('New category name:') || '').trim();
      if (name) editCats.add(name);
    } else {
      const c = b.dataset.c;
      editCats.has(c) ? editCats.delete(c) : editCats.add(c);
    }
    renderCats();
  };
  $('#save').onclick = () => savePattern(id, p, steps);
  $('#fill').onclick = fillFromLink;
  $('#scan').onclick = () => $('#scanin').click();
  $('#scanin').onchange = e => { scanPages([...e.target.files]); e.target.value = ''; };
  if ($('#del')) $('#del').onclick = () => deletePattern(id, p.pdf_path);
  if (preset?.url) fillFromLink();
}

/* Words in a pattern's name that suggest a category */
const CAT_MATCH = {
  'Hats': /\b(hats?|beanies?|caps?|berets?|bonnets?)\b/i,
  'Blankets': /\b(blankets?|afghans?|throws?|quilts?)\b/i,
  'Amigurumi': /\b(amigurumi|plushies?|plush|toys?|stuffies?)\b/i,
  'Clothes': /\b(sweaters?|cardigans?|tops?|shrugs?|ponchos?|vests?|dress(es)?|skirts?|pullovers?|tees?|jumpers?)\b/i,
  'Bags': /\b(bags?|totes?|purses?|pouch(es)?|baskets?)\b/i,
  'Scarves & Shawls': /\b(scarf|scarves|shawls?|cowls?|wraps?)\b/i,
  'Baby': /\b(baby|babies|newborn|infant)\b/i,
  'Home Decor': /\b(pillows?|cushions?|rugs?|coasters?|garlands?|wall hanging|decor|placemats?)\b/i,
  'Accessories': /\b(headbands?|mittens?|gloves?|socks?|slippers?|keychains?|bookmarks?|scrunchies?|ear warmers?)\b/i,
  'Holiday': /\b(christmas|halloween|easter|thanksgiving|valentine'?s?|holiday|ornaments?)\b/i,
  'Dishcloths': /\b(dishcloths?|washcloths?|dish cloths?|scrubb(y|ies))\b/i
};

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
    if (data.terms === 'UK') $('#f_terms').value = 'UK';
    if (!editCats.size) {
      const name = $('#f_title').value;
      Object.entries(CAT_MATCH).forEach(([c, re]) => { if (re.test(name)) editCats.add(c); });
      renderCats();
    }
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
  const fail = msg => { toast(msg); btn.disabled = false; btn.textContent = 'Save'; };
  const rec = {
    title: $('#f_title').value.trim() || 'Untitled pattern',
    categories: [...editCats],
    tags: $('#f_tags').value.split(',').map(t => t.trim()).filter(Boolean),
    hook_size: $('#f_hook').value.trim(),
    yarn_weight: $('#f_weight').value.trim(),
    yarn: $('#f_yarn').value.trim(),
    terms: $('#f_terms').value,
    source_url: $('#f_url').value.trim(),
    notes: $('#f_notes').value.trim(),
    updated_at: new Date().toISOString()
  };
  let pid = id;
  if (id === 'new') {
    rec.status = 'wishlist'; // new patterns always start in Want to Make
    S.filter = 'wishlist';
    localStorage.setItem('crochet-tab', 'wishlist');
    const r = await sb.from('crochet_patterns').insert(rec).select().single();
    if (r.error) return fail(r.error.message);
    pid = r.data.id;
  } else {
    const r = await sb.from('crochet_patterns').update(rec).eq('id', id);
    if (r.error) return fail(r.error.message);
  }

  // Upload a new PDF, or remove the old one
  if (pendingPdf || removePdf) {
    btn.textContent = pendingPdf ? 'Uploading PDF…' : 'Saving…';
    let newPath = null;
    if (pendingPdf) {
      newPath = `${S.user.id}/${pid}/pattern-${Date.now()}.pdf`;
      const up = await sb.storage.from('crochet').upload(newPath, pendingPdf, { contentType: 'application/pdf' });
      if (up.error) return fail('PDF not uploaded: ' + up.error.message);
    }
    const r2 = await sb.from('crochet_patterns').update({ pdf_path: newPath, pdf_pos: null, pdf_rows: 0 }).eq('id', pid);
    if (r2.error) return fail(r2.error.message);
    if (old.pdf_path) sb.storage.from('crochet').remove([old.pdf_path]);
    pendingPdf = null;
    removePdf = false;
  }

  // Replace steps only if the instructions changed; keep checkmarks, counters and your place on unchanged lines
  const parsed = parseSteps($('#f_steps').value);
  if (parsed.map(s => s.body).join('\n') !== oldSteps.map(s => s.body).join('\n')) {
    const pool = {};
    oldSteps.forEach(s => (pool[s.body] = pool[s.body] || []).push(s));
    let focusAt = -1;
    const rows = parsed.map((s, i) => {
      const m = (pool[s.body] || []).shift();
      if (m && m.id === old.focus_step_id) focusAt = i;
      return { pattern_id: pid, position: i, body: s.body, is_heading: s.is_heading,
        done: m ? m.done : false, row_count: m ? m.row_count : 0, repeat_count: m ? m.repeat_count : 0 };
    });
    let inserted = [];
    if (rows.length) {
      const ins = await sb.from('crochet_steps').insert(rows).select('id, position');
      if (ins.error) return fail('Steps not saved: ' + ins.error.message);
      inserted = ins.data || [];
    }
    if (oldSteps.length) {
      const del = await sb.from('crochet_steps').delete().in('id', oldSteps.map(s => s.id));
      if (del.error) return fail(del.error.message);
    }
    const newFocus = inserted.find(s => s.position === focusAt);
    await sb.from('crochet_patterns').update({ focus_step_id: newFocus ? newFocus.id : null }).eq('id', pid);
  }
  location.hash = '#p/' + pid;
}

async function deletePattern(id, pdfPath) {
  if (!confirm('Delete this pattern and all its progress? This cannot be undone.')) return;
  const { error } = await sb.from('crochet_patterns').delete().eq('id', id);
  if (error) return toast(error.message);
  if (pdfPath) sb.storage.from('crochet').remove([pdfPath]);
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
