#!/usr/bin/env node
// summarize.cjs <out-dir | results.jsonl> [--label <text>]: build x metric, median and spread (lowest - highest).
const fs = require('fs');
const path = require('path');
let file = process.argv[2] || 'build-bench-out';
if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'results.jsonl');
const li = process.argv.indexOf('--label');
const label = li > 0 ? process.argv[li + 1] : null;
const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => label == null || r.label === label);
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const fmt = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : String(Math.round(n * 10) / 10));
const cell = (a) => (a.length ? `${fmt(median(a))} (${fmt(Math.min(...a))} - ${fmt(Math.max(...a))})` : '-');
const metrics = [
	['score', (r) => r.score], ['wall s', (r) => r.wall_s], ['model calls', (r) => r.model_calls], ['tool calls', (r) => r.tool_calls],
	['tokens in', (r) => r.tokens_in], ['tokens out', (r) => r.tokens_out], ['errors', (r) => r.errors.http + r.errors.network + r.errors.tool + r.errors.chat],
	['cost', (r) => r.cost]
];
const builds = [...new Set(rows.map((r) => r.build))];
const first = rows[0] || {};
console.log(`set v${first.set}, app ${first.app ? first.app.tag : '?'}, model ${first.model}, rows ${rows.length}; cells: median (lowest - highest)\n`);
console.log('| build | runs | ' + metrics.map((m) => m[0]).join(' | ') + ' |');
console.log('|---|---|' + metrics.map(() => '---').join('|') + '|');
for (const b of builds) {
	const rs = rows.filter((r) => r.build === b);
	console.log(`| ${b} | ${rs.length} | ` + metrics.map((m) => cell(rs.map(m[1]).filter((v) => typeof v === 'number'))).join(' | ') + ' |');
}
