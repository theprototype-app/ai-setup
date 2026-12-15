#!/usr/bin/env node
// rescore.cjs <out-dir>: score the saved scene.json (build set, or the edit / commands / village sets) of every run again (after a checklist fix; no model is called).
// Rewrites each result.json and results.jsonl in place; the measured numbers are kept as they were.
const fs = require('fs');
const path = require('path');
const { BUILDS, prepare } = require('./builds.cjs');
const { SETS } = require('./sets.cjs');
const out = path.resolve(process.argv[2] || 'build-bench-out');
const rows = [];
for (const name of fs.readdirSync(out).sort()) {
	const dir = path.join(out, name);
	if (!fs.existsSync(path.join(dir, 'scene.json')) || !fs.existsSync(path.join(dir, 'result.json'))) continue;
	const row = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8'));
	const set = row.set_name && row.set_name !== 'build' ? SETS[row.set_name] : null;
	const build = (set ? set.TASKS : BUILDS).find((b) => b.id === row.build);
	if (!build) continue;
	const dump = prepare(JSON.parse(fs.readFileSync(path.join(dir, 'scene.json'), 'utf8')));
	// the task sets keep the start scene in the dump, beside the end state
	const checks = set ? build.check(dump, dump.start) : build.check(dump);
	const was = row.score;
	Object.assign(row, { score: checks.filter((c) => c.ok).length, of: checks.length, checks });
	fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(row, null, 1));
	rows.push(row);
	console.log(`${name}: ${was} -> ${row.score}/${row.of}` + checks.filter((c) => !c.ok).map((c) => `\n  NO  ${c.id}: ${c.why}`).join(''));
}
rows.sort((a, b) => a.when.localeCompare(b.when));
fs.writeFileSync(path.join(out, 'results.jsonl'), rows.map((r) => JSON.stringify(r) + '\n').join(''));
