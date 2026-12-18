// ===== My Crochet: view.js (working on a pattern: steps, counters, keep-awake) =====
let V = null; // { p: pattern, steps: [...], focus: step index or null }

async function showPattern(id) {
  app.innerHTML = `<p class="muted center pad">Loading…</p>`;
  const [r, s, ph] = await Promise.all([
    sb.from('crochet_patterns').select('*, crochet_photos(path, created_at)').eq('id', id).single(),
    sb.from('crochet_steps').select('*').eq('pattern_id', id).order('position'),
    sb.from('crochet_photos').select('*').eq('pattern_id', id).order('created_at')
  ]);
  if (r.error) { app.innerHTML = `<p class="center pad">Couldn't load: ${esc(r.error.message)}</p>`; return; }
  V = { p: r.data, steps: s.data || [], photos: ph.data || [], focus: null, scrolled: false };
  await photoUrls([...V.photos.map(x => x.path), thumbPath(r.data)].filter(Boolean));
  const saved = V.steps.findIndex(x => x.id === r.data.focus_step_id);
  if (saved >= 0) V.focus = saved;
  renderPattern();
  if (wakeWanted()) startWake();
  fetchLinkPicture(V.p);
}

/* Patterns added from a link before pictures existed: fetch the website's picture once and save it */
const pictureTried = new Set();
async function fetchLinkPicture(p) {
  if (p.cover_path || p.cover_url || !safeUrl(p.source_url) || pictureTried.has(p.id)) return;
  pictureTried.add(p.id);
  try {
    const { data } = await sb.functions.invoke('import-pattern', { body: { url: p.source_url } });
    if (!data || !safeUrl(data.image)) return;
    const { error } = await sb.from('crochet_patterns').update({ cover_url: data.image }).eq('id', p.id);
    if (error) return;
    p.cover_url = data.image;
    if (V && V.p.id === p.id && location.hash === '#p/' + p.id) renderPattern();
  } catch (e) { /* no picture, that's fine */ }
}

/* A step's text, with blanket-resize numbers swapped in when a new size is picked */
function bodyFor(s, i) { return V.plan ? adjustText(s.body, V.plan, i) : s.body; }
function stepText(i) { return stripMarks(bodyFor(V.steps[i], i)); }
const marksToHtml = h => h.replace(/\uE000/g, '<span class="rs">').replace(/\uE001/g, '</span>');

function firstOpen() { return V.steps.findIndex(s => !s.is_heading && !s.done); }
function curIndex() {
  const f = V.focus;
  return (f !== null && V.steps[f] && !V.steps[f].done) ? f : firstOpen();
}

/* Reads a step's text for row ranges, stitch counts and repeats */
function stepInfo(t) {
  const o = {};
  let m = t.match(/^\s*(?:rows?|rnds?|rounds?|r)\s*(\d+)\s*(?:-|–|to)\s*(\d+)/i);
  if (m && +m[2] > +m[1]) { o.rowStart = +m[1]; o.rows = +m[2] - +m[1] + 1; }
  m = t.match(/[(\[]\s*(\d+)\s*(?:sts?|stitches|sc|hdc|dc)?\s*[)\]]\s*\.?\s*$/i);
  if (m) o.sts = +m[1];
  if (/\*|\brepeat\b|\brep\b|\btimes\b/i.test(t)) {
    o.rep = true;
    m = t.match(/(\d+)\s*(?:more\s+)?times/i) || t.match(/\*[^*]*\*\s*(?:x|×)\s*(\d+)/i);
    if (m) o.repTarget = +m[1];
  }
  return o;
}

function metaLine(p) {
  const bits = [];
  const cats = (p.categories || []).map(c => `<span class="chip">${esc(c)}</span>`).join('');
  if (p.hook_size) bits.push('🪝 ' + esc(p.hook_size));
  if (p.yarn_weight) bits.push(esc(p.yarn_weight));
  if (p.yarn) bits.push('🧶 ' + esc(p.yarn));
  if (p.terms === 'UK') bits.push('UK terms');
  const dates = [];
  if (p.started_on) dates.push('Started ' + p.started_on);
  if (p.finished_on) dates.push('Finished ' + p.finished_on);
  return (p.archived ? '<div class="meta-line">📦 Archived</div>' : '') +
    (cats ? `<div class="tags">${cats}</div>` : '') +
    (bits.length ? `<div class="meta-line">${bits.join(' · ')}</div>` : '') +
    (dates.length ? `<div class="meta-line">${dates.join(' · ')}</div>` : '');
}

function renderPattern() {
  const p = V.p, pr = progress(V.steps), cur = curIndex();
  const url = safeUrl(p.source_url);
  const blanket = isBlanket(p);
  const multi = multiSizes(p, V.steps);
  V.plan = blanket || multi ? resizePlan(p, V.steps) : null;
  let n = 0;
  app.innerHTML = `<header class="top"><a class="icon" href="#" aria-label="Back">←</a>
    <h1 class="ellip">${esc(p.title)}</h1><a class="icon" href="#edit/${p.id}" aria-label="Edit">✏️</a></header>
  <div class="wrap">
    ${thumbUrl(p) ? `<button class="pcoverbtn" id="cover">${thumbHtml(p, 'pcover')}</button>` : ''}
    <div class="card">
      ${pr.t ? `<div class="bar"><i style="width:${pr.pct}%"></i></div><div class="small muted">${pr.d} of ${pr.t} steps done · ${pr.pct}%</div>` : ''}
      ${metaLine(p)}
      <label class="switch"><input type="checkbox" id="wake" ${wakeWanted() ? 'checked' : ''}> Keep screen awake</label>
      ${p.terms === 'UK' ? `<label class="switch"><input type="checkbox" id="tous" ${showUS(p) ? 'checked' : ''}> Show in US terms</label>` : ''}
      <button class="link" id="gloss">📖 Stitch glossary</button> <span class="small muted">· tap any abbreviation in a step</span><br>
      ${url ? `<a class="small" href="${esc(url)}" target="_blank" rel="noopener">Open original pattern ↗</a>` : ''}
    </div>
    ${blanket ? blanketCardHtml(p, V.steps) : multi ? `<div class="card" id="sizecard">${pickHtml(p, multi)}</div>` : ''}
    ${p.pdf_path ? `<a class="btn primary" href="#pdf/${p.id}">📄 Open pattern PDF</a>` : ''}
    ${(p.photo_paths || []).length ? `<a class="btn primary" href="#pphotos/${p.id}">📷 Open pattern photo${p.photo_paths.length > 1 ? 's' : ''}</a>` : ''}
    ${V.steps.length ? '' : p.pdf_path || (p.photo_paths || []).length
      ? `<p class="muted center small">To use the step checklist too, tap ✏️ and add the steps.</p>`
      : '<p class="muted center pad">No steps yet. Tap ✏️ to add the instructions.</p>'}
    <ol class="steps">${V.steps.map((s, i) => s.is_heading
      ? `<li class="heading">${esc(s.body)}</li>`
      : stepHtml(s, i, ++n, i === cur)).join('')}</ol>
    ${!p.archived && p.status !== 'finished' ? '<button class="btn primary" id="finish">✅ Finished</button>' : ''}
    ${patternPhotosHtml(V.photos)}
    ${pr.d ? '<button class="btn" id="restart">Start over (clear all checkmarks)</button>' : ''}
    ${p.notes ? `<div class="card"><b>Notes</b><p class="pre">${esc(p.notes)}</p></div>` : ''}
  </div>`;

  $('#wake').onchange = e => {
    localStorage.setItem('crochet-wake', e.target.checked ? 'on' : 'off');
    e.target.checked ? startWake() : stopWake();
  };
  $('.steps').onclick = onStepTap;
  if ($('#cover')) $('#cover').onclick = () => showImage(thumbUrl(p), p.title);
  $('#gloss').onclick = () => showGlossary(p);
  if ($('#sizecard')) $('#sizecard').onclick = onSizeTap;
  if ($('#tous')) $('#tous').onchange = e => {
    localStorage.setItem('crochet-us-' + p.id, e.target.checked ? 'on' : 'off');
    renderPattern();
  };
  $('#ppadd').onclick = () => pickPhotos(p.id, added => { V.photos.push(...added); photoUrls(added.map(x => x.path)).then(renderPattern); });
  document.querySelectorAll('[data-pi]').forEach(b => b.onclick = () =>
    showPhoto(V.photos[+b.dataset.pi], () => { V.photos.splice(+b.dataset.pi, 1); renderPattern(); }));
  if ($('#finish')) $('#finish').onclick = finishPattern;
  if ($('#restart')) $('#restart').onclick = restart;
  const c = document.querySelector('.step.current');
  if (c && !V.scrolled) { c.scrollIntoView({ block: 'center' }); V.scrolled = true; }
}

function stepHtml(s, i, num, isCur) {
  return `<li class="step ${s.done ? 'done' : ''} ${isCur ? 'current' : ''}" data-i="${i}">
    <button class="check" data-act="done" aria-label="Mark step ${num} done">${s.done ? '✓' : num}</button>
    <div class="sbody"><div class="stext" data-act="focus">${marksToHtml(fmtStep(bodyFor(s, i), V.p))}</div>
    ${s.note ? `<div class="snote" data-act="note">📝 ${esc(s.note)}</div>` : ''}
    ${isCur ? counterHtml(s, stepInfo(stepText(i))) : ''}</div></li>`;
}

function counterHtml(s, o) {
  const rowsLeft = o.rows && s.row_count < o.rows;
  return `<div class="counters">
    <div class="ctr"><div class="clabel">Rows done${o.rows ? ` · ${s.row_count} of ${o.rows}` : ''}</div>
      <div class="cbtns"><button class="cb" data-act="row-" aria-label="Row minus">−</button>
      <span class="cnum">${s.row_count}</span>
      <button class="cb plus" data-act="row+" aria-label="Row plus">+</button></div>
      ${rowsLeft ? `<div class="small muted">Now working row ${o.rowStart + s.row_count}</div>` : ''}
      ${o.rows && !rowsLeft ? `<div class="small ok">All ${o.rows} rows done! Tap the circle to check off this step.</div>` : ''}
    </div>
    ${o.rep ? `<div class="ctr"><div class="clabel">Repeats this row${o.repTarget ? ` · ${s.repeat_count} of ${o.repTarget}` : ''}</div>
      <div class="cbtns"><button class="cb" data-act="rep-" aria-label="Repeat minus">−</button>
      <span class="cnum">${s.repeat_count}</span>
      <button class="cb plus" data-act="rep+" aria-label="Repeat plus">+</button></div></div>` : ''}
    ${o.sts ? `<div class="target">🎯 Should end with ${o.sts} stitches</div>` : ''}
    <div class="ctrlinks"><button class="link" data-act="big">⛶ Big counter</button>
      <button class="link" data-act="note">📝 ${s.note ? 'Edit note' : 'Add note'}</button>
      <button class="link" data-act="zero">Reset counters</button></div>
  </div>`;
}

function onStepTap(e) {
  const ab = e.target.closest('.ab');
  if (ab) return explainAbbr(ab.dataset.ab, V.p);
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const i = +b.closest('.step').dataset.i;
  const s = V.steps[i];
  const act = b.dataset.act;
  if (act === 'big') return showBigCounter(i);
  if (act === 'note') {
    const v = prompt('Note for this step (leave empty to remove):', s.note || '');
    if (v === null) return;
    s.note = v.trim() || null;
    sb.from('crochet_steps').update({ note: s.note }).eq('id', s.id)
      .then(({ error }) => { if (error) toast('Note not saved: ' + error.message); });
    return renderPattern();
  }
  if (act === 'done') {
    s.done = !s.done;
    if (s.done && V.focus === i) {
      const next = V.steps.findIndex((x, j) => j > i && !x.is_heading && !x.done);
      V.focus = next >= 0 ? next : null;
    }
    if (s.done && V.p.status === 'wishlist') setStatus('in_progress', true);
  } else if (act === 'focus') {
    if (s.done) return;
    V.focus = i;
  } else if (act === 'row+') { s.row_count++; s.repeat_count = 0; }
  else if (act === 'row-') { s.row_count = Math.max(0, s.row_count - 1); }
  else if (act === 'rep+') { s.repeat_count++; }
  else if (act === 'rep-') { s.repeat_count = Math.max(0, s.repeat_count - 1); }
  else if (act === 'zero') { s.row_count = 0; s.repeat_count = 0; }
  if (act !== 'focus') { saveStep(s); if (navigator.vibrate) navigator.vibrate(12); }
  saveFocus();
  renderPattern();
}

/* Remembers which step you're on, so the pattern reopens right there */
function saveFocus() {
  const f = V.focus;
  const id = (f !== null && V.steps[f] && !V.steps[f].done) ? V.steps[f].id : null;
  if (id === (V.p.focus_step_id || null)) return;
  V.p.focus_step_id = id;
  sb.from('crochet_patterns').update({ focus_step_id: id }).eq('id', V.p.id)
    .then(({ error }) => { if (error) toast('Place not saved: ' + error.message); });
}

/* Saves a step shortly after the last tap, so fast counting doesn't flood the database */
const saveTimers = {};
function saveStep(s) {
  clearTimeout(saveTimers[s.id]);
  saveTimers[s.id] = setTimeout(async () => {
    const { error } = await sb.from('crochet_steps')
      .update({ done: s.done, row_count: s.row_count, repeat_count: s.repeat_count }).eq('id', s.id);
    if (error) return toast('Not saved: ' + error.message);
    sb.from('crochet_patterns').update({ updated_at: new Date().toISOString() }).eq('id', s.pattern_id).then(() => {});
  }, 500);
}

async function setStatus(status, quiet) {
  const rec = { status, updated_at: new Date().toISOString() };
  if (status === 'in_progress' && !V.p.started_on) rec.started_on = today();
  if (status === 'finished' && !V.p.finished_on) rec.finished_on = today();
  const { error } = await sb.from('crochet_patterns').update(rec).eq('id', V.p.id);
  if (error) return toast(error.message);
  Object.assign(V.p, rec);
  if (!quiet) toast(status === 'finished' ? 'Finished! 🎉' : 'Updated');
  renderPattern();
}

/* Finished button: marks the project done and moves it to Archived */
async function finishPattern() {
  if (!confirm('Finished this project? 🎉 It will move to Archived.')) return;
  const rec = { status: 'finished', archived: true, updated_at: new Date().toISOString() };
  if (!V.p.finished_on) rec.finished_on = today();
  const { error } = await sb.from('crochet_patterns').update(rec).eq('id', V.p.id);
  if (error) return alert("Couldn't save: " + error.message);
  Object.assign(V.p, rec);
  const pid = V.p.id;
  openSheet(`<div class="center"><div class="logo">🎉</div><b>Congratulations!</b>
      <p class="small muted">It's moved to Archived. Add a photo of your finished project?</p></div>
    <button class="btn primary" data-sheet="photo">📷 Add a photo</button>
    <button class="btn" data-sheet="later">Not now</button>`, (v, b, close) => {
    close();
    if (v === 'photo') pickPhotos(pid, () => { location.hash = ''; });
    else location.hash = '';
  }, () => { location.hash = ''; });
}

async function restart() {
  if (!confirm('Clear all checkmarks and counters for this pattern?')) return;
  const { error } = await sb.from('crochet_steps').update({ done: false, row_count: 0, repeat_count: 0 }).eq('pattern_id', V.p.id);
  if (error) return toast(error.message);
  V.steps.forEach(s => { s.done = false; s.row_count = 0; s.repeat_count = 0; });
  V.focus = null; V.scrolled = false;
  saveFocus();
  renderPattern();
}

/* ---------- Keep screen awake ---------- */
let wakeLock = null;
function wakeWanted() { return localStorage.getItem('crochet-wake') !== 'off'; }
async function startWake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { /* not allowed right now */ }
}
function stopWake() { if (wakeLock) { wakeLock.release(); wakeLock = null; } }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && /^#(p|pdf|pphotos|photopat)\//.test(location.hash) && wakeWanted()) startWake();
});

start();
