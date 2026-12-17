#!/usr/bin/env node
// report-wave2.cjs <out-dir>...: merge the cells of several wave2.sh out dirs into markdown tables (one per set).
// A cell is model x app x task; runs from every out dir are pooled.
const fs = require('fs');
const path = require('path');

const rows = [];
// --answered-only: leave out runs where the model never answered (0 model calls)
const answeredOnly = process.argv.includes('--answered-only');
for (const out of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
	for (const d of fs.readdirSync(out, { withFileTypes: true })) {
		if (!d.isDirectory()) continue;
		const cell = path.join(out, d.name);
		const file = path.join(cell, 'results.jsonl');
		if (!fs.existsSync(path.join(cell, 'done')) || !fs.existsSync(file)) continue;
		for (const line of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
			const r = JSON.parse(line);
			const q = path.join(cell, `${r.build}-r${r.run}`, 'quality.json');
			r.quality = fs.existsSync(q) ? JSON.parse(fs.readFileSync(q, 'utf8')) : null;
			if (!(answeredOnly && !r.model_calls)) rows.push(r);
		}
	}
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const num = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : String(Math.round(n * 10) / 10));
const spread = (a) => `${num(median(a))} (${num(Math.min(...a))}-${num(Math.max(...a))})`;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const uniq = (a) => [...new Set(a)];

const models = uniq(rows.map((r) => r.model)).sort().reverse();
const apps = uniq(rows.map((r) => r.label)).sort();
const cols = models.flatMap((m) => apps.map((a) => ({ m, a })));
const head = (first) => `| ${first} | ${cols.map((c) => `${c.m} ${c.a}`).join(' | ')} |\n|---|${cols.map(() => '---').join('|')}|`;
const row = (name, f) => `| ${name} | ${cols.map(f).join(' | ')} |`;

function totals(sel) {
	const of = (c) => sel.filter((r) => r.model === c.m && r.label === c.a);
	const byTask = (c, f) => uniq(of(c).map((r) => r.build)).map((t) => f(of(c).filter((r) => r.build === t)));
	const full = (r) => r.score === r.of;
	return [
		row('**sum of task medians**', (c) => `${num(sum(byTask(c, (x) => median(x.map((r) => r.score)))))}/${sum(byTask(c, (x) => x[0].of))}`),
		row('**runs at full marks**', (c) => `${of(c).filter(full).length}/${of(c).length}`),
		row('**tasks passed in every run**', (c) => `${byTask(c, (x) => x.every(full)).filter(Boolean).length}/${byTask(c, () => 1).length}`),
		row('**tool calls (all runs)**', (c) => String(sum(of(c).map((r) => r.tool_calls)))),
		row('**tool errors (all runs)**', (c) => String(sum(of(c).map((r) => r.errors.tool)))),
		row('**median wall s per run**', (c) => num(median(of(c).map((r) => r.wall_s)))),
		row('**median tokens in / out per run**', (c) => `${num(median(of(c).map((r) => r.tokens_in)))} / ${num(median(of(c).map((r) => r.tokens_out)))}`),
		row('**tokens per success**', (c) => { const s = of(c).filter(full).length; return s ? num(sum(of(c).map((r) => r.tokens_in + r.tokens_out)) / s) : '-'; }),
		row('**runs stopped by time limit**', (c) => String(of(c).filter((r) => r.timed_out).length))
	];
}

for (const set of uniq(rows.map((r) => r.set_name)).sort()) {
	const sel = rows.filter((r) => r.set_name === set);
	console.log(`\n## ${set[0].toUpperCase() + set.slice(1)} set\n\n${head('task')}`);
	for (const task of uniq(sel.map((r) => r.build)).sort()) {
		console.log(row(task, (c) => {
			const x = sel.filter((r) => r.model === c.m && r.label === c.a && r.build === task);
			return x.length ? `${num(median(x.map((r) => r.score)))}/${x[0].of} (${num(Math.min(...x.map((r) => r.score)))}-${num(Math.max(...x.map((r) => r.score)))})` : '-';
		}));
	}
	console.log(totals(sel).join('\n'));
}

console.log(`\n## All sets\n\n${head('total')}`);
console.log(totals(rows.map((r) => ({ ...r, build: `${r.set_name}/${r.build}` }))).join('\n'));

// Scene-quality flags: share of runs that raised each flag.
const flags = uniq(rows.flatMap((r) => (r.quality ? r.quality.flags.map((f) => f.id) : [])));
console.log(`\n## Scene quality: runs that raised a flag\n\n${head('flag')}`);
for (const id of flags) {
	console.log(row(id, (c) => {
		const x = rows.filter((r) => r.model === c.m && r.label === c.a && r.quality);
		return `${x.filter((r) => r.quality.flags.some((f) => f.id === id && !f.ok)).length}/${x.length}`;
	}));
}
console.log(`\n## Runs with no answer\n\n${head('runs')}`);
const of = (c) => rows.filter((r) => r.model === c.m && r.label === c.a);
console.log(row('the model never answered', (c) => `${of(c).filter((r) => !r.model_calls).length}/${of(c).length}`));
console.log(row('a later request was dropped', (c) => `${of(c).filter((r) => r.model_calls && r.errors.network).length}/${of(c).length}`));
console.log(row('a request was rejected (HTTP)', (c) => `${of(c).filter((r) => r.errors.http).length}/${of(c).length}`));
console.log(`\nRuns read: ${rows.length}.`);
