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

// ---- wave 2 tables (only when the rows carry the wave 2 fields) ----
const w2 = rows.filter((r) => r.process);
if (w2.length) {
	const m2 = [
		['pass all runs', null], ['success runs', null], ['tokens per success', (r) => r.process.tokens_per_success], ['first object at call', (r) => r.process.first_object],
		['refused', (r) => r.process.refused], ['wrong tool', (r) => r.process.wrong_tool], ['retries', (r) => r.process.retries],
		['s per model call', (r) => r.process.per_call_s], ['tok/s', (r) => r.process.tok_per_s], ['peak context', (r) => r.process.peak_context], ['API price eq. USD', (r) => r.process.price_usd]
	];
	console.log('\nProcess (median (lowest - highest)); pass all runs = every run at full marks\n');
	console.log('| task | level | ' + m2.map((m) => m[0]).join(' | ') + ' |');
	console.log('|---|---|' + m2.map(() => '---').join('|') + '|');
	for (const b of [...new Set(w2.map((r) => r.build))]) {
		const rs = w2.filter((r) => r.build === b);
		const ok = rs.filter((r) => r.process.success).length;
		console.log(`| ${b}${rs[0].heldout ? ' (held out)' : ''} | ${rs[0].level} | ${ok === rs.length ? 'yes' : 'no'} | ${ok}/${rs.length} | ` + m2.slice(2).map((m) => cell(rs.map(m[1]).map((v) => (v == null ? NaN : v)).filter((v) => typeof v === 'number' && !Number.isNaN(v)))).join(' | ') + ' |');
	}
	console.log('\nBy difficulty (share of runs at full marks, median score share)\n');
	console.log('| level | runs | full marks | median score share |');
	console.log('|---|---|---|---|');
	for (const lv of ['easy', 'medium', 'hard']) {
		const rs = w2.filter((r) => r.level === lv);
		if (rs.length) console.log(`| ${lv} | ${rs.length} | ${rs.filter((r) => r.process.success).length} | ${Math.round(median(rs.map((r) => r.score / r.of)) * 100)} % |`);
	}
	const held = w2.filter((r) => r.heldout);
	if (held.length) console.log(`\nHeld-out tasks: ${held.length} runs, ${held.filter((r) => r.process.success).length} at full marks (never used to tune prompts).`);
	const q = w2.filter((r) => r.quality);
	if (q.length) {
		console.log('\nScene quality (median objects / triangles / materials / draw calls; runs with each flag)\n');
		console.log('| task | objects | triangles | materials | draw calls | flagged |');
		console.log('|---|---|---|---|---|---|');
		for (const b of [...new Set(q.map((r) => r.build))]) {
			const rs = q.filter((r) => r.build === b);
			const fl = {};
			for (const r of rs) for (const f of r.quality.flagged || []) fl[f] = (fl[f] || 0) + 1;
			console.log(`| ${b} | ${cell(rs.map((r) => r.quality.objects))} | ${cell(rs.map((r) => r.quality.triangles))} | ${cell(rs.map((r) => r.quality.materials))} | ${cell(rs.map((r) => r.quality.draw_calls))} | ${Object.entries(fl).map(([k, n]) => `${k} ${n}/${rs.length}`).join(', ') || '-'} |`);
		}
	}
	const ps = w2.filter((r) => r.play_smoke);
	if (ps.length) console.log(`\nPlay smoke: ${ps.filter((r) => r.play_smoke.ok).length} of ${ps.length} runs started Play and ran 3 s without a page error.`);
	console.log(`\nSeed ${w2[0].seed} (${w2[0].order} order)${w2[0].temperature != null ? ', temperature ' + w2[0].temperature : ''}.`);
}
