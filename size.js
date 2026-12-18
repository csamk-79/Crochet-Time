// ===== My Crochet: size.js (blanket sizes: find the pattern's size, resize to another) =====
// Common finished sizes in inches (width x length)
const BLANKET_SIZES = [
  ['baby', 'Baby', 36, 36], ['throw', 'Throw', 50, 60], ['twin', 'Twin', 66, 90],
  ['full', 'Full', 80, 90], ['queen', 'Queen', 90, 100], ['king', 'King', 108, 100]
];
const TOTAL_ROWS = /(total of\s*|until you have\s*|until there are\s*)(\d{2,4})(\s*rows\b)|(\b)(\d{2,4})(\s*rows\s+(?:in\s+)?total\b)/i;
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
  // written out: "64 inches tall by 46 inches wide", "46 in wide x 64 in long"
  const re2 = /(\d+(?:\.\d+)?)\s*(?:"|”|in(?:ch(?:es)?)?\.?|cm)\s*(?:tall|long|wide|high|length|width)?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*("|”|in(?:ch(?:es)?)?\b|cm\b)?/gi;
  for (const m of text.matchAll(re2)) {
    let a = +m[1], b = +m[2];
    if (/cm/i.test(m[0])) { a /= 2.54; b /= 2.54; }
    if (a >= 12 && b >= 12 && a <= 130 && b <= 130) return { w: Math.round(Math.min(a, b)), l: Math.round(Math.max(a, b)), from: 'pattern' };
  }
  const words = [[/\b(baby|crib|receiving|stroller)\b/i, 'baby'], [/\b(throw|lapghan|couch)\b/i, 'throw'],
    [/\btwin\b/i, 'twin'], [/\b(full|double)[- ]size\b/i, 'full'], [/\bqueen\b/i, 'queen'], [/\bking\b/i, 'king']];
  for (const [re2, k] of words) if (re2.test(text)) { const s = sizeByKey(k); return { w: s[2], l: s[3], from: 'word' }; }
  return null;
}

/* ---------- Patterns written in several sizes: "ch 171 (231, 291, 351)" ---------- */
const GROUP = /(\d+(?:\.\d+)?)(\s*)\(\s*(\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?){1,11})\s*\)/g;
function multiSizes(p, steps) {
  const counts = {};
  steps.forEach(s => { for (const m of s.body.matchAll(GROUP)) { const k = m[3].split(',').length + 1; counts[k] = (counts[k] || 0) + 1; } });
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] < 2) return null;
  const K = +best[0];
  // size names from the notes: "WIDTH (INCHES): 36 (48, 60)" and "HEIGHT (INCHES): 48 (60, 72)"
  const list = word => {
    const m = (p.notes || '').match(new RegExp(word + '[^:\\n]*:\\s*([\\d.]+)\\s*\\(([^)]*)\\)', 'i'));
    const v = m ? [m[1], ...m[2].split(',')].map(x => parseFloat(x)) : [];
    return v.length === K ? v : null;
  };
  const w = list('width'), l = list('height') || list('length');
  const labels = Array.from({ length: K }, (_, i) => w && l ? `${w[i]} × ${l[i]} in` : w ? `${w[i]} in wide` : `Size ${i + 1}`);
  return { K, labels, w, l };
}
function pickHtml(p, multi) {
  const pick = p.resize && p.resize.pick != null ? p.resize.pick : -1;
  return `<b>📏 Pattern sizes</b>
    <p class="small">This pattern is written in <b>${multi.K} sizes</b>. Pick yours and only its numbers show in the steps.</p>
    <div class="chips"><button class="chipbtn ${pick < 0 ? 'on' : ''}" data-sz="pick:-1">All</button>
    ${multi.labels.map((lb, i) => `<button class="chipbtn ${pick === i ? 'on' : ''}" data-sz="pick:${i}">${esc(lb)}</button>`).join('')}</div>
    ${multi.w ? '' : '<p class="small muted">Sizes go smallest to largest, in the same order as the pattern lists them.</p>'}`;
}
function pickText(t, plan) {
  return t.replace(GROUP, (m, first, sp, rest) => {
    const v = [first, ...rest.split(',').map(x => x.trim())];
    return v.length === plan.multi.K ? mark(v[plan.pick]) : m;
  });
}

function currentSize(p, steps) {
  const c = p.resize && p.resize.cur;
  return c ? { w: c.w, l: c.l, from: 'you' } : detectSize(p, steps);
}

/* Works out the new numbers for the chosen size */
function resizePlan(p, steps) {
  const key = p.resize && p.resize.size;
  const multi = multiSizes(p, steps);
  if (multi && p.resize && p.resize.pick != null && p.resize.pick >= 0 && p.resize.pick < multi.K) {
    return { pickOnly: true, pick: p.resize.pick, multi };
  }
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
    // no multiple given: keep the chain even or odd like the original, since many stitch patterns depend on it
    if (!N && newCh % 2 !== base % 2) newCh += 1;
  }
  // no starting chain in the steps: use the stitch count across ("(164) sts") instead
  let fromSts = false, startCh = 0;
  if (!base) {
    const seen = {};
    steps.forEach(s => { for (const m of s.body.matchAll(/[(\[]\s*(\d{2,4})\s*(?:sts?|stitches)?\s*[)\]]/gi)) seen[m[1]] = (seen[m[1]] || 0) + 1; });
    const top = Object.entries(seen).sort((a, b) => b[1] - a[1])[0];
    if (top) {
      base = +top[0];
      fromSts = true;
      newCh = Math.round(base * wr);
      if (newCh % 2 !== base % 2) newCh += 1;
      // the chain to start with: "in 2nd ch from hook" means one more chain than stitches, and so on
      const from = all.match(/\b(2|3|4|5)(?:nd|rd|th)\s+ch(?:ain)?\s+from\s+(?:the\s+)?hook/i);
      startCh = newCh + (from ? +from[1] - 1 : 1);
      chainStep = steps.findIndex(s => /ch(?:ain)?\s+from\s+(?:the\s+)?hook/i.test(s.body));
    }
  }
  // length: the pattern's total rows ("for a total of 217 rows") or its last row number,
  // and about how many rows the new size needs
  let lastRow = 0, totalStep = -1;
  steps.forEach((s, i) => {
    const m = s.body.match(TOTAL_ROWS);
    if (m && totalStep < 0) { totalStep = i; lastRow = +(m[2] || m[5]); }
  });
  if (totalStep < 0) steps.forEach(s => {
    const m = s.body.match(/^\s*(?:rows?|rnds?|rounds?|r)\s*(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/i);
    if (m) lastRow = Math.max(lastRow, +(m[2] || m[1]));
  });
  let newLast = lastRow ? Math.max(1, Math.round(lastRow * lr)) : 0;
  // "repeat rows 2-5 for a total of 217 rows": keep the new total on a whole repeat
  const rep = totalStep >= 0 && steps[totalStep].body.match(/rep(?:eat)?\s+rows?\s*(\d+)\s*(?:-|–|to|and)\s*(\d+)/i);
  if (rep && +rep[2] > +rep[1]) {
    const unit = +rep[2] - +rep[1] + 1, off = +rep[1] - 1;
    if ((lastRow - off) % unit === 0) newLast = off + Math.max(1, Math.round((newLast - off) / unit)) * unit;
  }
  return { key, name: t[1], w: t[2], l: t[3], cur, wr, lr, base, newCh, chainStep, N, M, lastRow, newLast, totalStep, fromSts, startCh,
    yarn: (t[2] * t[3]) / (cur.w * cur.l) };
}

/* The step's text with the resized numbers swapped in (and marked) */
function adjustText(text, plan, i) {
  if (!plan) return text;
  if (plan.pickOnly) return pickText(text, plan);
  let t = text;
  let note = '';
  if (i === plan.chainStep && plan.fromSts) note = ' ' + mark(`→ For ${plan.name}: start with ch ${plan.startCh}.`);
  if (i === plan.chainStep && plan.base && !plan.fromSts) {
    let done = false;
    t = t.replace(/\b(ch(?:ain)?\s*)(\d{2,4})\b/i, (m, a, n) => { if (done || +n !== plan.base) return m; done = true; return a + mark(plan.newCh); });
    // other counts in the same step that go with the chain ("or foundation sc 164")
    t = t.replace(/(\b(?:sc|hdc|dc|sts?|stitches|fsc|fdc)\s*)(\d{2,4})\b/gi, (m, a, n) =>
      Math.abs(+n - plan.base) <= 3 ? a + mark(+n + plan.newCh - plan.base) : m);
  }
  if (i === plan.totalStep && plan.newLast !== plan.lastRow) {
    t = t.replace(TOTAL_ROWS, (m, a, n, b, a2, n2, c) => n ? a + mark(plan.newLast) + b : mark(plan.newLast) + c);
  }
  // the last row(s) of the pattern: work more (or fewer) rows to reach the new length
  const last = t.match(/^(\s*(?:rows?|rnds?|rounds?|r)\s*)(\d+)(?:(\s*(?:-|–|to)\s*)(\d+))?/i);
  if (last && plan.totalStep < 0 && plan.lastRow && plan.newLast !== plan.lastRow && +(last[4] || last[2]) === plan.lastRow) {
    const s = +last[2];
    if (last[4] && plan.newLast > s) t = t.replace(last[0], last[1] + s + last[3] + mark(plan.newLast));
    note += ' ' + mark(plan.newLast > plan.lastRow
      ? `→ For ${plan.name}: keep repeating the pattern until about row ${plan.newLast} (about ${plan.l} in long).`
      : `→ For ${plan.name}: stop at about row ${plan.newLast}, when it measures about ${plan.l} in.`);
  }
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
  return t + note;
}

/* ---------- The card on a blanket pattern's page ---------- */
function blanketCardHtml(p, steps) {
  const cur = currentSize(p, steps);
  const sel = (p.resize && p.resize.size) || 'orig';
  const named = cur && nearestSize(cur.w, cur.l);
  const plan = resizePlan(p, steps);
  const fmt = n => (Math.round(n * 10) / 10).toString();
  const multi = multiSizes(p, steps);
  let html = `<div class="card" id="sizecard">`;
  if (multi) {
    html += pickHtml(p, multi) + `<p class="small muted">Or resize to a standard size:</p>`;
  } else html += `<b>🛏️ Blanket size</b>`;
  if (plan && plan.pickOnly) return html + '</div>';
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
      <li>${plan.fromSts ? `Stitches across: <b>${plan.newCh}</b> instead of ${plan.base}. Start with a chain of about <b>ch ${plan.startCh}</b>.`
        : plan.base ? `Starting chain: <b>ch ${plan.newCh}</b> instead of ch ${plan.base}${plan.N ? ` (kept to the multiple of ${plan.N}${plan.M ? ' + ' + plan.M : ''})` : ''}`
        : `Couldn't find the starting chain. Multiply yours by about <b>${fmt(plan.wr)}</b>.`}</li>
      ${plan.lastRow ? `<li>Length: about <b>${plan.newLast} rows</b> instead of ${plan.lastRow}. Where to stop is highlighted in the steps.</li>` : ''}
      <li>Changes in the steps are <span class="rs">highlighted</span>.</li>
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
  } else if (b.dataset.sz.startsWith('pick:')) {
    r.pick = +b.dataset.sz.slice(5);
    if (r.pick >= 0) r.size = 'orig';
  } else {
    r.size = b.dataset.sz;
    if (r.size !== 'orig') r.pick = -1;
  }
  V.p.resize = r;
  renderPattern();
  const { error } = await sb.from('crochet_patterns').update({ resize: r }).eq('id', V.p.id);
  if (error) toast('Size not saved: ' + error.message);
}
