// ===== My Crochet: extras.js (stitch glossary, US/UK converter, big counter) =====
const GLOSS_US = {
  'ch': 'chain', 'ch-sp': 'chain space', 'sl st': 'slip stitch', 'slst': 'slip stitch', 'ss': 'slip stitch',
  'sc': 'single crochet', 'hdc': 'half double crochet', 'dc': 'double crochet', 'tr': 'treble (triple) crochet',
  'trc': 'treble (triple) crochet', 'dtr': 'double treble crochet',
  'sc2tog': 'single crochet 2 together (a decrease)', 'hdc2tog': 'half double crochet 2 together (a decrease)',
  'dc2tog': 'double crochet 2 together (a decrease)', 'invdec': 'invisible decrease',
  'inc': 'increase: 2 stitches in the same stitch', 'dec': 'decrease: work 2 stitches together as one',
  'blo': 'back loop only', 'flo': 'front loop only', 'bl': 'back loop', 'fl': 'front loop',
  'fpdc': 'front post double crochet', 'bpdc': 'back post double crochet',
  'fpsc': 'front post single crochet', 'bpsc': 'back post single crochet',
  'fphdc': 'front post half double crochet', 'bphdc': 'back post half double crochet',
  'st': 'stitch', 'sts': 'stitches', 'sp': 'space', 'sps': 'spaces', 'lp': 'loop', 'lps': 'loops',
  'rep': 'repeat', 'rnd': 'round', 'rnds': 'rounds', 'mr': 'magic ring', 'yo': 'yarn over',
  'sk': 'skip', 'tog': 'together', 'beg': 'beginning', 'rs': 'right side', 'ws': 'wrong side',
  'pm': 'place marker', 'sm': 'slip marker', 'fo': 'fasten off', 'tch': 'turning chain',
  'prev': 'previous', 'rem': 'remaining', 'cont': 'continue', 'foll': 'following', 'approx': 'approximately',
  'cl': 'cluster', 'pc': 'popcorn stitch', 'bob': 'bobble stitch'
};
// In UK patterns the same names mean a different stitch
const GLOSS_UK = Object.assign({}, GLOSS_US, {
  'dc': 'double crochet (UK) = US single crochet', 'htr': 'half treble (UK) = US half double crochet',
  'tr': 'treble (UK) = US double crochet', 'dtr': 'double treble (UK) = US treble crochet',
  'ttr': 'triple treble (UK) = US double treble', 'dc2tog': 'UK dc2tog = US sc2tog (a decrease)',
  'htr2tog': 'UK htr2tog = US hdc2tog (a decrease)', 'tr2tog': 'UK tr2tog = US dc2tog (a decrease)',
  'miss': 'miss (UK) = skip', 'yrh': 'yarn round hook = yarn over', 'tension': 'tension (UK) = gauge',
  'fptr': 'front post treble (UK) = US front post dc', 'bptr': 'back post treble (UK) = US back post dc'
});
// UK name → US name, used by "Show in US terms"
const UK_TO_US = {
  'tr2tog': 'dc2tog', 'htr2tog': 'hdc2tog', 'dc2tog': 'sc2tog', 'fptr': 'fpdc', 'bptr': 'bpdc',
  'htr': 'hdc', 'ttr': 'dtr', 'dtr': 'tr', 'tr': 'dc', 'dc': 'sc', 'miss': 'sk', 'yrh': 'yo', 'tension': 'gauge'
};
const wordRe = keys => new RegExp('\\b(' + keys.sort((a, b) => b.length - a.length)
  .map(k => k.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')).join('|') + ')\\b', 'gi');
const RE_US = wordRe(Object.keys(GLOSS_US)), RE_UK = wordRe(Object.keys(GLOSS_UK)), RE_CONVERT = wordRe(Object.keys(UK_TO_US));

function showUS(p) { return p.terms === 'UK' && localStorage.getItem('crochet-us-' + p.id) === 'on'; }
function glossFor(p) { return p.terms === 'UK' && !showUS(p) ? GLOSS_UK : GLOSS_US; }

/* Step text for the screen: converted to US terms if asked, with tappable abbreviations */
function fmtStep(text, p) {
  let t = text;
  if (showUS(p)) {
    t = t.replace(RE_CONVERT, m => {
      const us = UK_TO_US[m.toLowerCase()];
      return m === m.toUpperCase() && m.length > 1 ? us.toUpperCase() : us;
    });
  }
  const g = glossFor(p), re = g === GLOSS_UK ? RE_UK : RE_US;
  let out = '', last = 0;
  t.replace(re, (m, _w, at) => {
    out += esc(t.slice(last, at)) + `<button type="button" class="ab" data-ab="${esc(m.toLowerCase())}">${esc(m)}</button>`;
    last = at + m.length;
    return m;
  });
  return out + esc(t.slice(last));
}

function explainAbbr(abbr, p) {
  const meaning = glossFor(p)[abbr];
  if (meaning) toast(`${abbr.toUpperCase()}: ${meaning}`);
}

function showGlossary(p) {
  const g = glossFor(p);
  const rows = Object.keys(g).filter(k => !['slst', 'trc'].includes(k)).sort()
    .map(k => `<div class="glrow"><b>${esc(k)}</b><span>${esc(g[k])}</span></div>`).join('');
  openSheet(`<b>📖 Stitch glossary ${g === GLOSS_UK ? '(UK terms)' : '(US terms)'}</b>
    <div class="sheetlist">${rows}</div><button class="btn" data-sheet="close">Close</button>`, (v, b, close) => close());
}

/* ---------- Big counter: tap anywhere to add a row ---------- */
function showBigCounter(i) {
  const s = V.steps[i];
  const info = stepInfo(stepText(i));
  const m = document.createElement('div');
  m.className = 'bigc';
  const draw = () => {
    m.innerHTML = `<div class="bigtop"><button class="icon" data-b="close" aria-label="Close big counter">✕</button>
        <div class="bigstep">${esc(stepText(i))}</div></div>
      <button class="bigplus" data-b="plus"><span class="bignum">${s.row_count}</span>
        <span class="small">${info.rows ? `of ${info.rows} rows · ` : ''}tap anywhere to add a row</span></button>
      <div class="bigbar"><button class="cb" data-b="minus" aria-label="Row minus">−</button>
        ${info.rep ? `<span class="small">Repeats: <b>${s.repeat_count}</b>${info.repTarget ? ' / ' + info.repTarget : ''}</span>
          <button class="cb" data-b="rep" aria-label="Repeat plus">+R</button>` : '<span></span>'}</div>`;
  };
  m.onclick = e => {
    const b = e.target.closest('[data-b]');
    if (!b) return;
    const a = b.dataset.b;
    if (a === 'close') { m.remove(); renderPattern(); return; }
    if (a === 'plus') { s.row_count++; s.repeat_count = 0; }
    if (a === 'minus') s.row_count = Math.max(0, s.row_count - 1);
    if (a === 'rep') s.repeat_count++;
    if (navigator.vibrate) navigator.vibrate(15);
    saveStep(s);
    draw();
  };
  draw();
  document.body.appendChild(m);
}
