// ===== My Crochet: scan.js (read a scanned or photographed pattern page and fill in the form) =====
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

async function scanPages(files) {
  if (!files.length) return;
  const btn = $('#scan');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Getting ready…';
  let worker;
  try {
    await loadOcr();
    const images = await filesToImages(files);
    let page = 0;
    worker = await Tesseract.createWorker('eng', 1, {
      logger: m => {
        if (m.status === 'recognizing text') {
          btn.textContent = `Reading page ${page}/${images.length}… ${Math.round(m.progress * 100)}%`;
        }
      }
    });
    let text = '';
    for (const img of images) {
      page++;
      const { data } = await worker.recognize(img);
      text += data.text + '\n';
    }
    fillFromText(text);
    // keep a scanned PDF attached so you can still see the original page and pictures
    const pdf = [...files].find(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdf && !pendingPdf && !(editP.pdf_path && !removePdf)) {
      pendingPdf = pdf;
      renderPdfBox(editP);
    }
  } catch (e) {
    toast('Could not read the page: ' + (e.message || e));
  } finally {
    if (worker) worker.terminate();
    btn.disabled = false;
    btn.textContent = label;
  }
}

/* ---------- Sorting the page's text into the form ---------- */
const SCAN_ROW = /^(?:rows?|rnds?|rounds?|r|step)\s*\d+/i;

function fillFromText(text) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
  const all = lines.join('\n');
  const fillIfEmpty = (sel, v) => { if (v && !$(sel).value.trim()) $(sel).value = v; };

  fillIfEmpty('#f_title', guessTitle(lines));
  fillIfEmpty('#f_hook', findHook(all));
  fillIfEmpty('#f_weight', findWeight(all));
  fillIfEmpty('#f_yarn', findYarn(all));
  const extras = lines.filter(l => /^(gauge|tension|finished size|size|measurements?|skill level)\b/i.test(l));
  fillIfEmpty('#f_notes', extras.join('\n'));
  if (/\bUK\s+(terms|terminology)\b/i.test(all) && !/\bUS\s+(terms|terminology)\b/i.test(all)) $('#f_terms').value = 'UK';
  if (!editCats.size) {
    const name = $('#f_title').value;
    Object.entries(CAT_MATCH).forEach(([c, re]) => { if (re.test(name)) editCats.add(c); });
    renderCats();
  }

  const steps = scanSteps(lines);
  const box = $('#f_steps');
  const useAll = !steps.length;
  const newText = useAll ? lines.join('\n') : steps.join('\n');
  if (!box.value.trim() || confirm('Replace the instructions already in the box?')) box.value = newText;
  toast(useAll
    ? "Couldn't spot the rows, so all the page's text is in Instructions. Delete what you don't need, then Save."
    : `Found ${steps.length} lines. Scanned text can have small mistakes, so look them over, then tap Save.`);
}

function guessTitle(lines) {
  const skip = /^(materials|supplies|skill|level|gauge|size|yarn|hook|notes?|abbreviations|instructions|pattern|page|\d)/i;
  const t = lines.slice(0, 8).find(l => /[a-z]{3}/i.test(l) && l.length <= 60 && !skip.test(l) && !SCAN_ROW.test(l));
  return t ? t.replace(/[^\w\s'&,-]+$/g, '').trim() : '';
}

/* Picks out the Row / Rnd lines, and joins lines the scan broke in the middle of a sentence */
function scanSteps(lines) {
  const first = lines.findIndex(l => SCAN_ROW.test(l));
  if (first < 0) return [];
  let last = first;
  lines.forEach((l, i) => { if (SCAN_ROW.test(l)) last = i; });
  const start = first > 0 && lines[first - 1].length < 30 && !/[.,;]$/.test(lines[first - 1]) ? first - 1 : first;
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
  m = t.match(/hook[^\n\d]{0,25}(\d+(?:\.\d+)?\s?mm(?:\s*\([^)\n]{1,14}\))?)/i);
  if (m) return m[1].trim();
  m = t.match(/\b((?:US\s*)?[A-N]\s*[-\/]\s*\d+(?:\.\d+)?(?:\s*\(\s*\d+(?:\.\d+)?\s?mm\s*\))?)\s*(?:crochet\s+)?hook/i);
  return m ? m[1].trim() : '';
}
function findWeight(t) {
  const m = t.match(/\b(super\s+bulky|super\s+fine|bulky|chunky|aran|worsted|dk|sport|fingering|lace|jumbo)\b(?:\s*weight)?(?:\s*\(?\s*#?\s*([0-7])\s*\)?)?/i);
  if (m) {
    const w = m[1].toLowerCase() === 'dk' ? 'DK' : m[1].replace(/\b\w/g, c => c.toUpperCase());
    return m[2] ? `${w} (${m[2]})` : w;
  }
  const n = t.match(/\bweight\s*#?\s*([0-7])\b/i);
  return n ? `Weight ${n[1]}` : '';
}
function findYarn(t) {
  const lines = t.split('\n');
  let l = lines.find(x => /^yarn\s*[:\-–]/i.test(x) && x.length < 200);
  if (!l) l = lines.find(x => /\byarn\b/i.test(x) && /\b(yds|yards|yd|grams|g|oz|skeins?|balls?)\b/i.test(x) && x.length < 200);
  return l ? l.replace(/^yarn\s*[:\-–]\s*/i, '').trim() : '';
}
