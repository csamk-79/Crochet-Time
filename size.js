// ===== My Crochet: size.js (blanket sizes: find the pattern's size, resize to another) =====
// Common finished sizes in inches (width x length)
const BLANKET_SIZES = [
  ['baby', 'Baby', 36, 36], ['throw', 'Throw', 50, 60], ['twin', 'Twin', 66, 90],
  ['full', 'Full', 80, 90], ['queen', 'Queen', 90, 100], ['king', 'King', 108, 100]
];
const MARK_ON = '\uE000', MARK_OFF = '\uE001'; // wrap numbers the resize changed, so they can be highlighted
const mark = v => MARK_ON + v + MARK_OFF;
const stripMarks = t => t.replace(/[\uE000\uE001]/g, '');

function isBlanket(p) {
  return (p.categories || []).includes('Blankets') || /\b(blankets?|afghans?|throws?|lapghans?)\b/i.test(p.title || '');
}
function sizeByKey(k) { return BLANKET_SIZES.find(s => s[0] === k); }
function nearestSize(w, l) {
  let best = null, dist = Infinity;
  BLANKET_SIZES.forEach(s => { const d = Math.abs(s[2] - w) + Math.abs(s[3] - l); if (d < dist) { dist = d; best = s; } });
  return dist <= 30 ? best : null;
}

/* Looks for the finished size in the pattern: "50 x 60 in", "50" x 60"", "127 x 152 cm", or a size word */
function detectSize(p, steps) {
  const text = [p.title, p.notes, p.yarn, ...steps.map(s => s.body)].join('\n');
  const re = /(\d+(?:\.\d+)?)\s*(?:"|”|''|in(?:ch(?:es)?)?\.?|cm)?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*("|”|''|in(?:ch(?:es)?)?\b|cm\b)/gi;
  for (const m of text.matchAll(re)) {
    let a = +m[1], b = +m[2];
    if (/cm/i.test(m[3])) { a /= 2.54; b /= 2.54; }
    if (a >= 12 && b >= 12 && a <= 130 && b <= 130) return { w: Math.round(Math.min(a, b)), l: Math.round(Math.max(a, b)), from: 'pattern' };
  }
  const words = [[/\b(baby|crib|receiving|stroller)\b/i, 'baby'], [/\b(throw|lapghan|couch)\b/i, 'throw'],
    [/\btwin\b/i, 'twin'], [/\b(full|double)[- ]size\b/i, 'full'], [/\bqueen\b/i, 'queen'], [/\bking\b/i, 'king']];
  for (const [re2, k] of words) if (re2.test(text)) { const s = sizeByKey(k); return { w: s[2], l: s[3], from: 'word' }; }
  return null;
}

function currentSize(p, steps) {
  const c = p.resize && p.resize.cur;
  return c ? { w: c.w, l: c.l, from: 'you' } : detectSize(p, steps);
}

/* Works out the new numbers for the chosen size */
function resizePlan(p, steps) {
  const key = p.resize && p.resize.size;
  const cur = currentSize(p, steps);
  if (!key || key === 'orig' || !cur) return null;
  const t = sizeByKey(key);
  const wr = t[2] / cur.w, lr = t[3] / cur.l;
  const all = steps.map(s => s.body).join('\n') + '\n' + (p.notes || '');
  // starting chain: the first "ch N" in the first few steps
  let chainStep = -1, base = 0;
  steps.filter(s => !s.is_heading).slice(0, 3).some(s => {
    const m = s.body.match(/\bch(?:ain)?\s*(\d{2,4})\b/i);
    if (m) { chainStep = steps.indexOf(s); base = +m[1]; return true; }
    return false;
  });
  const mm = all.match(/multiple of\s*(\d+)(?:\s*(?:sts?|stitches|chains?|ch))?(?:\s*(?:\+|plus)\s*(\d+))?/i);
  const N = mm ? +mm[1] : 0, M = mm && mm[2] ? +mm[2] : 0;
  let newCh = 0;
  if (base) {
    const x = base * wr;
    newCh = N ? Math.max(N + M, Math.round((x - M) / N) * N + M) : Math.round(x);
  }
  return { key, name: t[1], w: t[2], l: t[3], cur, wr, lr, base, newCh, chainStep, N, M,
    yarn: (t[2] * t[3]) / (cur.w * cur.l) };
}

/* The step's text with the resized numbers swapped in (and marked) */
function adjustText(text, plan, i) {
  if (!plan) return text;
  let t = text;
  if (i === plan.chainStep && plan.base) {
    let done = false;
    t = t.replace(/\b(ch(?:ain)?\s*)(\d{2,4})\b/i, (m, a, n) => { if (done || +n !== plan.base) return m; done = true; return a + mark(plan.newCh); });
  }
  // long row ranges: "Rows 2-60" → longer or shorter
  t = t.replace(/^(\s*(?:rows?|rnds?|rounds?|r)\s*)(\d+)(\s*(?:-|–|to)\s*)(\d+)/i, (m, a, s, dash, e) => {
    s = +s; e = +e;
    if (e - s + 1 < 10) return m;
    return a + s + dash + mark(Math.max(s + 1, s + Math.round((e - s + 1) * plan.lr) - 1));
  });
  // "until it measures 60"" → the new length
  t = t.replace(/(measures?\s*(?:about|approx\.?|approximately)?\s*)(\d+(?:\.\d+)?)(\s*(?:"|”|in\b|inches))/gi,
    (m, a, n, u) => +n >= 10 ? a + mark(Math.round(+n * plan.lr)) + u : m);
  // "repeat rows 2-3 25 more times" (repeating rows adds length)
  t = t.replace(/(\brep(?:eat)?\s+rows?\s+\d+\s*(?:-|–|to|and)\s*\d+[^.\d]*?)(\d+)(\s*(?:more\s+)?times\b)/gi,
    (m, a, n, u) => a + mark(Math.max(1, Math.round(+n * plan.lr))) + u);
  // stitch totals across the width: "(119)" or "(119 sts)"; repeats across that row grow with the width too
  if (plan.base) {
    const total = t.match(/[(\[]\s*(\d+)\s*(?:sts?|stitches|sc|hdc|dc)?\s*[)\]]/i);
    if (total && +total[1] >= plan.base * 0.5 && +total[1] <= plan.base * 1.5 && !/\brep(?:eat)?\s+rows?\b/i.test(t)) {
      t = t.replace(/(\brep(?:eat)?\b[^.\d]*?|\*[^*]*\*\s*(?:x|×)\s*)(\d+)(\s*(?:more\s+)?times\b|)/gi,
        (m, a, n, u) => +n >= 5 ? a + mark(Math.max(1, Math.round(+n * plan.newCh / plan.base))) + u : m);
    }
    t = t.replace(/([(\[]\s*)(\d+)(\s*(?:sts?|stitches|sc|hdc|dc)?\s*[)\]])/gi, (m, a, n, b) =>
      +n >= plan.base * 0.5 && +n <= plan.base * 1.5
        ? a + mark(Math.abs(+n - plan.base) <= 10 ? +n + plan.newCh - plan.base : Math.round(+n * plan.newCh / plan.base)) + b : m);
  }
  return t;
}

/* ---------- The card on a blanket pattern's page ---------- */
function blanketCardHtml(p, steps) {
  const cur = currentSize(p, steps);
  const sel = (p.resize && p.resize.size) || 'orig';
  const named = cur && nearestSize(cur.w, cur.l);
  const plan = resizePlan(p, steps);
  const fmt = n => (Math.round(n * 10) / 10).toString();
  let html = `<div class="card" id="sizecard"><b>🛏️ Blanket size</b>`;
  if (cur) {
    html += `<p class="small">This pattern makes ${named ? `a <b>${named[1]}</b>` : 'a'} blanket, about <b>${cur.w} × ${cur.l} in</b>
      <span class="muted">(${cur.from === 'you' ? 'your entry' : cur.from === 'word' ? 'guessed from the pattern' : 'found in the pattern'})</span>
      <button class="link" data-sz="setcur">Change</button></p>
      <div class="chips"><button class="chipbtn ${sel === 'orig' ? 'on' : ''}" data-sz="orig">Original</button>
      ${BLANKET_SIZES.map(s => `<button class="chipbtn ${sel === s[0] ? 'on' : ''}" data-sz="${s[0]}">${s[1]}</button>`).join('')}</div>`;
  } else {
    html += `<p class="small">I couldn't find this blanket's finished size in the pattern.</p>
      <button class="btn" data-sz="setcur">Enter the pattern's size</button>`;
  }
  if (plan) {
    const yarnNum = (p.yarn || '').match(/(\d+(?:\.\d+)?)\s*(skeins?|balls?|cakes?|yds|yards|yd|grams|g|oz)\b/i);
    html += `<ul class="sizeplan small">
      <li><b>${plan.name}:</b> ${plan.w} × ${plan.l} in (${fmt(plan.wr)}× as wide, ${fmt(plan.lr)}× as long)</li>
      <li>${plan.base ? `Starting chain: <b>ch ${plan.newCh}</b> instead of ch ${plan.base}${plan.N ? ` (kept to the multiple of ${plan.N}${plan.M ? ' + ' + plan.M : ''})` : ''}`
        : `Couldn't find the starting chain. Multiply yours by about <b>${fmt(plan.wr)}</b>.`}</li>
      <li>Row counts and lengths in the steps are updated and <span class="rs">highlighted</span>.</li>
      <li>Yarn: about <b>${fmt(plan.yarn)}×</b> as much${yarnNum ? `, roughly <b>${Math.ceil(+yarnNum[1] * plan.yarn)} ${yarnNum[2]}</b> instead of ${yarnNum[1]}` : ''}.</li>
    </ul>
    <p class="small muted">These are estimates. Your gauge and stitch pattern can change the final size, so measure as you go.</p>`;
  }
  return html + '</div>';
}

async function onSizeTap(e) {
  const b = e.target.closest('[data-sz]');
  if (!b) return;
  const r = Object.assign({}, V.p.resize || {});
  if (b.dataset.sz === 'setcur') {
    const c = currentSize(V.p, V.steps);
    const v = prompt("Pattern's finished size in inches, width x length (for example 50 x 60):", c ? `${c.w} x ${c.l}` : '');
    if (v === null) return;
    const m = v.match(/(\d+(?:\.\d+)?)\s*(?:x|×|by|,)\s*(\d+(?:\.\d+)?)/i);
    if (!m) return toast('Type it like 50 x 60');
    r.cur = { w: Math.round(Math.min(+m[1], +m[2])), l: Math.round(Math.max(+m[1], +m[2])) };
  } else {
    r.size = b.dataset.sz;
  }
  V.p.resize = r;
  renderPattern();
  const { error } = await sb.from('crochet_patterns').update({ resize: r }).eq('id', V.p.id);
  if (error) toast('Size not saved: ' + error.message);
}
