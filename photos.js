// ===== My Crochet: photos.js (finished-project photos, the Album tab, pop-up sheets) =====
const photoUrlCache = {};

/* Private photos need short-lived links to show; this fetches them in one go and remembers them */
async function photoUrls(paths) {
  const need = [...new Set(paths.filter(p => p && !photoUrlCache[p]))];
  if (need.length) {
    const { data } = await sb.storage.from('crochet').createSignedUrls(need, 60 * 60 * 6);
    (data || []).forEach(d => { if (d.signedUrl) photoUrlCache[d.path] = d.signedUrl; });
  }
  return paths.map(p => photoUrlCache[p] || '');
}

/* Shrinks big phone photos before uploading, so they load fast and save space */
async function shrinkImage(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.85));
  } catch (e) {
    return file;
  }
}

async function uploadPhoto(file, patternId) {
  const blob = await shrinkImage(file);
  const path = `${S.user.id}/photos/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
  const up = await sb.storage.from('crochet').upload(path, blob, { contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  const { data, error } = await sb.from('crochet_photos').insert({ pattern_id: patternId || null, path }).select().single();
  if (error) { sb.storage.from('crochet').remove([path]); throw error; }
  return data;
}

/* Opens the phone's camera / gallery. patternId null = ask which project afterwards */
function pickPhotos(patternId, after) {
  let inp = document.getElementById('phin');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.id = 'phin';
    inp.style.display = 'none';
    document.body.appendChild(inp);
  }
  inp.onchange = async () => {
    const files = [...inp.files];
    inp.value = '';
    if (!files.length) return;
    let pid = patternId;
    if (pid === null) {
      pid = await choosePattern();
      if (pid === undefined) return;
    }
    const added = [];
    try {
      for (let i = 0; i < files.length; i++) {
        toast(`Uploading photo ${i + 1} of ${files.length}…`);
        added.push(await uploadPhoto(files[i], pid));
      }
      toast(files.length > 1 ? `${files.length} photos added 📸` : 'Photo added 📸');
    } catch (e) {
      alert("Couldn't upload the photo: " + (e.message || e));
    }
    if (after) after(added);
  };
  inp.click();
}

/* ---------- Pop-up sheets ---------- */
function openSheet(html, onTap, onDismiss) {
  const m = document.createElement('div');
  m.className = 'sheetbg';
  m.innerHTML = `<div class="sheet">${html}</div>`;
  const close = () => m.remove();
  m.onclick = e => {
    if (e.target === m) { close(); if (onDismiss) onDismiss(); return; }
    const b = e.target.closest('[data-sheet]');
    if (b) onTap(b.dataset.sheet, b, close);
  };
  document.body.appendChild(m);
  return close;
}

function choosePattern() {
  return new Promise(res => {
    const pats = [...S.patterns].sort((a, b) => (isArchived(b) ? 1 : 0) - (isArchived(a) ? 1 : 0));
    openSheet(`<b>Which project is this?</b>
      <div class="sheetlist">
        ${pats.map(p => `<button class="sheetitem" data-sheet="${p.id}">${esc(p.title)}${isArchived(p) ? ' <span class="small muted">· finished</span>' : ''}</button>`).join('')}
        <button class="sheetitem" data-sheet="none">No pattern, just a photo</button>
      </div>
      <button class="btn" data-sheet="cancel">Cancel</button>`, (v, b, close) => {
      close();
      res(v === 'cancel' ? undefined : v === 'none' ? null : v);
    }, () => res(undefined));
  });
}

/* ---------- Full-screen photo ---------- */
function showPhoto(ph, onChange) {
  const pat = S.patterns.find(p => p.id === ph.pattern_id) || (V && V.p.id === ph.pattern_id ? V.p : null);
  const date = new Date(ph.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const m = document.createElement('div');
  m.className = 'photoview';
  m.innerHTML = `<div class="pvtop"><button class="icon pvx" aria-label="Close">✕</button>
      <div class="pvcap">${pat ? `<a href="#p/${pat.id}">${esc(pat.title)}</a>` : 'No pattern'}<div class="small">${date}</div></div>
      <button class="sbtn danger" id="pvdel">🗑 Delete</button></div>
    <img src="${esc(photoUrlCache[ph.path] || '')}" alt="${pat ? esc(pat.title) : 'Project photo'}">`;
  const close = () => m.remove();
  m.querySelector('.pvx').onclick = close;
  m.querySelector('a') && (m.querySelector('a').onclick = close);
  m.querySelector('#pvdel').onclick = async () => {
    if (!confirm('Delete this photo? This cannot be undone.')) return;
    const { error } = await sb.from('crochet_photos').delete().eq('id', ph.id);
    if (error) return alert("Couldn't delete: " + error.message);
    sb.storage.from('crochet').remove([ph.path]);
    close();
    toast('Photo deleted');
    if (onChange) onChange();
  };
  document.body.appendChild(m);
}

/* ---------- Album tab ---------- */
async function renderAlbum() {
  const list = $('#list');
  list.innerHTML = `<button class="btn primary" id="addphoto">📷 Take or add a photo</button>
    <div id="albumgrid"><p class="muted center pad">Loading photos…</p></div>`;
  $('#addphoto').onclick = () => pickPhotos(null, () => renderAlbum());
  const { data, error } = await sb.from('crochet_photos').select('*').order('created_at', { ascending: false });
  if (!$('#albumgrid')) return;
  if (error) { $('#albumgrid').innerHTML = `<p class="center pad">Couldn't load photos: ${esc(error.message)}</p>`; return; }
  const q = S.q.trim().toLowerCase();
  const title = ph => (S.patterns.find(p => p.id === ph.pattern_id) || {}).title || '';
  const cats = ph => (S.patterns.find(p => p.id === ph.pattern_id) || {}).categories || [];
  const shown = data.filter(ph => (!q || title(ph).toLowerCase().includes(q)) && (!S.cat || cats(ph).includes(S.cat)));
  if (!shown.length) {
    $('#albumgrid').innerHTML = `<p class="muted center pad">${data.length ? 'No matches.' : 'No photos yet. Add one here, or tap ✅ Finished on a pattern.'}</p>`;
    return;
  }
  const urls = await photoUrls(shown.map(ph => ph.path));
  if (!$('#albumgrid')) return;
  $('#albumgrid').innerHTML = `<div class="photogrid">${shown.map((ph, i) =>
    `<button class="ph" data-i="${i}"><img src="${esc(urls[i])}" alt="${esc(title(ph) || 'Project photo')}" loading="lazy">
      <span class="phcap">${esc(title(ph) || 'No pattern')}</span></button>`).join('')}</div>`;
  $('#albumgrid').onclick = e => {
    const b = e.target.closest('.ph');
    if (b) showPhoto(shown[+b.dataset.i], () => renderAlbum());
  };
}

/* ---------- Photos on a pattern's page ---------- */
function patternPhotosHtml(photos) {
  return `<div class="card"><div class="row"><b>📸 Finished project</b>
      <button class="sbtn" id="ppadd">📷 Add photo</button></div>
    ${photos.length ? `<div class="photogrid small-grid">${photos.map((ph, i) =>
      `<button class="ph" data-pi="${i}"><img src="${esc(photoUrlCache[ph.path] || '')}" alt="Finished project photo" loading="lazy"></button>`).join('')}</div>`
      : '<p class="small muted">No photos yet. Add one when your project is done.</p>'}</div>`;
}
