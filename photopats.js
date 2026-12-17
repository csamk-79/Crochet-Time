// ===== My Crochet: photopats.js (Photo Patterns section, photo viewer, pattern thumbnails) =====
const PP = { list: [], q: '' };

/* ---------- Thumbnails ---------- */
/* The picture that stands for a pattern: its picture, the link's picture, or its newest finished photo */
function thumbPath(p) {
  if (p.cover_path) return p.cover_path;
  const done = (p.crochet_photos || []).slice().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  return done.length ? done[0].path : '';
}
function thumbUrl(p) {
  const path = thumbPath(p);
  if (p.cover_path || !p.cover_url) return path ? photoUrlCache[path] || '' : '';
  return safeUrl(p.cover_url);
}
async function loadThumbs(pats) {
  await photoUrls(pats.map(thumbPath).filter(Boolean));
}
function thumbHtml(p, cls) {
  const u = thumbUrl(p);
  return u ? `<img class="${cls}" src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'${cls} none',textContent:'🧶'}))">`
    : `<div class="${cls} none">🧶</div>`;
}

/* Full-screen picture with no delete button (covers, link pictures) */
function showImage(url, caption) {
  const m = document.createElement('div');
  m.className = 'photoview';
  m.innerHTML = `<div class="pvtop"><button class="icon pvx" aria-label="Close">✕</button>
    <div class="pvcap">${esc(caption || '')}</div></div>
    <img src="${esc(url)}" alt="${esc(caption || 'Picture')}" referrerpolicy="no-referrer">`;
  m.querySelector('.pvx').onclick = () => m.remove();
  document.body.appendChild(m);
}

/* Uploads pattern-page pictures (kept bigger than other photos so small print stays readable) */
async function uploadPages(files, folder, btn) {
  const paths = [];
  for (let i = 0; i < files.length; i++) {
    if (btn) btn.textContent = `Uploading picture ${i + 1} of ${files.length}…`;
    const path = `${S.user.id}/${folder}/page-${Date.now()}-${i}.jpg`;
    const up = await sb.storage.from('crochet').upload(path, await shrinkImage(files[i], 2400), { contentType: 'image/jpeg' });
    if (up.error) { if (paths.length) sb.storage.from('crochet').remove(paths); throw up.error; }
    paths.push(path);
  }
  return paths;
}

/* ---------- The Photo Patterns list ---------- */
async function showPhotoPats() {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const { data, error } = await sb.from('crochet_photo_patterns').select('*').order('updated_at', { ascending: false });
  if (error) { app.innerHTML = `<p class="center pad">Couldn't load photo patterns: ${esc(error.message)}</p>`; return; }
  PP.list = data;
  await photoUrls(data.map(x => x.paths[0]).filter(Boolean));
  app.innerHTML = `<header class="top"><a class="icon" href="#" aria-label="Back">←</a><h1>📷 Photo Patterns</h1><span class="icon"></span></header>
  <div class="wrap">
    <input class="search" id="ppq" type="search" placeholder="Search photo patterns…" value="${esc(PP.q)}">
    <div id="pplist"></div>
    <p class="small muted center">Tip: press and hold a pattern to rename, delete, or move it to Want to Make.</p>
  </div>
  <button class="fab" id="ppnew" aria-label="Add a photo pattern">+</button>
  <input type="file" id="ppin" accept="image/*" multiple style="display:none">`;
  $('#ppq').oninput = e => { PP.q = e.target.value; renderPPList(); };
  $('#ppnew').onclick = () => $('#ppin').click();
  $('#ppin').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addPhotoPat(f); };
  wirePPList();
  renderPPList();
}

function renderPPList() {
  const q = PP.q.trim().toLowerCase();
  const list = PP.list.filter(x => !q || [x.name, x.notes].join(' ').toLowerCase().includes(q));
  $('#pplist').innerHTML = list.length ? `<div class="photogrid">${list.map(x => `
    <button class="ph pp" data-id="${x.id}"><img src="${esc(photoUrlCache[x.paths[0]] || '')}" alt="${esc(x.name)}" loading="lazy">
      <span class="phcap">${esc(x.name)}${x.paths.length > 1 ? ` · ${x.paths.length} pages` : ''}</span></button>`).join('')}</div>`
    : `<p class="muted center pad">${PP.list.length ? 'No matches.' : 'No photo patterns yet. Tap + to take a picture of a pattern or pick one from your phone.'}</p>`;
}

/* Tap opens it; press and hold shows the options */
function wirePPList() {
  const list = $('#pplist');
  let timer = null, held = false, sx = 0, sy = 0;
  const hold = b => { if (held) return; held = true; clearTimeout(timer); if (navigator.vibrate) navigator.vibrate(30); ppOptions(b.dataset.id); };
  list.addEventListener('pointerdown', e => {
    const b = e.target.closest('.pp');
    if (!b) return;
    held = false; sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => hold(b), 500);
  });
  list.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) clearTimeout(timer); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => list.addEventListener(ev, () => clearTimeout(timer)));
  list.addEventListener('contextmenu', e => { const b = e.target.closest('.pp'); if (b) { e.preventDefault(); hold(b); } });
  list.addEventListener('click', e => {
    const b = e.target.closest('.pp');
    if (!b) return;
    if (held) { held = false; return; }
    location.hash = '#photopat/' + b.dataset.id;
  });
}

async function addPhotoPat(files) {
  const name = (prompt('Name this pattern:', '') || '').trim();
  if (!name) return toast('Not saved. It needs a name.');
  toast('Saving…');
  try {
    const paths = await uploadPages(files, 'photo-patterns', null);
    const { data, error } = await sb.from('crochet_photo_patterns').insert({ name, paths }).select().single();
    if (error) { sb.storage.from('crochet').remove(paths); throw error; }
    toast('Photo pattern saved 📷');
    location.hash = '#photopat/' + data.id;
  } catch (e) {
    alert("Couldn't save the picture: " + (e.message || e));
  }
}

function ppOptions(id) {
  const x = PP.list.find(y => y.id === id);
  if (!x) return;
  openSheet(`<b>${esc(x.name)}</b>
    <div class="sheetlist">
      <button class="sheetitem" data-sheet="rename">✏️ Rename</button>
      <button class="sheetitem" data-sheet="add">📷 Add another page</button>
      <button class="sheetitem" data-sheet="move">➡️ Move to Want to Make</button>
      <button class="sheetitem" data-sheet="delete">🗑 Delete</button>
    </div>
    <button class="btn" data-sheet="cancel">Cancel</button>`, async (v, b, close) => {
    close();
    if (v === 'rename') renamePP(x);
    if (v === 'add') addPagesPP(x);
    if (v === 'move') movePP(x);
    if (v === 'delete') deletePP(x);
  });
}

async function renamePP(x) {
  const name = (prompt('New name:', x.name) || '').trim();
  if (!name || name === x.name) return;
  const { error } = await sb.from('crochet_photo_patterns').update({ name, updated_at: new Date().toISOString() }).eq('id', x.id);
  if (error) return alert("Couldn't rename: " + error.message);
  x.name = name;
  if ($('#pplist')) renderPPList(); else showPhotoPat(x.id);
}

function addPagesPP(x) {
  let inp = $('#ppmore');
  if (!inp) {
    inp = document.createElement('input');
    Object.assign(inp, { type: 'file', accept: 'image/*', multiple: true, id: 'ppmore' });
    inp.style.display = 'none';
    document.body.appendChild(inp);
  }
  inp.onchange = async () => {
    const files = [...inp.files];
    inp.value = '';
    if (!files.length) return;
    toast('Uploading…');
    try {
      const added = await uploadPages(files, 'photo-patterns', null);
      const paths = [...x.paths, ...added];
      const { error } = await sb.from('crochet_photo_patterns').update({ paths, updated_at: new Date().toISOString() }).eq('id', x.id);
      if (error) { sb.storage.from('crochet').remove(added); throw error; }
      x.paths = paths;
      toast(files.length > 1 ? `${files.length} pages added` : 'Page added');
      location.hash === '#photopat/' + x.id ? showPhotoPat(x.id) : showPhotoPats();
    } catch (e) {
      alert("Couldn't add the picture: " + (e.message || e));
    }
  };
  inp.click();
}

/* Turns it into a regular pattern in Want to Make; the pictures come along */
async function movePP(x) {
  if (!confirm(`Move "${x.name}" to Want to Make? It becomes a regular pattern, with its pictures on the pattern page.`)) return;
  const { data, error } = await sb.from('crochet_patterns').insert({
    title: x.name, status: 'wishlist', notes: x.notes || '', photo_paths: x.paths, cover_path: x.paths[0] || null,
    pdf_pos: x.pdf_pos, pdf_rows: x.pdf_rows || 0
  }).select().single();
  if (error) return alert("Couldn't move it: " + error.message);
  const del = await sb.from('crochet_photo_patterns').delete().eq('id', x.id);
  if (del.error) toast('Moved, but the copy here could not be removed: ' + del.error.message);
  S.filter = 'wishlist';
  localStorage.setItem('crochet-tab', 'wishlist');
  toast('Moved to Want to Make');
  location.hash = '#p/' + data.id;
}

async function deletePP(x) {
  if (!confirm(`Delete "${x.name}" and its pictures? This cannot be undone.`)) return;
  const { error } = await sb.from('crochet_photo_patterns').delete().eq('id', x.id);
  if (error) return alert("Couldn't delete: " + error.message);
  if (x.paths.length) sb.storage.from('crochet').remove(x.paths);
  toast('Deleted');
  location.hash = '#photopats';
  if ($('#pplist')) { PP.list = PP.list.filter(y => y.id !== x.id); renderPPList(); }
}

/* ---------- Viewing the pictures (highlight bar + row counter, like the PDF viewer) ---------- */
async function showPhotoPat(id) {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const r = await sb.from('crochet_photo_patterns').select('*').eq('id', id).single();
  if (r.error) { app.innerHTML = `<p class="center pad">Couldn't load: ${esc(r.error.message)}</p>`; return; }
  if (!PP.list.some(y => y.id === id)) PP.list.push(r.data);
  else PP.list = PP.list.map(y => (y.id === id ? r.data : y));
  openImgViewer('crochet_photo_patterns', { ...r.data, title: r.data.name }, r.data.paths, '#photopats',
    '<button class="icon" id="ppmenu" aria-label="Options">⋯</button>');
  $('#ppmenu').onclick = () => ppOptions(id);
}

async function showPatternPhotos(id) {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const r = await sb.from('crochet_patterns').select('id, title, photo_paths, pdf_pos, pdf_rows').eq('id', id).single();
  if (r.error || !(r.data.photo_paths || []).length) { app.innerHTML = `<p class="center pad">No pattern photos on this pattern.</p>`; return; }
  openImgViewer('crochet_patterns', r.data, r.data.photo_paths, '#p/' + id, '');
}

async function openImgViewer(table, rec, paths, back, extra) {
  P = { table, p: rec, doc: null, imgs: paths, zoom: parseFloat(localStorage.getItem('crochet-zoom')) || 1, renderId: 0 };
  app.innerHTML = `<header class="top"><a class="icon" href="${back}" aria-label="Back">←</a>
    <h1 class="ellip">${esc(rec.title)}</h1>
    <button class="icon" id="zout" aria-label="Zoom out">➖</button><button class="icon" id="zin" aria-label="Zoom in">➕</button><button class="icon" id="hltog" aria-label="Show or hide the highlight bar">🖍️</button>${extra}</header>
  <div id="pdfwrap"><div id="pdfinner"><div id="pages"><p class="muted center pad">Opening pictures…</p></div>
    <div id="hl" aria-label="Highlight bar"></div></div></div>
  <div class="pdfbar">
    <button class="cb" id="hup" aria-label="Move highlight up">▲</button>
    <button class="cb" id="hdown" aria-label="Move highlight down">▼</button>
    <button class="cb" id="rminus" aria-label="Row minus">−</button>
    <span class="cnum" id="rnum">${rec.pdf_rows || 0}</span>
    <button class="cb plus" id="rplus">+ Row</button>
  </div>`;
  $('#zin').onclick = () => setZoom(P.zoom + 0.25);
  $('#zout').onclick = () => setZoom(P.zoom - 0.25);
  $('#hup').onclick = () => nudgeBar(-1);
  $('#hdown').onclick = () => nudgeBar(1);
  $('#rplus').onclick = () => setRows((P.p.pdf_rows || 0) + 1);
  $('#rminus').onclick = () => setRows(Math.max(0, (P.p.pdf_rows || 0) - 1));
  wireBar();
  wireHlToggle();
  if (wakeWanted()) startWake();
  await photoUrls(paths);
  renderImgs(true);
}

async function renderImgs(first) {
  const box = $('#pages');
  if (!box || !P.imgs) return;
  const myId = ++P.renderId;
  const keep = first ? P.p.pdf_pos : barFrac();
  const w = $('#pdfwrap').clientWidth * P.zoom;
  $('#pdfinner').style.width = w + 'px';
  $('#hl').style.height = Math.round(30 * P.zoom) + 'px';
  box.innerHTML = P.imgs.map(p => `<img class="pgimg" src="${esc(photoUrlCache[p] || '')}" alt="Pattern page" style="width:${w}px">`).join('');
  await Promise.all([...box.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
  if (myId !== P.renderId || !$('#pages')) return;
  setBarTop(keep != null ? keep * box.offsetHeight : 40);
  $('#hl').scrollIntoView({ block: 'center' });
}
