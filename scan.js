// ===== My Crochet: scan.js (read text from photos, scans and PDFs, and sort it into the form) =====
let ocrReady = null;
function loadOcr() {
  if (!ocrReady) ocrReady = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = res;
    s.onerror = () => { ocrReady = null; rej(new Error('Could not load the page reader. Check your internet.')); };
    document.head.appendChild(s);
  });
  return ocrReady;
}

/* Turns each chosen file into pictures the reader can use (PDF pages become images) */
async function filesToImages(files) {
  const out = [];
  for (const f of files) {
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      await loadPdfLib();
      const doc = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
      for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
        const page = await doc.getPage(n);
        const vp = page.getViewport({ scale: 2.5 });
        const c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        out.push(c);
      }
    } else {
      out.push(f);
    }
  }
  return out;
}

/* Gets a picture ready to read: gray, and not too big (large phone photos read worse and slower) */
async function prepImage(img) {
  try {
    const bmp = img instanceof HTMLCanvasElement ? img : await createImageBitmap(img);
    const long = Math.max(bmp.width, bmp.height);
    const k = long > 2600 ? 2600 / long : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.filter = 'grayscale(1)';
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  } catch (e) {
    return img; // if the phone can't prepare it, read it as it is
  }
}

/* Keeps only the lines the reader is sure about (pictures and fancy lettering come out as nonsense),
   and keeps each block of text together so a picture-card pattern stays one step per box */
function goodText(data) {
  const paras = (data.paragraphs || []).map(p => (p.lines || [])
    .filter(l => l.confidence >= 60 && (l.text.match(/[a-z]/gi) || []).length >= 2)
    .map(l => l.text.trim()).filter(Boolean).join('\n')).filter(Boolean);
  return paras.length ? paras.join('\n\n') : (data.text || '');
}

/* Reads the text in pictures (or a scanned PDF) and fills in the form; returns how many fields it filled */
async function scanPages(files) {
  let worker;
  try {
    setSrcStatus('Getting the page reader ready…');
    await loadOcr();
    const images = await filesToImages(files);
    let page = 0;
    worker = await Tesseract.createWorker('eng', 1, {
      logger: m => {
        if (m.status === 'recognizing text') {
          setSrcStatus(`Reading page ${page} of ${images.length}… ${Math.round(m.progress * 100)}%`);
        }
      }
    });
    let text = '';
    for (const img of images) {
      page++;
      const { data } = await worker.recognize(await prepImage(img));
      text += goodText(data) + '\n\n';
    }
    return fillFromText(text, true);
  } catch (e) {
    setSrcStatus('Could not read the page: ' + (e.message || e), 'bad');
    return null;
  } finally {
    if (worker) worker.terminate();
  }
}

/* ---------- Sorting the page's text into the form ---------- */
const CHAIN_START = /^\s*(?:ch(?:ain)?\s*\d|foundation|set[\s-]?up|make an?\s+(?:slip\s*knot|magic\s*(?:ring|circle))|magic\s*(?:ring|circle)|mr\b|with\s+(?:color|colour|yarn)\b.{0,40}\bch\s*\d)/i;
const SCAN_ROW = /^(?:rows?|rnds?|rounds?|r|step)\s*\d+/i;

const BULLET = /^(?:[•*·©®»>~-]|[eo](?=\s+[A-Z(]))\s*/;
const SECTION = /^(materials?|supplies|you will need|tools|abbreviations?|stitches used|finished size|size|gauge|tension|notes?|project details|project notes|pattern notes|recommended sizes?|sizes?)\s*:?\s*$/i;
const STEP_HEAD = /^\W{0,2}(?:step|part|section)\s*\d+\b/i;
// page clutter: headers, footers, social links, legal lines, and phone / browser bars in screenshots
const JUNK_BLOCK = /\b(inspiration|follow us|share your creations|#\w|supplemental sheet|disclaims|all rights reserved|copyright|©|good faith|without warranty|learn with|instagram|facebook|pinterest|youtube|subscribe|printable|www\.|https?:|\.com\b|\.io\b|\.pdf\b)/i;
const STEP_START = /^(rows?|rnds?|rounds?|make|ch|chain|work|join|skip|repeat|rep|continue|cut|fasten|sew|attach|turn|with|using|start|begin|sc|hdc|dc|tr|sl|weave|finish|fold|stuff|place|insert|yo|yarn over|crochet|next)\b/i;

/* Fixes letters the reader often gets wrong in crochet words */
function fixCrochet(t) {
  return t.replace(BULLET, '')
    .replace(/\b(TC|DC|SC|HDC|CH|FDC|FTC|FSC|TR|SK)[Il|\]](?=in)/g, '$11 ').replace(/\b(TC|DC|SC|HDC|CH|FDC|FTC|FSC|TR)1 in(?=[a-z])/g, '$11 in ').replace(/\b(TC|DC|SC|HDC|CH|FDC|FTC|FSC|TR|SK)1?[Il|\]](?![a-z])/g, '$11').replace(/\b(TC|DC|SC|HDC|CH|FDC|FTC|FSC|TR)1in\b/g, '$11 in')
    .replace(/\b(\d+)(sc|hdc|dc|tr|ch|sts?)\b/g, '$1 $2')
    .replace(/\bhde\b/g, 'hdc').replace(/\bde\b/g, 'dc').replace(/\bse\b/g, 'sc').replace(/\bst st\b/g, 'sl st')
    .replace(/\s+/g, ' ').trim();
}

function fillFromText(text, fromScan) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
  const all = lines.join('\n');
  let n = fillIfEmpty('#f_title', guessTitle(lines)) + fillIfEmpty('#f_hook', findHook(all)) +
    fillIfEmpty('#f_weight', findWeight(all)) + fillIfEmpty('#f_yarn', findYarn(all));
  const extras = lines.filter(l => /^(gauge|tension|finished size|size|measurements?|skill level)\b/i.test(l));
  let steps = fromScan ? [] : scanSteps(lines);
  if (fromScan) {
    const sorted = blockSteps(text);
    steps = sorted.steps;
    extras.length = 0;
    extras.push(...sorted.notes);
  }
  n += fillIfEmpty('#f_notes', extras.join('\n'));
  if (/\bUK\s+(terms|terminology)\b/i.test(all) && !/\bUS\s+(terms|terminology)\b/i.test(all)) { setTerms('UK'); n++; }
  n += guessCategories();
  // no steps found: put all the text in Instructions to trim by hand
  n += fillSteps(steps.length ? steps : lines);
  return n;
}

/* For photos and scans: each box of text becomes one step, and the Materials, sizes and notes boxes go to Notes.
   Page clutter is dropped, overlapping screenshots are merged, and numbered rounds are put back in order. */
const cmpKey = t => t.toLowerCase().replace(/[il|\]]/g, '1').replace(/o/g, '0').replace(/[^a-z0-9]/g, '');
function rowNum(t) { const m = t.match(/^(?:rows?|rnds?|rounds?|r)\s*(\d+)/i); return m ? +m[1] : null; }
function blockSteps(text) {
  const steps = [], notes = [];
  let section = '';
  // split each box where a new round, starting chain or "STEP 2" begins, so they don't get glued together
  const blocks = [];
  for (const block of text.split(/\n\s*\n/)) {
    let cur = [];
    for (const l of block.split('\n').map(x => x.trim()).filter(Boolean)) {
      const t = l.replace(BULLET, '');
      if (cur.length && (SCAN_ROW.test(t) || STEP_HEAD.test(t) || CHAIN_START.test(t))) { blocks.push(cur); cur = []; }
      cur.push(l);
    }
    if (cur.length) blocks.push(cur);
  }
  for (const ls of blocks) {
    const joined = fixCrochet(ls.map(l => l.replace(BULLET, '')).join(' ').replace(/- (?=[a-z])/g, '')).replace(/^[^\w(*]+/, '');
    if ((joined.match(/[a-z]/gi) || []).length < 4 || joined === $('#f_title').value.trim()) continue;
    // a word or two with no numbers is a logo or page label ("Learn", "with Michaels"), not a step
    if (joined.split(/\s+/).length <= 2 && !/\d/.test(joined) && !/:$/.test(joined)) continue;
    if (JUNK_BLOCK.test(joined) && !SCAN_ROW.test(joined) && !CHAIN_START.test(joined)) continue;
    if (STEP_HEAD.test(joined) && /continued/i.test(joined) && joined.length < 40) continue;
    const head = ls[0].replace(BULLET, '').match(SECTION);
    if (head) { section = head[1].toLowerCase(); if (ls.length === 1) continue; }
    if (!head && (STEP_START.test(joined) || STEP_HEAD.test(joined) || CHAIN_START.test(joined) || SCAN_ROW.test(joined))) section = '';
    if (ls.every(l => /^\S{1,8}( \S{1,4})?\s*=\s*/.test(l.replace(BULLET, ''))) || /^abbrev|^stitches used/.test(section)) continue;
    // before the first step, yarn / hook / needle lists are the materials, even without a heading
    if (!section && !steps.length && !STEP_START.test(joined) && !STEP_HEAD.test(joined) && /\b(yarn|hook|needles?|scissors|markers?|mm)\b/i.test(joined)) section = 'materials';
    if (section) {
      const body = head ? fixCrochet(ls.slice(1).join(' ')) : joined;
      const label = /^(material|suppl|you will|tool)/.test(section) ? 'Materials' : section.replace(/^\w/, c => c.toUpperCase());
      const prev = notes.find(x => x.startsWith(label + ':'));
      if (prev) notes[notes.indexOf(prev)] = prev + (body.startsWith('(') ? ' ' : '; ') + body;
      else notes.push(label + ': ' + body);
      continue;
    }
    // a box holding several rows becomes one step per row
    joined.split(/\s+(?=(?:rows?|rnds?|rounds?)\s*\d+\s*(?:[-–]\s*\d+\s*)?[:.)])/i).forEach(x => addStep(steps, x));
  }
  return { steps: orderSteps(steps), notes };
}
/* Adds a step unless it repeats one already there (overlapping screenshots); keeps the more complete copy */
function addStep(steps, t) {
  const k = cmpKey(t);
  if (k.length < 4) return;
  for (let i = 0; i < steps.length; i++) {
    const o = cmpKey(steps[i]);
    const same = o.includes(k) || k.includes(o) || (k.length > 40 && o.slice(0, 40) === k.slice(0, 40));
    if (same) { if (k.length > o.length) steps[i] = t; return; }
  }
  steps.push(t);
}
/* Puts numbered rounds in order; a heading or note goes with the round that follows it */
function orderSteps(steps) {
  if (steps.filter(s => rowNum(s) != null).length < 2) return joinHeads(steps);
  const keyed = steps.map((s, i) => ({ s, i, n: rowNum(s) }));
  let next = null;
  for (let j = keyed.length - 1; j >= 0; j--) {
    if (keyed[j].n != null) next = keyed[j].n;
    else keyed[j].n = next != null ? next - 0.5 : 1e6;
  }
  return joinHeads(keyed.sort((a, b) => a.n - b.n || a.i - b.i).map(x => x.s));
}
/* A short lead-in ending in ":" ("STEP 1:", "Make the dragon spikes:") reads as one step with what follows */
function joinHeads(steps) {
  const out = [];
  steps.forEach(s => {
    const prev = out[out.length - 1];
    if (prev && /:$/.test(prev) && prev.length < 40 && s.length < 160 && rowNum(s) == null) out[out.length - 1] = prev + ' ' + s;
    else out.push(s);
  });
  return out;
}

function guessTitle(lines) {
  const file = lines.map(l => l.match(/([\w\- ]{4,80})\.pdf\b/i)).find(Boolean);
  if (file) return file[1].replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const skip = /^(materials|supplies|skill|level|gauge|size|yarn|hook|notes?|abbreviations|instructions|pattern|page|\d)/i;
  const t = lines.slice(0, 8).find(l => /[a-z]{3}/i.test(l) && l.length <= 60 && !skip.test(l) && !SCAN_ROW.test(l) &&
    !BULLET.test(l) && /^[A-Z0-9]/.test(l) && !/[=:]|\b(yarn|hook|mm|needle|scissors)\b/i.test(l));
  return t ? t.replace(/[^\w\s'&,-]+$/g, '').trim() : '';
}

/* Picks out the Row / Rnd lines, and joins lines the scan broke in the middle of a sentence */
function scanSteps(lines) {
  const first = lines.findIndex(l => SCAN_ROW.test(l));
  if (first < 0) return [];
  let last = first;
  lines.forEach((l, i) => { if (SCAN_ROW.test(l)) last = i; });
  let start = first > 0 && lines[first - 1].length < 30 && !/[.,;]$/.test(lines[first - 1]) ? first - 1 : first;
  // the starting chain or ring just before Row 1 ("Ch 165 …", "Make a magic ring") belongs to the pattern too
  for (let k = 1; k <= 3 && first - k >= 0; k++) if (CHAIN_START.test(lines[first - k]) && lines[first - k].length < 300) start = Math.min(start, first - k);
  const out = [];
  for (const l of lines.slice(start, Math.min(lines.length, last + 8))) {
    const prev = out[out.length - 1];
    const heading = l.length <= 30 && !/\d/.test(l) && /^[A-Z]/.test(l) && !/[.,;]$/.test(l) && l.split(' ').length <= 4;
    if (prev && !SCAN_ROW.test(l) && !heading && !/[.)!:]$/.test(prev)) {
      out[out.length - 1] = /-$/.test(prev) ? prev.slice(0, -1) + l : prev + ' ' + l;
    } else {
      out.push(heading ? l.replace(/[:.]?$/, ':') : l);
    }
  }
  return out;
}

function findHook(t) {
  let m = t.match(/(\d+(?:\.\d+)?\s?mm(?:\s*\(?\s*(?:US\s*)?[A-N]\s*[-\/]?\s*\d+(?:\.\d+)?\s*\)?)?)\s*(?:crochet\s+)?hook/i);
  if (m) return m[1].trim();
  m = t.match(/hook[^\n\d]{0,25}(\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s?mm(?:\s*\([^)\n]{1,14}\))?)/i);
  if (m) return m[1].trim();
  m = t.match(/\b((?:US\s*)?[A-N]\s*[-\/]\s*\d+(?:\.\d+)?(?:\s*\(\s*\d+(?:\.\d+)?\s?mm\s*\))?)\s*(?:crochet\s+)?hook/i);
  if (m) return m[1].trim();
  m = t.match(/\b([A-N]\s*\/\s*\d+(?:\.\d+)?\s?mm)\b/); // "size G/4.5mm"
  return m ? m[1].replace(/\s+/g, '') : '';
}
function findWeight(t) {
  const m = t.match(/\b(super\s+bulky|super\s+fine|bulky|chunky|aran|worsted|dk|sport|fingering|lace|jumbo)\b(?:\s*weight)?(?:\s*(?:\(\s*#?\s*([0-7])\s*\)|#\s*([0-7])\b))?/i);
  if (m) {
    const w = m[1].toLowerCase() === 'dk' ? 'DK' : m[1].replace(/\b\w/g, c => c.toUpperCase());
    const num = m[2] || m[3];
    return num ? `${w} (${num})` : w;
  }
  if (/\bmedium[\s-]+weight\b/i.test(t)) return 'Worsted (4)';
  const n = t.match(/\bweight\s*#?\s*([0-7])\b/i);
  return n ? `Weight ${n[1]}` : '';
}
function findYarn(t) {
  const lines = t.split('\n');
  let l = lines.find(x => /^yarn\s*[:\-–]/i.test(x) && x.length < 200);
  if (!l) l = lines.find(x => /\byarn\b/i.test(x) && /\b(yds|yards|yd|grams|g|oz|skeins?|balls?)\b/i.test(x) && x.length < 200);
  return l ? l.replace(/^yarn\s*[:\-–]\s*/i, '').trim() : '';
}
