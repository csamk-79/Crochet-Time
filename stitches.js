// ===== My Crochet: stitches.js (your stitch library: list, search, stitch pages, add / edit) =====
const ST = { list: [], q: '' };
let stPhoto = null, stVideo = null, stRmPhoto = false, stRmVideo = false;

/* ---------- The list ---------- */
async function showStitches() {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const { data, error } = await sb.from('crochet_stitches').select('*').order('name');
  if (error) { app.innerHTML = `<p class="center pad">Couldn't load stitches: ${esc(error.message)}</p>`; return; }
  ST.list = data;
  app.innerHTML = `<header class="top"><a class="icon" href="#" aria-label="Back">←</a><h1>🧵 Stitches</h1><span class="icon"></span></header>
  <div class="wrap">
    <input class="search" id="sq" type="search" placeholder="Search stitches…" value="${esc(ST.q)}">
    <div id="stlist"></div>
  </div>
  <a class="fab" href="#stitchedit/new" aria-label="Add a stitch">+</a>`;
  $('#sq').oninput = e => { ST.q = e.target.value; renderStitchList(); };
  renderStitchList();
}

function renderStitchList() {
  const q = ST.q.trim().toLowerCase();
  const list = ST.list
    .filter(s => !q || [s.name, s.abbr, s.steps, s.notes].join(' ').toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  if (!list.length) {
    $('#stlist').innerHTML = `<p class="muted center pad">${ST.list.length ? 'No stitch matches that.'
      : 'No stitches yet. Tap + to add one you want to remember.'}</p>`;
    return;
  }
  let html = '', letter = '';
  list.forEach(s => {
    const L = (s.name.trim()[0] || '#').toUpperCase();
    if (L !== letter) { letter = L; html += `<div class="stletter">${esc(L)}</div>`; }
    html += `<a class="card strow" href="#stitch/${s.id}"><b>${esc(s.name)}</b>
      ${s.abbr ? `<span class="chip">${esc(s.abbr)}</span>` : ''}
      <span class="small muted">${s.photo_path ? '📷' : ''}${s.video_path || s.video_url ? ' 🎬' : ''}</span></a>`;
  });
  $('#stlist').innerHTML = html;
}

/* ---------- One stitch's page ---------- */
function youtubeId(u) {
  const m = (u || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : '';
}
function stitchSteps(text) {
  return (text || '').split(/\r?\n/).map(x => x.trim().replace(/^\d+\s*[.)]\s*/, '')).filter(Boolean);
}

async function showStitch(id) {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const { data: s, error } = await sb.from('crochet_stitches').select('*').eq('id', id).single();
  if (error) { app.innerHTML = `<p class="center pad">Couldn't load: ${esc(error.message)}</p>`; return; }
  const [photo, video] = await photoUrls([s.photo_path, s.video_path]);
  const steps = stitchSteps(s.steps);
  const yt = youtubeId(s.video_url);
  const link = !yt && safeUrl(s.video_url);
  app.innerHTML = `<header class="top"><a class="icon" href="#stitches" aria-label="Back">←</a>
    <h1 class="ellip">${esc(s.name)}</h1><a class="icon" href="#stitchedit/${s.id}" aria-label="Edit">✏️</a></header>
  <div class="wrap">
    ${s.abbr ? `<p><span class="chip big">${esc(s.abbr)}</span></p>` : ''}
    ${photo ? `<img class="stphoto" src="${esc(photo)}" alt="${esc(s.name)}">` : ''}
    ${video ? `<video class="stvideo" src="${esc(video)}" controls playsinline preload="metadata"></video>` : ''}
    ${yt ? `<div class="stvideo yt"><iframe src="https://www.youtube.com/embed/${yt}" title="${esc(s.name)} video" allowfullscreen loading="lazy"></iframe></div>` : ''}
    ${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">🎬 Watch the video ↗</a>` : ''}
    <div class="card"><b>How to do it</b>
      ${steps.length ? `<ol class="ststeps">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`
        : '<p class="small muted">No instructions yet. Tap ✏️ to add them.</p>'}</div>
    ${s.notes ? `<div class="card"><b>Notes</b><p class="pre">${esc(s.notes)}</p></div>` : ''}
    ${!photo && !video && !s.video_url ? '<p class="small muted center">Tap ✏️ to add a picture or video.</p>' : ''}
  </div>`;
}

/* ---------- Add / edit a stitch ---------- */
async function showStitchEdit(id) {
  let s = { name: '', abbr: '', steps: '', notes: '', video_url: '' };
  if (id !== 'new') {
    app.innerHTML = `<p class="muted center pad">Loading…</p>`;
    const r = await sb.from('crochet_stitches').select('*').eq('id', id).single();
    if (r.error) return toast(r.error.message);
    s = r.data;
  }
  stPhoto = null; stVideo = null; stRmPhoto = false; stRmVideo = false;
  app.innerHTML = `<header class="top"><a class="icon" href="${id === 'new' ? '#stitches' : '#stitch/' + id}" aria-label="Back">←</a>
    <h1>${id === 'new' ? 'New stitch' : 'Edit stitch'}</h1><span class="icon"></span></header>
  <div class="wrap form">
    <input type="file" id="s_pin" accept="image/*" style="display:none">
    <input type="file" id="s_vin" accept="video/*" style="display:none">
    <label>Stitch name<input id="s_name" value="${esc(s.name)}" placeholder="e.g. Puff stitch"></label>
    <label>Abbreviation <span class="small muted">(optional)</span><input id="s_abbr" value="${esc(s.abbr)}" placeholder="e.g. puff"></label>
    <label>Instructions <span class="small muted">One step per line. They'll be numbered for you.</span>
      <textarea id="s_steps" rows="8" placeholder="Yarn over and insert hook in stitch&#10;Yarn over and pull up a loop&#10;…">${esc(s.steps)}</textarea></label>
    <div class="flabel">Picture</div>
    <div id="s_photo"></div>
    <div class="flabel">Video</div>
    <div id="s_video"></div>
    <label>Or a video link <span class="small muted">(YouTube or any website)</span>
      <input id="s_vurl" type="url" value="${esc(s.video_url)}" placeholder="https://"></label>
    <label>Notes<textarea id="s_notes" rows="3">${esc(s.notes)}</textarea></label>
    <button class="btn primary" id="s_save">Save</button>
    ${id !== 'new' ? '<button class="btn danger" id="s_del">Delete stitch</button>' : ''}
  </div>`;
  renderStMedia(s);
  $('.form').onclick = e => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    const a = b.dataset.m;
    if (a === 'p') $('#s_pin').click();
    if (a === 'v') $('#s_vin').click();
    if (a === 'prm') { stPhoto = null; stRmPhoto = true; renderStMedia(s); }
    if (a === 'vrm') { stVideo = null; stRmVideo = true; renderStMedia(s); }
  };
  $('#s_pin').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { stPhoto = f; stRmPhoto = false; renderStMedia(s); } };
  $('#s_vin').onchange = e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) return alert('That video is over 50 MB, which is too big to upload. Try a shorter clip, or paste a YouTube link instead.');
    stVideo = f; stRmVideo = false; renderStMedia(s);
  };
  $('#s_save').onclick = () => saveStitch(id, s);
  if ($('#s_del')) $('#s_del').onclick = () => deleteStitch(s);
}

function renderStMedia(s) {
  const row = (icon, text, a) => `<div class="pdfrow">${icon} <span class="ellip">${esc(text)}</span>
    <button type="button" class="sbtn" data-m="${a}">Replace</button>
    <button type="button" class="sbtn danger" data-m="${a}rm">Remove</button></div>`;
  $('#s_photo').innerHTML = stPhoto ? row('📷', stPhoto.name, 'p')
    : s.photo_path && !stRmPhoto ? row('📷', 'Picture added', 'p')
    : '<button type="button" class="btn" data-m="p">📷 Add a picture</button>';
  $('#s_video').innerHTML = stVideo ? row('🎬', stVideo.name, 'v')
    : s.video_path && !stRmVideo ? row('🎬', 'Video added', 'v')
    : '<button type="button" class="btn" data-m="v">🎬 Add a video from your phone</button>';
}

async function saveStitch(id, old) {
  const btn = $('#s_save');
  const name = $('#s_name').value.trim();
  if (!name) return toast('Give the stitch a name first.');
  btn.disabled = true;
  const fail = msg => { alert(msg); btn.disabled = false; btn.textContent = 'Save'; };
  const rec = {
    name, abbr: $('#s_abbr').value.trim(), steps: $('#s_steps').value.trim(),
    notes: $('#s_notes').value.trim(), video_url: $('#s_vurl').value.trim(), updated_at: new Date().toISOString()
  };
  let sid = id;
  if (id === 'new') {
    const r = await sb.from('crochet_stitches').insert(rec).select().single();
    if (r.error) return fail("Couldn't save: " + r.error.message);
    sid = r.data.id;
  } else {
    const r = await sb.from('crochet_stitches').update(rec).eq('id', id);
    if (r.error) return fail("Couldn't save: " + r.error.message);
  }
  const media = {}, gone = [];
  if (stPhoto) {
    btn.textContent = 'Uploading picture…';
    const path = `${S.user.id}/stitches/${sid}-${Date.now()}.jpg`;
    const up = await sb.storage.from('crochet').upload(path, await shrinkImage(stPhoto), { contentType: 'image/jpeg' });
    if (up.error) return fail('Picture not uploaded: ' + up.error.message);
    media.photo_path = path;
  } else if (stRmPhoto) media.photo_path = null;
  if ((stPhoto || stRmPhoto) && old.photo_path) gone.push(old.photo_path);
  if (stVideo) {
    btn.textContent = 'Uploading video… (this can take a minute)';
    const ext = (stVideo.name.match(/\.(\w+)$/) || [, 'mp4'])[1].toLowerCase();
    const path = `${S.user.id}/stitches/${sid}-${Date.now()}.${ext}`;
    const up = await sb.storage.from('crochet').upload(path, stVideo, { contentType: stVideo.type || 'video/mp4' });
    if (up.error) return fail('Video not uploaded: ' + up.error.message);
    media.video_path = path;
  } else if (stRmVideo) media.video_path = null;
  if ((stVideo || stRmVideo) && old.video_path) gone.push(old.video_path);
  if (Object.keys(media).length) {
    const r = await sb.from('crochet_stitches').update(media).eq('id', sid);
    if (r.error) return fail("Couldn't save the picture or video: " + r.error.message);
  }
  if (gone.length) sb.storage.from('crochet').remove(gone);
  location.hash = '#stitch/' + sid;
}

async function deleteStitch(s) {
  if (!confirm(`Delete "${s.name}"? This cannot be undone.`)) return;
  const { error } = await sb.from('crochet_stitches').delete().eq('id', s.id);
  if (error) return alert("Couldn't delete: " + error.message);
  const files = [s.photo_path, s.video_path].filter(Boolean);
  if (files.length) sb.storage.from('crochet').remove(files);
  toast('Stitch deleted');
  location.hash = '#stitches';
}
