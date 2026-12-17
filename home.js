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
    .select('*, crochet_steps(done, is_heading), crochet_photos(path, created_at)')
    .order('updated_at', { ascending: false });
  if (error) { app.innerHTML = `<p class="center pad">Couldn't load patterns: ${esc(error.message)}</p>`; return; }
  S.patterns = data;
  await loadThumbs(data);
  S.sel.clear();
  const used = allCategories().filter(c => S.patterns.some(p => (p.categories || []).includes(c)));
  if (S.cat && !used.includes(S.cat)) S.cat = '';
  if (!TABS.some(([k]) => k === S.filter)) S.filter = 'wishlist';
  app.innerHTML = `<header class="top" id="hdr"></header>
  <div class="wrap">
    <input class="search" id="q" type="search" placeholder="Search name, category, yarn, hook…" value="${esc(S.q)}">
    ${used.length ? `<select class="catsel" id="cat"><option value="">All categories</option>
      ${used.map(c => `<option value="${esc(c)}" ${S.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
    <div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${S.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    <div id="list"></div>
    <p class="small muted center" id="tip">Tip: press and hold a pattern for more options.</p>
  </div>
  <a class="fab" href="#edit/new" aria-label="Add pattern">+</a>`;
  $('#q').oninput = e => { S.q = e.target.value; renderList(); };
  if ($('#cat')) $('#cat').onchange = e => { S.cat = e.target.value; renderList(); };
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    S.filter = b.dataset.f;
    localStorage.setItem('crochet-tab', S.filter);
    S.sel.clear();
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === b));
    renderHeader();
    renderList();
  });
  wireList();
  renderHeader();
  renderList();
}

function isArchived(p) { return p.archived || p.status === 'finished'; }

function visiblePatterns() {
  const q = S.q.trim().toLowerCase();
  return S.patterns.filter(p =>
    (S.filter === 'archived' ? isArchived(p) : !isArchived(p) && p.status === S.filter) &&
    (!S.cat || (p.categories || []).includes(S.cat)) &&
    (!q || [p.title, p.notes, p.yarn, p.hook_size, p.yarn_weight, (p.tags || []).join(' '), (p.categories || []).join(' ')]
      .join(' ').toLowerCase().includes(q)));
}

function renderList() {
  const album = S.filter === 'album';
  $('.fab').style.display = album || S.sel.size ? 'none' : '';
  $('#tip').style.display = album ? 'none' : '';
  if (album) return renderAlbum();
  const list = visiblePatterns();
  const empty = S.q.trim() || S.cat ? 'No matches.'
    : S.filter === 'archived' ? 'No archived patterns yet. Finished projects end up here.'
    : S.filter === 'in_progress' ? 'Nothing in progress. Press and hold a pattern in Want to Make, then tap Start.'
    : 'No patterns here yet. Tap + to add one.';
  $('#list').innerHTML = list.length ? list.map(card).join('') : `<p class="muted center pad">${empty}</p>`;
}

function card(p) {
  const pr = progress(p.crochet_steps);
  const selecting = S.sel.size > 0, on = S.sel.has(p.id);
  return `<div class="card pcard withthumb ${on ? 'sel' : ''}" data-id="${p.id}">${thumbHtml(p, 'pthumb')}<div class="pinfo">
    <div class="row"><b>${esc(p.title)}</b>
      ${selecting ? `<span class="selmark">${on ? '✓' : ''}</span>` : (p.pdf_path ? '<span class="chip">PDF</span>' : '')}</div>
    ${(p.categories || []).length || (p.tags || []).length ? `<div class="tags">
      ${(p.categories || []).map(c => `<span class="chip">${esc(c)}</span>`).join('')}
      ${(p.tags || []).map(t => `<span class="chip tag">${esc(t)}</span>`).join('')}</div>` : ''}
    ${pr.t ? `<div class="bar"><i style="width:${pr.pct}%"></i></div><div class="small muted">${pr.d} of ${pr.t} steps · ${pr.pct}%</div>` : ''}
  </div></div>`;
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
    h.innerHTML = `<h1 class="ellip">🧶 My Crochet</h1><a class="sbtn" href="#photopats">📷 Photos</a><a class="sbtn" href="#stitches">🧵 Stitches</a>
      <a class="icon" href="#settings" aria-label="Settings">⚙️</a>`;
    return;
  }
  h.className = 'top selbar';
  const btns = S.filter === 'wishlist'
    ? '<button class="sbtn" id="startp">▶ Start</button><button class="sbtn" id="arch">📦</button>'
    : S.filter === 'in_progress'
      ? '<button class="sbtn" id="arch">📦 Archive</button>'
      : '<button class="sbtn" id="unarch">↩ To home</button>';
  h.innerHTML = `<button class="icon" id="selx" aria-label="Cancel">✕</button><h1>${n} selected</h1>
    ${btns}<button class="sbtn danger" id="seldel" aria-label="Delete">🗑</button>`;
  $('#selx').onclick = () => { S.sel.clear(); renderHeader(); renderList(); };
  if ($('#startp')) $('#startp').onclick = startSelected;
  if ($('#arch')) $('#arch').onclick = archiveSelected;
  if ($('#unarch')) $('#unarch').onclick = unarchiveSelected;
  $('#seldel').onclick = bulkDelete;
}

/* Saves a change to every selected pattern; shows a pop-up if it fails */
async function updateSelected(fields, onlyWhere) {
  let q = sb.from('crochet_patterns').update(fields).in('id', [...S.sel]);
  if (onlyWhere) q = onlyWhere(q);
  const { data, error } = await q.select('id');
  if (error) { alert("Couldn't save: " + error.message); return null; }
  (data || []).forEach(r => Object.assign(S.patterns.find(p => p.id === r.id) || {}, fields));
  return data || [];
}

function doneSelecting(msg) {
  const n = S.sel.size;
  toast(`${msg}: ${n} pattern${n > 1 ? 's' : ''}`);
  S.sel.clear();
  renderHeader();
  renderList();
}

async function startSelected() {
  const now = new Date().toISOString();
  if (!(await updateSelected({ status: 'in_progress', updated_at: now }))) return;
  await updateSelected({ started_on: today() }, q => q.is('started_on', null));
  doneSelecting('Moved to In Progress');
}

async function archiveSelected() {
  if (!(await updateSelected({ archived: true }))) return;
  doneSelecting('Archived');
}

async function unarchiveSelected() {
  const finished = S.patterns.filter(p => S.sel.has(p.id) && p.status === 'finished').map(p => p.id);
  // Make it again: offer to clear the old checkmarks, counters and dates
  const fresh = finished.length && confirm(`Making ${finished.length > 1 ? 'these' : 'it'} again? Tap OK to start fresh ` +
    '(clears the old checkmarks, counters and dates). Tap Cancel to keep them.');
  if (!(await updateSelected({ archived: false }))) return;
  // finished projects go back to Want to Make
  await updateSelected({ status: 'wishlist' }, q => q.eq('status', 'finished'));
  if (fresh) {
    const reset = { focus_step_id: null, pdf_rows: 0, pdf_pos: null, started_on: null, finished_on: null };
    const a = await sb.from('crochet_steps').update({ done: false, row_count: 0, repeat_count: 0 }).in('pattern_id', finished);
    const b = await sb.from('crochet_patterns').update(reset).in('id', finished);
    if (a.error || b.error) alert("Couldn't clear the old progress: " + (a.error || b.error).message);
    else S.patterns.forEach(p => { if (finished.includes(p.id)) { Object.assign(p, reset); (p.crochet_steps || []).forEach(s => { s.done = false; }); } });
  }
  doneSelecting(fresh ? 'Ready to make again' : 'Moved back to home');
}

async function bulkDelete() {
  const ids = [...S.sel];
  if (!confirm(`Delete ${ids.length} pattern${ids.length > 1 ? 's' : ''} and all progress? This cannot be undone. (Photos stay in your Album.)`)) return;
  const { error } = await sb.from('crochet_patterns').delete().in('id', ids);
  if (error) return alert("Couldn't delete: " + error.message);
  const files = S.patterns.filter(p => S.sel.has(p.id))
    .flatMap(p => [p.pdf_path, p.cover_path, ...(p.photo_paths || [])]).filter(Boolean);
  if (files.length) sb.storage.from('crochet').remove(files);
  S.patterns = S.patterns.filter(p => !S.sel.has(p.id));
  toast('Deleted');
  S.sel.clear();
  renderHeader();
  renderList();
}
