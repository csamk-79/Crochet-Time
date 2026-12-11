// ===== My Crochet: home.js (pattern list, search, categories, select / archive / delete) =====
const CATEGORIES = ['Clothes', 'Hats', 'Blankets', 'Amigurumi', 'Bags', 'Scarves & Shawls', 'Baby',
  'Home Decor', 'Accessories', 'Holiday', 'Dishcloths'];

function allCategories(extra) {
  const set = new Set(CATEGORIES);
  S.patterns.forEach(p => (p.categories || []).forEach(c => set.add(c)));
  (extra || []).forEach(c => set.add(c));
  return [...set];
}

async function showHome() {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const { data, error } = await sb.from('crochet_patterns')
    .select('*, crochet_steps(done, is_heading)')
    .order('updated_at', { ascending: false });
  if (error) { app.innerHTML = `<p class="center pad">Couldn't load patterns: ${esc(error.message)}</p>`; return; }
  S.patterns = data;
  S.sel.clear();
  const used = allCategories().filter(c => S.patterns.some(p => (p.categories || []).includes(c)));
  if (S.cat && !used.includes(S.cat)) S.cat = '';
  const tabs = [...STATUSES, ['all', 'All'], ['archived', '📦 Archived']];
  app.innerHTML = `<header class="top" id="hdr"></header>
  <div class="wrap">
    <input class="search" id="q" type="search" placeholder="Search name, category, yarn, hook…" value="${esc(S.q)}">
    ${used.length ? `<select class="catsel" id="cat"><option value="">All categories</option>
      ${used.map(c => `<option value="${esc(c)}" ${S.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
    <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${S.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    <div id="list"></div>
    <p class="small muted center">Tip: press and hold a pattern to archive or delete it.</p>
  </div>
  <a class="fab" href="#edit/new" aria-label="Add pattern">+</a>`;
  $('#q').oninput = e => { S.q = e.target.value; renderList(); };
  if ($('#cat')) $('#cat').onchange = e => { S.cat = e.target.value; renderList(); };
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    S.filter = b.dataset.f;
    S.sel.clear();
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === b));
    renderHeader();
    renderList();
  });
  wireList();
  renderHeader();
  renderList();
}

function visiblePatterns() {
  const q = S.q.trim().toLowerCase();
  return S.patterns.filter(p =>
    (S.filter === 'archived' ? p.archived : !p.archived && (S.filter === 'all' || p.status === S.filter)) &&
    (!S.cat || (p.categories || []).includes(S.cat)) &&
    (!q || [p.title, p.notes, p.yarn, p.hook_size, p.yarn_weight, (p.tags || []).join(' '), (p.categories || []).join(' ')]
      .join(' ').toLowerCase().includes(q)));
}

function renderList() {
  const list = visiblePatterns();
  const empty = S.q.trim() || S.cat ? 'No matches.'
    : S.filter === 'archived' ? 'No archived patterns.' : 'No patterns here yet. Tap + to add one.';
  $('#list').innerHTML = list.length ? list.map(card).join('') : `<p class="muted center pad">${empty}</p>`;
}

function card(p) {
  const pr = progress(p.crochet_steps);
  const selecting = S.sel.size > 0, on = S.sel.has(p.id);
  return `<div class="card pcard ${on ? 'sel' : ''}" data-id="${p.id}">
    <div class="row"><b>${esc(p.title)}</b>
      ${selecting ? `<span class="selmark">${on ? '✓' : ''}</span>` : (p.pdf_path ? '<span class="chip">PDF</span>' : '')}</div>
    ${(p.categories || []).length || (p.tags || []).length ? `<div class="tags">
      ${(p.categories || []).map(c => `<span class="chip">${esc(c)}</span>`).join('')}
      ${(p.tags || []).map(t => `<span class="chip tag">${esc(t)}</span>`).join('')}</div>` : ''}
    ${pr.t ? `<div class="bar"><i style="width:${pr.pct}%"></i></div><div class="small muted">${pr.d} of ${pr.t} steps · ${pr.pct}%</div>` : ''}
  </div>`;
}

/* Tap opens a pattern; press and hold selects it */
function wireList() {
  const list = $('#list');
  let timer = null, held = false, sx = 0, sy = 0;
  const hold = c => {
    if (held) return;
    held = true;
    clearTimeout(timer);
    toggleSel(c.dataset.id);
    if (navigator.vibrate) navigator.vibrate(30);
  };
  list.addEventListener('pointerdown', e => {
    const c = e.target.closest('.pcard');
    if (!c) return;
    held = false; sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => hold(c), 500);
  });
  list.addEventListener('pointermove', e => {
    if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) clearTimeout(timer);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => list.addEventListener(ev, () => clearTimeout(timer)));
  list.addEventListener('contextmenu', e => {
    const c = e.target.closest('.pcard');
    if (!c) return;
    e.preventDefault();
    hold(c);
  });
  list.addEventListener('click', e => {
    const c = e.target.closest('.pcard');
    if (!c) return;
    if (held) { held = false; return; }
    if (S.sel.size) toggleSel(c.dataset.id);
    else location.hash = '#p/' + c.dataset.id;
  });
}

function toggleSel(id) {
  S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id);
  renderHeader();
  renderList();
}

function renderHeader() {
  const h = $('#hdr');
  if (!h) return;
  const n = S.sel.size;
  $('.fab').style.display = n ? 'none' : '';
  if (!n) {
    h.className = 'top';
    h.innerHTML = `<h1>🧶 My Crochet</h1><a class="icon" href="#settings" aria-label="Settings">⚙️</a>`;
    return;
  }
  const archived = S.filter === 'archived';
  h.className = 'top selbar';
  h.innerHTML = `<button class="icon" id="selx" aria-label="Cancel">✕</button><h1>${n} selected</h1>
    ${archived ? '<button class="sbtn" id="unarch">↩ To home</button>' : '<button class="sbtn" id="arch">📦 Archive</button>'}
    <button class="sbtn danger" id="seldel">🗑 Delete</button>`;
  $('#selx').onclick = () => { S.sel.clear(); renderHeader(); renderList(); };
  if ($('#arch')) $('#arch').onclick = () => bulkUpdate({ archived: true }, 'Archived');
  if ($('#unarch')) $('#unarch').onclick = () => bulkUpdate({ archived: false }, 'Moved back to home');
  $('#seldel').onclick = bulkDelete;
}

async function bulkUpdate(fields, msg) {
  const ids = [...S.sel];
  const { error } = await sb.from('crochet_patterns').update(fields).in('id', ids);
  if (error) return toast(error.message);
  S.patterns.forEach(p => { if (S.sel.has(p.id)) Object.assign(p, fields); });
  toast(`${msg}: ${ids.length} pattern${ids.length > 1 ? 's' : ''}`);
  S.sel.clear();
  renderHeader();
  renderList();
}

async function bulkDelete() {
  const ids = [...S.sel];
  if (!confirm(`Delete ${ids.length} pattern${ids.length > 1 ? 's' : ''} and all progress? This cannot be undone.`)) return;
  const { error } = await sb.from('crochet_patterns').delete().in('id', ids);
  if (error) return toast(error.message);
  S.patterns = S.patterns.filter(p => !S.sel.has(p.id));
  toast('Deleted');
  S.sel.clear();
  renderHeader();
  renderList();
}
