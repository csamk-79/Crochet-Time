// ===== My Crochet: edit.js (add / edit pattern page: Link · Photo · PDF, details, save) =====
let editP = {}, editCats = new Set(), catsOpen = false;
let pendingPdf = null, removePdf = false, srcPhoto = null, linkMode = false;
let coverFile = null, removeCover = false, coverUrl = '', pagePhotos = [], removePages = false;

const ICONS = {
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  photo: '<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
  pdf: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 14h8M8 17h5"/>'
};
function icon(name, size) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}
function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }

function parseSteps(text) {
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => ({
    body: l,
    is_heading: /:$/.test(l) && !/\d/.test(l) && l.length < 60
  }));
}

/* ---------- The page ---------- */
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
  editP = p;
  editCats = new Set(p.categories || []);
  catsOpen = false;
  pendingPdf = preset?.pdf || null;
  removePdf = false;
  srcPhoto = null;
  linkMode = false;
  coverFile = null; removeCover = false; coverUrl = p.cover_url || ''; pagePhotos = []; removePages = false;
  await photoUrls([p.cover_path, ...(p.photo_paths || [])].filter(Boolean));
  if (preset?.url) p.source_url = preset.url;
  if (preset?.title && !p.title) p.title = preset.title;
  const moreOpen = (p.tags || []).length || p.notes || p.terms === 'UK';
  app.innerHTML = `<header class="top"><a class="icon" href="${id === 'new' ? '#' : '#p/' + id}" aria-label="Back">←</a>
    <h1>${id === 'new' ? 'New pattern' : 'Edit pattern'}</h1><span class="icon"></span></header>
  <div class="wrap form">
    <input type="hidden" id="f_url" value="${esc(p.source_url)}">
    <input type="file" id="photoin" accept="image/*" multiple style="display:none">
    <input type="file" id="pdfin" accept="application/pdf,.pdf" style="display:none">
    <input type="file" id="coverin" accept="image/*" style="display:none">
    <div id="source"></div>
    <div id="srcstatus" class="small muted"></div>
    <label>Name<input id="f_title" value="${esc(p.title)}" placeholder="e.g. Cozy Bobble Beanie"></label>
    <div class="flabel">Picture <span class="small muted">(shows on the home page)</span></div>
    <div id="coverbox"></div>
    <div class="flabel">Categories</div>
    <div class="chips" id="f_cats"></div>
    <div class="two">
      <label>Hook size<input id="f_hook" value="${esc(p.hook_size)}" placeholder="5 mm / H-8"></label>
      <label>Yarn weight<input id="f_weight" value="${esc(p.yarn_weight)}" placeholder="Worsted (4)"></label>
    </div>
    <label>Yarn<input id="f_yarn" value="${esc(p.yarn)}" placeholder="Brand, color, amount"></label>
    <label>Instructions <span class="small muted">One step per line. A line ending in ":" becomes a heading.</span>
      <textarea id="f_steps" rows="10">${esc(steps.map(s => s.body).join('\n'))}</textarea></label>
    <details id="more" ${moreOpen ? 'open' : ''}>
      <summary>More details <span class="small muted">Tags, US/UK terms, Notes</span></summary>
      <label>Tags <span class="small muted">(extra search words, commas between)</span><input id="f_tags" value="${esc((p.tags || []).join(', '))}"></label>
      <div class="flabel">Pattern is written in</div>
      <input type="hidden" id="f_terms" value="${p.terms === 'UK' ? 'UK' : 'US'}">
      <div class="seg" id="termsbtns"></div>
      <label>Notes<textarea id="f_notes" rows="3">${esc(p.notes)}</textarea></label>
    </details>
    <button class="btn primary" id="save">Save</button>
    ${id !== 'new' ? '<button class="btn danger" id="del">Delete pattern</button>' : ''}
  </div>`;
  renderSource();
  renderCover();
  renderCats();
  renderTerms();

  $('#photoin').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) photoPicked(f); };
  $('#pdfin').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) pdfPicked(f); };
  $('#coverin').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { coverFile = f; removeCover = false; renderCover(); } };
  $('#coverbox').onclick = e => {
    const b = e.target.closest('[data-cv]');
    if (!b) return;
    if (b.dataset.cv === 'pick') $('#coverin').click();
    if (b.dataset.cv === 'remove') { coverFile = null; removeCover = true; coverUrl = ''; renderCover(); }
  };
  $('#f_cats').onclick = onCatTap;
  $('#termsbtns').onclick = e => { const b = e.target.closest('[data-terms]'); if (b) setTerms(b.dataset.terms); };
  $('#save').onclick = () => savePattern(id, p, steps);
  if ($('#del')) $('#del').onclick = () => deletePattern(id, p);
  if (preset?.text) {
    // the pattern was shared as text: sort it into the form (a link in it stays as the source, unread)
    const n = fillFromText(preset.text.replace(/https?:\/\/\S+/g, ''));
    doneStatus(n, 'shared text');
  } else if (preset?.url) fillFromLink();
  else if (preset?.pdf) pdfPicked(preset.pdf);
}

/* ---------- Where the pattern comes from: Link · Photo · PDF ---------- */
function renderSource() {
  const url = $('#f_url').value.trim();
  const hasPdf = pendingPdf || (editP.pdf_path && !removePdf);
  const line = (kind, text, act, label) => `<div class="srcline"><span class="srcicon">${icon(kind, 20)}</span>
    <div class="srctext">${text}</div><button type="button" class="sbtn" data-src="${act}">${label}</button></div>`;
  let html = '';
  if (linkMode) {
    html += `<div class="srcline"><span class="srcicon">${icon('link', 20)}</span>
      <input id="linkin" type="url" placeholder="Paste the pattern link" inputmode="url">
      <button type="button" class="sbtn" data-src="link-cancel">Cancel</button></div>`;
  } else if (url) {
    html += line('link', `From <b>${esc(hostOf(url))}</b>`, 'link-change', 'Change');
  }
  if (hasPdf) html += line('pdf', esc(pendingPdf ? pendingPdf.name : 'PDF attached'), 'pdf-remove', 'Remove');
  const savedPages = removePages ? 0 : (editP.photo_paths || []).length;
  const pageCount = savedPages + pagePhotos.length;
  if (pageCount) html += line('photo', `${pageCount} pattern photo${pageCount > 1 ? 's' : ''} <span class="small muted">· saved with the pattern</span>`, 'pages-remove', 'Remove');

  if (!html) {
    html = `<div class="flabel">Add pattern from</div>
      <div class="srctiles">
        <button type="button" class="srctile" data-src="link">${icon('link', 30)}Link</button>
        <button type="button" class="srctile" data-src="photo">${icon('photo', 30)}Photo</button>
        <button type="button" class="srctile" data-src="pdf">${icon('pdf', 30)}PDF</button>
      </div>
      <p class="small muted center">Pick one and the details fill in for you, or just type them yourself.</p>`;
  } else {
    const more = [];
    if (!url && !linkMode) more.push('<button type="button" class="link" data-src="link">Link</button>');
    more.push(`<button type="button" class="link" data-src="photo">${pageCount ? 'Another photo' : 'Photo'}</button>`);
    if (!hasPdf) more.push('<button type="button" class="link" data-src="pdf">PDF</button>');
    html += `<div class="srcadd small muted">＋ Add from: ${more.join(' · ')}</div>`;
  }
  $('#source').innerHTML = html;
  $('#source').onclick = onSourceTap;
  const li = $('#linkin');
  if (li) {
    li.focus();
    li.oninput = () => {
      const m = li.value.match(/https?:\/\/\S+/);
      if (!m) return;
      $('#f_url').value = m[0];
      linkMode = false;
      renderSource();
      fillFromLink();
    };
  }
}

function onSourceTap(e) {
  const b = e.target.closest('[data-src]');
  if (!b) return;
  const a = b.dataset.src;
  if (a === 'link' || a === 'link-change') { linkMode = true; renderSource(); }
  else if (a === 'link-cancel') { linkMode = false; renderSource(); }
  else if (a === 'photo') $('#photoin').click();
  else if (a === 'pdf') $('#pdfin').click();
  else if (a === 'pages-remove') {
    if (!confirm('Remove the pattern photos from this pattern? (The steps they filled in stay.)')) return;
    pagePhotos = []; removePages = true; srcPhoto = null; renderSource(); renderCover();
  }
  else if (a === 'pdf-remove') { pendingPdf = null; removePdf = true; setSrcStatus(''); renderSource(); }
}

function setSrcStatus(text, kind) {
  const el = $('#srcstatus');
  if (!el) return;
  el.textContent = text;
  el.className = 'small ' + (kind === 'ok' ? 'ok' : kind === 'bad' ? 'bad' : 'muted');
}
function doneStatus(n, what) {
  setSrcStatus(n ? `✓ Filled in ${n} field${n > 1 ? 's' : ''} from the ${what}. Look them over, then Save.`
    : `Couldn't find much to fill in from the ${what}. Type the details yourself.`, n ? 'ok' : 'bad');
}

async function photoPicked(files) {
  srcPhoto = files.length > 1 ? `${files.length} pictures` : files[0].name;
  pagePhotos.push(...files);
  renderSource();
  renderCover();
  const n = await scanPages(files);
  if (n != null) doneStatus(n, files.length > 1 ? 'pictures' : 'photo');
}

async function pdfPicked(f) {
  pendingPdf = f;
  removePdf = false;
  renderSource();
  setSrcStatus('Reading the PDF…');
  try {
    const text = await pdfToText(f);
    let n;
    if (text.replace(/\s/g, '').length > 80) n = fillFromText(text);
    else n = await scanPages([f]); // a scanned PDF has no text, so read the picture instead
    if (!$('#f_title').value.trim()) { $('#f_title').value = f.name.replace(/\.pdf$/i, ''); n = (n || 0) + 1; }
    if (n != null) doneStatus(n, 'PDF');
  } catch (e) {
    setSrcStatus("PDF attached, but couldn't read it: " + (e.message || e), 'bad');
  }
}

/* Reads the real text out of a downloaded PDF (faster and more accurate than reading a picture) */
async function pdfToText(file) {
  await loadPdfLib();
  const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = '';
  for (let n = 1; n <= Math.min(doc.numPages, 12); n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    let lastY = null, line = '';
    for (const it of tc.items) {
      const y = Math.round(it.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 2) { out += line.trim() + '\n'; line = ''; }
      if (line && !/\s$/.test(line) && !/^\s/.test(it.str)) line += ' ';
      line += it.str;
      lastY = y;
      if (it.hasEOL) { out += line.trim() + '\n'; line = ''; lastY = null; }
    }
    out += line.trim() + '\n';
  }
  return out;
}

/* ---------- Categories and US/UK ---------- */
function renderCats() {
  const list = catsOpen ? allCategories([...editCats])
    : [...new Set([...CATEGORIES.slice(0, 5), ...editCats])];
  $('#f_cats').innerHTML = list.map(c =>
    `<button type="button" class="chipbtn ${editCats.has(c) ? 'on' : ''}" data-c="${esc(c)}">${editCats.has(c) ? '✓ ' : ''}${esc(c)}</button>`).join('') +
    (catsOpen ? '<button type="button" class="chipbtn add" data-c-act="new">+ New</button>'
      : '<button type="button" class="chipbtn add" data-c-act="more">+ More</button>');
}
function onCatTap(e) {
  const b = e.target.closest('.chipbtn');
  if (!b) return;
  if (b.dataset.cAct === 'more') catsOpen = true;
  else if (b.dataset.cAct === 'new') {
    const name = (prompt('New category name:') || '').trim();
    if (name) editCats.add(name);
  } else {
    const c = b.dataset.c;
    editCats.has(c) ? editCats.delete(c) : editCats.add(c);
  }
  renderCats();
}
function renderTerms() {
  const v = $('#f_terms').value;
  $('#termsbtns').innerHTML = ['US', 'UK'].map(t =>
    `<button type="button" class="${v === t ? 'on' : ''}" data-terms="${t}">${t} terms</button>`).join('');
}
function setTerms(v) {
  $('#f_terms').value = v;
  renderTerms();
  if (v === 'UK') $('#more').open = true;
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
/* Fills a field only if it's empty; returns 1 if it filled it */
function fillIfEmpty(sel, v) {
  if (!v || $(sel).value.trim()) return 0;
  $(sel).value = v;
  return 1;
}
function guessCategories() {
  if (editCats.size) return 0;
  const name = $('#f_title').value;
  Object.entries(CAT_MATCH).forEach(([c, re]) => { if (re.test(name)) editCats.add(c); });
  renderCats();
  return editCats.size ? 1 : 0;
}
function fillSteps(lines) {
  if (!lines.length) return 0;
  const box = $('#f_steps');
  if (box.value.trim() && !confirm('Replace the instructions already in the box?')) return 0;
  box.value = lines.join('\n');
  return 1;
}

/* Reads the pattern web page through the import-pattern helper and fills in the form */
async function fillFromLink() {
  const url = $('#f_url').value.trim();
  if (!safeUrl(url)) return setSrcStatus('That link needs to start with https://', 'bad');
  setSrcStatus('Reading the pattern page…');
  try {
    const { data, error } = await sb.functions.invoke('import-pattern', { body: { url } });
    if (error) throw error;
    if (data.error) return setSrcStatus(data.error, 'bad');
    if (data.pdf) {
      // the link was a PDF: read it like an uploaded PDF, and keep it on the pattern
      const bytes = Uint8Array.from(atob(data.pdf), c => c.charCodeAt(0));
      return pdfPicked(new File([bytes], data.pdf_name || 'pattern.pdf', { type: 'application/pdf' }));
    }
    let n = fillIfEmpty('#f_title', data.title) + fillIfEmpty('#f_hook', data.hook_size) +
      fillIfEmpty('#f_weight', data.yarn_weight) + fillIfEmpty('#f_yarn', data.yarn) + fillIfEmpty('#f_notes', data.notes);
    if (data.terms === 'UK') { setTerms('UK'); n++; }
    n += guessCategories() + fillSteps(data.steps || []);
    if (data.image && !coverFile && !editP.cover_path && !coverUrl) { coverUrl = data.image; removeCover = false; renderCover(); n++; }
    doneStatus(n, 'link');
  } catch (e) {
    setSrcStatus('Could not load that link: ' + (e.message || e), 'bad');
  }
}

/* ---------- Save / delete ---------- */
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

  // Pattern photos and the picture
  const media = {}, gone = [];
  let pages = removePages ? [] : [...(old.photo_paths || [])];
  if (removePages) gone.push(...(old.photo_paths || []));
  if (pagePhotos.length) {
    try { pages.push(...await uploadPages(pagePhotos, pid, btn)); } catch (e) { return fail('Pattern photo not uploaded: ' + (e.message || e)); }
  }
  if (removePages || pagePhotos.length) media.photo_paths = pages;
  let cover = old.cover_path || null;
  if (coverFile) {
    btn.textContent = 'Uploading picture…';
    const path = `${S.user.id}/${pid}/cover-${Date.now()}.jpg`;
    const up = await sb.storage.from('crochet').upload(path, await shrinkImage(coverFile, 900), { contentType: 'image/jpeg' });
    if (up.error) return fail('Picture not uploaded: ' + up.error.message);
    cover = path;
  } else if (removeCover || (cover && gone.includes(cover))) cover = null;
  if (cover !== (old.cover_path || null)) {
    media.cover_path = cover;
    if (old.cover_path && !(old.photo_paths || []).includes(old.cover_path)) gone.push(old.cover_path);
  }
  if (removeCover || coverFile || coverUrl !== (old.cover_url || '')) media.cover_url = coverFile || removeCover ? null : coverUrl || null;
  // a pattern from a photo uses that photo as its picture, unless it already has one
  if (!cover && !coverFile && !(media.cover_url ?? old.cover_url) && pages.length && !removeCover) media.cover_path = pages[0];
  if (Object.keys(media).length) {
    const r3 = await sb.from('crochet_patterns').update(media).eq('id', pid);
    if (r3.error) return fail(r3.error.message);
  }
  const keepFiles = new Set([media.cover_path, ...pages].filter(Boolean));
  const toRemove = gone.filter(f => !keepFiles.has(f));
  if (toRemove.length) sb.storage.from('crochet').remove(toRemove);
  pagePhotos = []; removePages = false; coverFile = null; removeCover = false;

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
        done: m ? m.done : false, row_count: m ? m.row_count : 0, repeat_count: m ? m.repeat_count : 0,
        note: m ? m.note || null : null };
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

async function deletePattern(id, p) {
  if (!confirm('Delete this pattern and all its progress? This cannot be undone. (Finished-project photos stay in your Album.)')) return;
  const { error } = await sb.from('crochet_patterns').delete().eq('id', id);
  if (error) return toast(error.message);
  const files = [p.pdf_path, p.cover_path, ...(p.photo_paths || [])].filter(Boolean);
  if (files.length) sb.storage.from('crochet').remove(files);
  location.hash = '';
}

/* ---------- The pattern's picture ---------- */
function renderCover() {
  const box = $('#coverbox');
  if (!box) return;
  const pages = removePages ? [] : editP.photo_paths || [];
  let src = '', label = '';
  if (coverFile) { src = URL.createObjectURL(coverFile); label = 'New picture'; }
  else if (!removeCover && editP.cover_path && !(removePages && pages.includes(editP.cover_path))) { src = photoUrlCache[editP.cover_path] || ''; label = 'Picture added'; }
  else if (!removeCover && coverUrl) { src = safeUrl(coverUrl); label = 'Picture from the link'; }
  else if (!removeCover && (pages.length || pagePhotos.length)) {
    src = pages.length ? photoUrlCache[pages[0]] || '' : URL.createObjectURL(pagePhotos[0]);
    label = 'Your pattern photo';
  }
  box.innerHTML = src
    ? `<div class="coverrow"><img class="cthumb" src="${esc(src)}" alt="" referrerpolicy="no-referrer">
        <span class="small muted">${label}</span>
        <button type="button" class="sbtn" data-cv="pick">Change</button>
        <button type="button" class="sbtn danger" data-cv="remove">Remove</button></div>`
    : '<button type="button" class="btn" data-cv="pick">📷 Add a picture of the project</button>';
}
