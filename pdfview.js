// ===== My Crochet: pdfview.js (PDF viewer with highlight bar + row counter, and Android sharing) =====
// (photo patterns use the same highlight bar and row counter; see photopats.js)
let P = null; // { p: pattern, doc: PDF, zoom, renderId }
let pdfLibReady = null;

function loadPdfLib() {
  if (!pdfLibReady) pdfLibReady = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = () => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      res();
    };
    s.onerror = () => { pdfLibReady = null; rej(new Error('Could not load the PDF viewer. Check your internet.')); };
    document.head.appendChild(s);
  });
  return pdfLibReady;
}

async function showPdf(id) {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const r = await sb.from('crochet_patterns').select('id, title, pdf_path, pdf_pos, pdf_rows').eq('id', id).single();
  if (r.error || !r.data.pdf_path) { app.innerHTML = `<p class="center pad">No PDF on this pattern.</p>`; return; }
  P = { table: 'crochet_patterns', p: r.data, doc: null, zoom: parseFloat(localStorage.getItem('crochet-zoom')) || 1, renderId: 0 };
  app.innerHTML = `<header class="top"><a class="icon" href="#p/${id}" aria-label="Back">←</a>
    <h1 class="ellip">${esc(r.data.title)}</h1>
    <button class="icon" id="zout" aria-label="Zoom out">➖</button><button class="icon" id="zin" aria-label="Zoom in">➕</button><button class="icon" id="hltog" aria-label="Show or hide the highlight bar">🖍️</button></header>
  <div id="pdfwrap"><div id="pdfinner"><div id="pages"><p class="muted center pad">Opening PDF…</p></div>
    <div id="hl" aria-label="Highlight bar"></div></div></div>
  <div class="pdfbar">
    <button class="cb" id="hup" aria-label="Move highlight up">▲</button>
    <button class="cb" id="hdown" aria-label="Move highlight down">▼</button>
    <button class="cb" id="rminus" aria-label="Row minus">−</button>
    <span class="cnum" id="rnum">${r.data.pdf_rows || 0}</span>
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
  try {
    await loadPdfLib();
    const { data: blob, error } = await sb.storage.from('crochet').download(r.data.pdf_path);
    if (error) throw error;
    P.doc = await pdfjsLib.getDocument({ data: await blob.arrayBuffer() }).promise;
    await renderPages(true);
  } catch (e) {
    if ($('#pages')) $('#pages').innerHTML = `<p class="center pad">Couldn't open the PDF: ${esc(e.message || e)}</p>`;
  }
}

async function renderPages(first) {
  const box = $('#pages');
  if (!box || !P.doc) return;
  const myId = ++P.renderId;
  const keep = first ? P.p.pdf_pos : barFrac();
  box.innerHTML = '';
  const w = $('#pdfwrap').clientWidth * P.zoom;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  $('#pdfinner').style.width = w + 'px';
  const hl = $('#hl');
  hl.style.height = Math.round(30 * P.zoom) + 'px';
  // 1) lay out every page at its final size so the bar can go straight to your spot
  const jobs = [];
  for (let n = 1; n <= P.doc.numPages; n++) {
    const page = await P.doc.getPage(n);
    if (myId !== P.renderId || !$('#pages')) return; // zoom changed or page left
    const base = page.getViewport({ scale: 1 });
    const scale = w / base.width;
    const vp = page.getViewport({ scale: scale * dpr });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    c.style.width = w + 'px';
    c.style.height = (base.height * scale) + 'px';
    box.appendChild(c);
    jobs.push({ page, c, vp });
  }
  setBarTop(keep != null ? keep * box.offsetHeight : 40);
  hl.scrollIntoView({ block: 'center' });
  // 2) draw the pages
  for (const j of jobs) {
    if (myId !== P.renderId || !$('#pages')) return;
    await j.page.render({ canvasContext: j.c.getContext('2d'), viewport: j.vp }).promise;
  }
}

function setZoom(z) {
  P.zoom = Math.min(3, Math.max(1, z));
  localStorage.setItem('crochet-zoom', P.zoom);
  (P.imgs ? renderImgs : renderPages)(false);
}

/* ---------- Highlight bar ---------- */
function barFrac() {
  const hl = $('#hl'), pages = $('#pages');
  return hl && pages && pages.offsetHeight ? hl.offsetTop / pages.offsetHeight : null;
}
function setBarTop(t) {
  const hl = $('#hl'), pages = $('#pages');
  if (!hl || !pages) return;
  const max = Math.max(0, pages.offsetHeight - hl.offsetHeight);
  hl.style.top = Math.max(0, Math.min(max, t)) + 'px';
}
function nudgeBar(dir) {
  const hl = $('#hl');
  setBarTop(hl.offsetTop + dir * hl.offsetHeight * 0.9);
  hl.scrollIntoView({ block: 'center', behavior: 'smooth' });
  saveBar();
}
function wireBar() {
  const hl = $('#hl');
  let start = null;
  hl.addEventListener('pointerdown', e => { start = { y: e.clientY, top: hl.offsetTop }; hl.setPointerCapture(e.pointerId); });
  hl.addEventListener('pointermove', e => { if (start) setBarTop(start.top + e.clientY - start.y); });
  hl.addEventListener('pointerup', () => { start = null; saveBar(); });
  hl.addEventListener('pointercancel', () => { start = null; });
}
/* 🖍️ button: hide the highlight bar, and bring it back when you need it */
function hlOn() { return localStorage.getItem('crochet-hl') !== 'off'; }
function applyHl() {
  const on = hlOn();
  ['#hl', '#hup', '#hdown'].forEach(s => { if ($(s)) $(s).hidden = !on; });
  if ($('#hltog')) $('#hltog').classList.toggle('off', !on);
}
function wireHlToggle() {
  applyHl();
  $('#hltog').onclick = () => {
    localStorage.setItem('crochet-hl', hlOn() ? 'off' : 'on');
    applyHl();
    if (hlOn()) $('#hl').scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast(hlOn() ? 'Highlight bar on' : 'Highlight bar hidden. Tap 🖍️ to bring it back.');
  };
}
let barTimer, rowTimer;
function saveBar() {
  clearTimeout(barTimer);
  barTimer = setTimeout(() => {
    const f = barFrac();
    if (f == null) return;
    P.p.pdf_pos = f;
    sb.from(P.table).update({ pdf_pos: f }).eq('id', P.p.id)
      .then(({ error }) => { if (error) toast('Spot not saved: ' + error.message); });
  }, 600);
}
function setRows(n) {
  P.p.pdf_rows = n;
  $('#rnum').textContent = n;
  if (navigator.vibrate) navigator.vibrate(12);
  clearTimeout(rowTimer);
  rowTimer = setTimeout(() => {
    sb.from(P.table).update({ pdf_rows: n }).eq('id', P.p.id)
      .then(({ error }) => { if (error) toast('Count not saved: ' + error.message); });
  }, 500);
}

/* ---------- Shared from another app (Chrome, Keep, Downloads, etc.) ---------- */
async function showShared() {
  let info = {}, pdf = null;
  try {
    const cache = await caches.open('crochet-share');
    const ir = await cache.match('shared-info');
    if (ir) info = await ir.json();
    const pr = await cache.match('shared-pdf');
    if (pr) pdf = new File([await pr.blob()], info.pdfName || 'pattern.pdf', { type: 'application/pdf' });
    await cache.delete('shared-info');
    await cache.delete('shared-pdf');
  } catch (e) { /* nothing shared */ }
  const link = ((info.url || '') + ' ' + (info.text || '')).match(/https?:\/\/\S+/);
  // shared text (a note from Keep, a message, copied pattern): more than just a link means it IS the pattern
  const text = (info.text || '').replace(/https?:\/\/\S+/g, '').trim();
  const isText = !pdf && text.length > 40;
  history.replaceState(null, '', '#edit/new');
  if (!link && !pdf && !isText) toast('Nothing to add from that share.');
  showEdit('new', {
    url: link ? link[0] : '',
    pdf,
    text: isText ? info.text : '',
    title: pdf ? (info.pdfName || '').replace(/\.pdf$/i, '') : (info.title || '').trim()
  });
}
