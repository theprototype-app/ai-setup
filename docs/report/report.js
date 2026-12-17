const $ = id => document.getElementById(id);
const idx = await (await fetch('../compare/data/index.json')).json();
const ref = await (await fetch('reference.json')).json();
const VERS = idx.versions, SETS = ['build', 'village', 'edit', 'commands', 'heldout'];
const MODELS = [...new Set(idx.cases.map(c => c.model))].sort();
const COL = ['#338ced', '#e76624', '#00a888'];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const k = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n));

const points = [];
for (const [mi, m] of MODELS.entries()) for (const v of VERS) for (const set of SETS) {
  const e = idx.cases.filter(c => c.model === m && c.set === set && c.v[v]).map(c => c.v[v]);
  if (!e.length) continue;
  const runs = e.reduce((a, x) => a + x.runs, 0), full = e.reduce((a, x) => a + x.agg.full, 0);
  points.push({ mi, m, v, set, runs, full, share: full / runs, tokens: med(e.map(x => x.agg.tokens)), wall: med(e.map(x => x.agg.wall_s)) });
}

const mark = (x, y, p, r = 5) => p.v === VERS[0]
  ? `<circle cx="${x}" cy="${y}" r="${r}" fill="#191919" stroke="${COL[p.mi]}" stroke-width="2.5"/>`
  : `<circle cx="${x}" cy="${y}" r="${r + 1}" fill="${COL[p.mi]}" stroke="#191919" stroke-width="2"/>`;
function chart(el, key, label, fmt) {
  const W = 520, H = 330, L = 44, R = 14, T = 10, B = 38;
  const lx = points.map(p => Math.log10(p[key])), lo = Math.min(...lx) - 0.08, hi = Math.max(...lx) + 0.08;
  const X = v => L + (Math.log10(v) - lo) / (hi - lo) * (W - L - R);
  const ymin = Math.floor(Math.min(...points.map(p => p.share)) * 4) / 4;
  const Y = v => T + (1 - (v - ymin) / (1 - ymin)) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">`;
  for (let y = ymin; y <= 1.001; y += 0.25) s += `<line x1="${L}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}" stroke="#333"/><text x="${L - 6}" y="${Y(y) + 4}" text-anchor="end">${Math.round(y * 100)}%</text>`;
  for (let d = Math.floor(lo); d <= hi; d++) for (const f of [1, 2, 5]) { const t = f * 10 ** d; if (Math.log10(t) >= lo && Math.log10(t) <= hi) s += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${H - B}" stroke="#2a2a2a"/><text x="${X(t)}" y="${H - B + 15}" text-anchor="middle">${fmt(t)}</text>`; }
  s += `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${label} (log scale)</text>`;
  points.forEach((p, i) => { s += `<g data-i="${i}">${mark(X(p[key]), Y(p.share), p)}<circle cx="${X(p[key])}" cy="${Y(p.share)}" r="12" fill="transparent"/></g>`; });
  $(el).innerHTML = s + '</svg>';
}
chart('ctok', 'tokens', 'median tokens per run', k);
chart('ctime', 'wall', 'median seconds per run', t => t + ' s');
$('legend').innerHTML = MODELS.map((m, mi) => `<span><svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="6" fill="${COL[mi]}"/></svg>${esc(m)}</span>`).join('') +
  `<span><svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="5" fill="none" stroke="#9c9c9c" stroke-width="2"/></svg>${VERS[0]} (ring)</span><span><svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="6" fill="#9c9c9c"/></svg>${VERS[1]} (filled)</span>`;
for (const el of ['ctok', 'ctime']) {
  $(el).onpointermove = e => {
    const g = e.target.closest('g[data-i]'), tip = $('tip');
    if (!g) { tip.style.display = 'none'; return; }
    const p = points[g.dataset.i];
    tip.textContent = `${p.m}, ${p.v}\n${p.set}: ${p.full} of ${p.runs} runs at full marks\n${k(p.tokens)} tokens, ${p.wall} s (median)`;
    tip.style.display = 'block'; tip.style.left = Math.min(e.clientX + 12, innerWidth - 260) + 'px'; tip.style.top = e.clientY + 12 + 'px';
  };
  $(el).onpointerleave = () => { $('tip').style.display = 'none'; };
}

const head = `<tr><th>Set</th>${MODELS.map(m => `<th colspan="2">${esc(m)}</th>`).join('')}</tr><tr><th></th>${MODELS.map(() => VERS.map(v => `<th>${v}</th>`).join('')).join('')}</tr>`;
$('sum').innerHTML = head + [...SETS, 'all'].map(set => `<tr><th>${set}</th>` + MODELS.map((m, mi) => VERS.map(v => {
  const p = points.filter(x => x.mi === mi && x.v === v && (set === 'all' || x.set === set));
  if (!p.length) return '<td>-</td>';
  const full = p.reduce((a, x) => a + x.full, 0), runs = p.reduce((a, x) => a + x.runs, 0);
  return `<td>${full}/${runs}${set === 'all' ? '' : `<small>${k(p[0].tokens)} tok, ${p[0].wall} s</small>`}</td>`;
}).join('')).join('') + '</tr>').join('');

let g = `<tr><th rowspan="2">Task</th>${MODELS.map(m => `<th colspan="2">${esc(m)}</th>`).join('')}<th>reference</th></tr><tr>${MODELS.map(() => VERS.map(v => `<th>${v}</th>`).join('')).join('')}<th>Claude, 2.0.0-next</th></tr>`;
const tasks = [...new Set(idx.cases.map(c => c.set + '/' + c.task))].sort((a, b) => SETS.indexOf(a.split('/')[0]) - SETS.indexOf(b.split('/')[0]) || a.localeCompare(b));
let last = '';
for (const t of tasks) {
  const [set, task] = t.split('/');
  if (set !== last) { last = set; g += `<tr class="set"><th colspan="${MODELS.length * 2 + 2}">${set}</th></tr>`; }
  const level = idx.cases.find(c => c.set === set && c.task === task).level;
  g += `<tr><td>${task}<small>${level || ''}</small></td>`;
  for (const m of MODELS) {
    const c = idx.cases.find(x => x.model === m && x.set === set && x.task === task);
    for (const v of VERS) {
      const e = c && c.v[v];
      if (!e) { g += '<td>-</td>'; continue; }
      const a = e.agg;
      g += `<td><a href="../compare/#${c.key}">${a.full}/${e.runs} full</a><small>${a.med}/${e.of} (${a.lo}-${a.hi})</small><small>${a.wall_s} s, ${k(a.tokens)} tok, ${a.model_calls} calls${a.errors ? ', ' + a.errors + ' err' : ''}</small></td>`;
    }
  }
  const r = ref[t];
  g += r ? `<td class="ref">${r.score}/${r.of}${r.note ? ' *' : ''}<small>${r.wall_s} s, 1 run</small></td>` : '<td class="ref">-</td>';
  g += '</tr>';
}
$('grid').innerHTML = g;
