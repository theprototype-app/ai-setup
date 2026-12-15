#!/usr/bin/env node
// errors.cjs <out-dir> [<out-dir> ...] [--top 15]: the tool calls that answered with an error, from each run's calls.jsonl,
// grouped by tool, the argument keys sent and the first words of the error. Shows which tool and argument a model gets
// wrong most (input for the tools' own descriptions). Runs made before calls.jsonl existed are skipped.
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const ti = args.indexOf('--top');
const top = ti >= 0 ? Number(args.splice(ti, 2)[1]) : 15;
const groups = new Map();
let calls = 0, bad = 0, runs = 0;
/** the first words of an error, with uuids, numbers and quoted names taken out, so the same mistake groups together */
const shape = (e) => String(e).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<uuid>').replace(/"[^"]{0,60}"/g, '"…"').replace(/\d+(\.\d+)?/g, 'N').split(/[.:;(]/)[0].slice(0, 90).trim();
for (const out of args) {
	for (const name of fs.existsSync(out) ? fs.readdirSync(out).sort() : []) {
		const file = path.join(out, name, 'calls.jsonl');
		if (!fs.existsSync(file)) continue;
		runs++;
		for (const line of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
			let c;
			try { c = JSON.parse(line); } catch { continue; }
			calls++;
			if (!c.error) continue;
			bad++;
			const keys = Object.keys(c.args || {}).sort().join(',') || '(none)';
			const k = `${c.name} | ${keys} | ${shape(c.error)}`;
			const g = groups.get(k) || { n: 0, runs: new Set(), example: c.error };
			g.n++;
			g.runs.add(path.basename(out) + '/' + name);
			groups.set(k, g);
		}
	}
}
console.log(`${runs} runs, ${calls} tool calls, ${bad} answered with an error (${calls ? Math.round((bad / calls) * 1000) / 10 : 0} %)\n`);
console.log('| calls | runs | tool | argument keys sent | error (first words) |');
console.log('|---|---|---|---|---|');
for (const [k, g] of [...groups.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, top)) {
	const [tool, keys, err] = k.split(' | ');
	console.log(`| ${g.n} | ${g.runs.size} | ${tool} | ${keys} | ${err.replace(/\|/g, '/')} |`);
}
