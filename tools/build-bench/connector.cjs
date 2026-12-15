#!/usr/bin/env node
// connector.cjs <core-dir> --site <https://...> --agent-dir <folder> [--label <text>] [--model sonnet] [--effort medium]
//               [--agent-args "<claude arguments>"] [--server <text>] [--set build|edit|commands|village|heldout] [--builds game,logic,prop | task ids of the set] [--runs 3] [--out <dir>]
//               [--join-min 10] [--max-prompts 3] [--turn-min 15] [--no-join 1] [--agent none]
// The same fixed build set (builds.cjs), built through the app's CONNECTOR instead of its own assistant:
//   the agent  = a fresh interactive Claude Code session per build (window.cjs), whose only connector is the app's;
//   the tokens = that session's transcript (transcript.cjs);
//   the score  = the unchanged checklist, read by a second page that JOINS the session the connector builds in.
// The session to join is read from the environment (TP_BENCH_SESSION, or an invite link in TP_BENCH_INVITE) and nowhere else: it is never an argument,
// never printed, and it is cut out of everything this script writes. The person hosting lets the page in (once).
// <core-dir> is only used for its browser helpers (tests/e2e/helpers.cjs).
const fs = require('fs');
const path = require('path');
const BUILD_SET = require('./builds.cjs');
const { SETS, prepare } = require('./sets.cjs');
const { levelOf } = require('./tags.cjs');
// --set edit|commands|village|heldout: a short task set of sets.cjs on its fixed start scene (default: the build set);
// --builds then names the tasks to run (a few per set). Checks that read the call log use the agent window's transcript;
// play and selection state live in the person's tab, so those two tasks are not scored here.
const SET = (process.argv.includes('--set') && process.argv[process.argv.indexOf('--set') + 1]) || 'build';
if (SET !== 'build' && !SETS[SET]) { console.error('unknown --set ' + SET); process.exit(64); }
const SET_VERSION = SET === 'build' ? BUILD_SET.SET_VERSION : SETS[SET].SET_VERSION;
const BUILDS = SET === 'build' ? BUILD_SET.BUILDS : SETS[SET].TASKS.map((t) => ({ ...t, setup: SETS[SET].START }));
const { dumpScene } = require('./scene.cjs');
const { runWindow } = require('./window.cjs');
const { readTranscript } = require('./transcript.cjs');

const argv = process.argv.slice(2);
const core = argv[0] && !argv[0].startsWith('--') ? path.resolve(argv.shift()) : null;
const opt = {};
for (let i = 0; i < argv.length; i += 2) opt[argv[i].replace(/^--/, '')] = argv[i + 1];
const JOIN = !opt['no-join'], AGENT = opt.agent !== 'none';
if (!opt.site || (JOIN && !core) || (AGENT && opt.agent !== 'external' && !opt['agent-dir'])) { console.error('usage: connector.cjs <core-dir> --site <https://...> --agent-dir <folder> [--label t] [--builds a,b] [--runs 3] [--out dir]'); process.exit(64); }
// TP_BENCH_INVITE = an invite link of that session (…#<host>&invite=<token>): the page joins with it and the host is
// not asked. It names the session too, so TP_BENCH_SESSION is not needed beside it.
const INVITE_HASH = ((process.env.TP_BENCH_INVITE || '').trim().split('#')[1] || '').trim();
const INVITE_TOKEN = (/(?:^|&)invite=([^&~]*)/i.exec(INVITE_HASH) || [])[1] || '';
const SESSION = ((process.env.TP_BENCH_SESSION || '').trim() || (INVITE_TOKEN ? INVITE_HASH.split(/[&~]/)[0] : '')).toLowerCase();
delete process.env.TP_BENCH_SESSION; // not inherited by the browser helpers or the agent window
delete process.env.TP_BENCH_INVITE;
if (JOIN && AGENT && !SESSION) { console.error('TP_BENCH_SESSION or TP_BENCH_INVITE is not set (the session the connector builds in; environment only)'); process.exit(64); }
const runs = Number(opt.runs || 3), maxPrompts = Number(opt['max-prompts'] || 3), turnMs = Number(opt['turn-min'] || 15) * 60000;
const wanted = (opt.builds || BUILDS.map((b) => b.id).join(',')).split(',');
const outDir = path.resolve(opt.out || 'build-bench-out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// part of the yardstick, like the build prompts: change it and PROMPT_VERSION goes up
const PROMPT_VERSION = 1;
const PREFACE = 'You are connected to the ThePrototype app through its connector, and the app is open with AI building switched on. Work only through that connector\'s tools: no files, no shell, no web, no sub-agents.\n\n';

let ownId = '';
/** nothing this script writes may hold the session or this page's own address */
const scrub = (text) => { let t = String(text); for (const id of [INVITE_HASH, INVITE_TOKEN, SESSION, ownId]) if (id) t = t.replace(new RegExp(id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<peer>'); return t; };

async function joinPage() {
	process.env.APP_URL = opt.site;
	// a deployed build: no report of our own test errors, no offers over the page
	process.env.E2E_NO_ERROR_REPORTS = '1';
	process.env.E2E_NO_PERF_OFFER = '1';
	const h = require(path.join(core, 'tests/e2e/helpers.cjs'));
	const browser = await h.launch();
	const quiet = console.log; console.log = () => {}; // the helpers print page ids
	let A;
	try { A = await h.setupPage(browser, 'bench-scorer', { context: { viewport: { width: 960, height: 540 } } }); } finally { console.log = quiet; }
	const page = A.page;
	const version = await page.evaluate(() => fetch('/version.json').then((r) => r.json()).catch(() => null));
	const info = { browser, page, version, joined: false };
	if (!SESSION) return info;
	ownId = await page.waitForFunction(() => { let p; window.__tp.test.v1.peers.subscribe((v) => (p = v))(); return p && p.peer && p.peer.open && p.peer.id ? p.peer.id : false; }, null, { timeout: 30000 }).then((r) => r.jsonValue());
	const open = () => page.evaluate((id) => new Promise((r) => window.__tp.test.v1.peers.subscribe((p) => r(Object.entries((p && p.connections) || {}).some(([k, c]) => k.toLowerCase() === id && c && c.open)))()), SESSION).catch(() => false);
	if (INVITE_TOKEN) {
		// the link, as a person pastes it into the address bar: the app takes the token out of the URL at once
		await page.evaluate((h) => void (location.hash = h), INVITE_HASH);
		console.log('JOIN-INVITE: dialled with the invite link');
		const end = Date.now() + 120000;
		while (Date.now() < end && !(await open())) await sleep(1000);
		if (!(await open())) throw new Error('the invite did not let the page in within 120 s (used up, expired or revoked?)');
		info.joined = true;
		console.log('JOINED');
		await sleep(8000);
		return info;
	}
	const field = page.locator('input[placeholder="Enter peer ID to connect"]');
	for (const until = Date.now() + 30000; Date.now() < until && !(await field.isVisible().catch(() => false)); await sleep(250)) {
		for (const sel of ['#connect-squeeze-dot', '#connect-join']) if (await page.locator(sel).isVisible().catch(() => false)) await page.locator(sel).click().catch(() => {});
	}
	await field.fill(SESSION);
	await page.getByRole('button', { name: 'Connect', exact: true }).click({ timeout: 60000 });
	console.log('JOIN-ASKED: the host device now shows a request for this page. Let it in with edit rights.');
	const until = Date.now() + Number(opt['join-min'] || 10) * 60000;
	while (Date.now() < until && !(await open())) await sleep(1000);
	if (!(await open())) throw new Error('the host did not let the page in within the wait');
	info.joined = true;
	console.log('JOINED');
	await sleep(8000);
	return info;
}

const count = (page) => page.evaluate(() => new Promise((r) => window.__tp.test.v1.objectsGroup.subscribe((g) => r(g ? g.children.filter((o) => !(o.userData && (o.userData.helper || o.userData.internal)) && !String(o.name || '').startsWith('__')).length : 0))()));
const tool = (page, name, args) => page.evaluate(([t, a]) => window.__tp.test.v1.aiTools.executeAiTool(t, a).catch((e) => ({ error: String(e) })), [name, args]);

/** an empty scene, as a person's page may make one; says what is left when it could not */
async function emptyScene(page) {
	// the app's full clear first (objects, flow graphs, HUD, game state, for every peer): clear_scene on 2.0 waits for
	// the person to allow it, and it never cleared the scene graph's nodes, so a row's nodes reached the next row's checks
	const full = await page.evaluate(() => { const s = window.__tp.test.v1.sceneSwitch; return s && s.clearSceneEverything ? s.clearSceneEverything().then(() => true, () => false) : false; }).catch(() => false);
	if (!full) await tool(page, 'clear_scene', {});
	await sleep(2500);
	let left = await count(page);
	if (left) {
		const list = await page.evaluate(() => new Promise((r) => window.__tp.test.v1.objectsGroup.subscribe((g) => r(g.children.filter((o) => !(o.userData && (o.userData.helper || o.userData.internal)) && !String(o.name || '').startsWith('__')).map((o) => o.uuid)))()));
		for (let i = 0; i < list.length; i += 8) await tool(page, 'delete_objects', { uuids: list.slice(i, i + 8) });
		await sleep(2500);
		left = await count(page);
	}
	return left;
}

async function oneBuild(S, build, run) {
	const name = `${build.id}-r${run}`;
	const dir = path.join(outDir, name);
	fs.mkdirSync(dir, { recursive: true });
	const notes = [];
	let start = null;
	if (S) {
		const left = await emptyScene(S.page);
		if (left) notes.push(`scene not empty before the build: ${left} object(s) left`);
		// a setup argument { $name } / { $names } / { $path } / { $paths } is the uuid(s) of those names, looked up in the page (as bench.cjs does)
		// extraSetup (a task's earlier assistant steps, e.g. the mistakes an undo task takes back) runs as the app's own
		// assistant does: its history lane, one 'AI: ' step per call, so history and undo see them
		for (const [t, a, asAssistant] of [...build.setup.map(([t, a]) => [t, a, false]), ...(build.extraSetup || []).map(([t, a]) => [t, a, true])]) {
			const r = await S.page.evaluate(async ([t, a, asAssistant]) => {
				const v1 = window.__tp.test.v1;
				const group = await new Promise((res) => v1.objectsGroup.subscribe((v) => res(v))());
				const uuidOf = (n) => { let f = null; group.traverse((o) => { if (!f && o.name === n) f = o.uuid; }); return f; };
				const pathOf = (p) => { let o = group; for (const n of String(p).split('/')) o = o && o.children.find((c) => c.name === n); return o ? o.uuid : null; };
				const fill = (v) => (Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? (v.$name ? uuidOf(v.$name) : v.$names ? v.$names.map(uuidOf) : v.$path ? pathOf(v.$path) : v.$paths ? v.$paths.map(pathOf) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))) : v);
				if (!asAssistant) return v1.aiTools.executeAiTool(t, fill(a)).catch((e) => ({ error: String(e) }));
				const H = v1.history, W = H.ASSISTANT_WRITER;
				H.openHistoryLane(W);
				try {
					return await H.writerTurn(W, async () => {
						const mine = H.enterHistoryLane(W);
						try { return await v1.aiTools.executeAiTool(t, fill(a), { person: true }); } finally { if (mine) H.leaveHistoryLane(W); }
					}, { onWait() {}, busy: () => ({ error: 'busy' }) });
				} finally { await H.writerTurn(W, () => H.closeHistoryLane(W, 'AI: ' + t), { force: true }); }
			}, [t, a, asAssistant]);
			if (r && r.error) notes.push('setup ' + t + ': ' + scrub(JSON.stringify(r.error)).slice(0, 200));
		}
		await sleep(3000);
		if (SET !== 'build') start = prepare(await S.page.evaluate(dumpScene));
	}
	let win = null, used = null;
	if (AGENT && opt.agent === 'external') {
		// the agent is a window that is already open (a person's own interactive one): it reads prompt.txt, builds through
		// its connector and writes agent-done (one word, DONE when it finished the build); its tokens are the part of its
		// transcript between the two times
		fs.rmSync(path.join(dir, 'agent-done'), { force: true });
		fs.writeFileSync(path.join(dir, 'prompt.txt'), PREFACE + build.prompt);
		const since = new Date().toISOString();
		console.log(`AGENT-READY ${name} ${path.join(dir, 'prompt.txt')}`);
		const until0 = Date.now() + turnMs * maxPrompts;
		while (!fs.existsSync(path.join(dir, 'agent-done')) && Date.now() < until0) await sleep(1000);
		const done = fs.existsSync(path.join(dir, 'agent-done'));
		const word = done ? fs.readFileSync(path.join(dir, 'agent-done'), 'utf8') : '';
		win = { prompts: 1, said_done: /\bDONE\b/.test(word), timed_out: !done };
		if (!done) notes.push('agent window: no agent-done file in time');
		await sleep(3000); // the window's last lines reach its transcript
		if (opt.transcript) { used = readTranscript(path.resolve(opt.transcript), { server: opt.server, since, until: new Date().toISOString() }); notes.push('agent = an open interactive window: every call carries that window\'s own earlier context'); }
		console.log(`AGENT-END ${name}`);
	} else if (AGENT) {
		const extra = (opt['agent-args'] || '--tools ToolSearch').split(' ').filter(Boolean);
		win = await runWindow({ dir: path.resolve(opt['agent-dir']), prompt: PREFACE + build.prompt, model: opt.model || 'sonnet', effort: opt.effort || 'medium', args: extra, maxPrompts, turnMs, name: 'bench-' + build.id, log: console.log });
		if (win.problem) notes.push('agent window: ' + win.problem);
		if (win.transcript) used = readTranscript(win.transcript, { server: opt.server });
	}
	let checks = [], dump = null;
	if (S) {
		await sleep(4000);
		dump = await S.page.evaluate(dumpScene);
		prepare(dump);
		if (SET !== 'build') { dump.calls = (used && used.calls) || []; dump.modesSeen = []; dump.offered = []; dump.start = start; dump.selection = []; }
		checks = SET === 'build' ? build.check(dump) : build.check(dump, start);
		await S.page.locator('canvas').first().screenshot({ path: path.join(dir, 'screen.png') }).catch(() => {});
		fs.writeFileSync(path.join(dir, 'scene.json'), scrub(JSON.stringify(dump, null, 1)));
	}
	const u = used || {};
	const row = {
		set: SET_VERSION, set_name: SET, level: levelOf(SET, build.id), mode: 'connector', reference: true, prompt_version: PROMPT_VERSION, build: build.id, run, label: opt.label || '', site: opt.site,
		model: (u.models || [opt.model || 'sonnet']).join('+'), effort: (u.effort || []).join('+'), claude_code: u.claude_code || '',
		app: S && S.version ? { version: S.version.version, tag: 'v' + S.version.version, sha: String(S.version.commit || S.version.sha || '').slice(0, 9) } : { version: '', tag: opt.label || '?', sha: '' },
		when: new Date().toISOString(), wall_s: u.wall_s || 0, prompts: win ? win.prompts : 0, said_done: !!(win && win.said_done), timed_out: !!(win && win.timed_out),
		model_calls: u.model_calls || 0, tool_calls: u.tool_calls || 0, other_tool_calls: u.other_tool_calls || 0, tools: u.tools || [],
		tokens_in: u.tokens_in || 0, tokens_in_cached: u.tokens_in_cached || 0, tokens_cache_write: u.tokens_cache_write || 0, tokens_out: u.tokens_out || 0,
		errors: { http: 0, network: 0, tool: u.tool_errors || 0, chat: 0 },
		scored: !!S, score: S ? checks.filter((c) => c.ok).length : null, of: S ? checks.length : null, checks, notes
	};
	fs.writeFileSync(path.join(dir, 'result.json'), scrub(JSON.stringify(row, null, 1)));
	fs.appendFileSync(path.join(outDir, 'results.jsonl'), scrub(JSON.stringify(row)) + '\n');
	console.log(`ROW ${name} score ${S ? row.score + '/' + row.of : 'not scored'} wall ${row.wall_s}s calls ${row.model_calls} tools ${row.tool_calls} in ${row.tokens_in} out ${row.tokens_out} tool errors ${row.errors.tool} done ${row.said_done}`);
	for (const c of checks) console.log(`  ${c.ok ? 'yes' : 'NO '} ${c.id}: ${scrub(c.why)}`);
	for (const n of notes) console.log('  note: ' + n);
	return row;
}

(async () => {
	if (process.env.BUILD_BENCH_REMOTE_ONLY && JOIN && !process.env.E2E_SLOT_REMOTE) { console.log('LOCAL-SLOT-REFUSED'); process.exit(97); }
	fs.mkdirSync(outDir, { recursive: true });
	console.log(`build bench (connector): set v${SET_VERSION}, prompt v${PROMPT_VERSION}, site ${opt.site}, ${runs} run(s) of ${wanted.join(', ')}${JOIN ? '' : ', NOT scored (no join)'}`);
	const S = JOIN ? await joinPage() : null;
	if (S) console.log(`scorer page: app ${S.version ? S.version.version : '?'}${S.joined ? ', joined' : ', NOT joined (its own empty session)'}`);
	let bad = 0;
	for (let run = 1; run <= runs; run++) {
		for (const build of BUILDS.filter((b) => wanted.includes(b.id))) {
			try { await oneBuild(S, build, run); } catch (e) { bad++; console.log(`ROW-FAILED ${build.id}-r${run}: ${scrub(String(e && e.message ? e.message : e).split('\n')[0])}`); }
		}
	}
	if (S) { await emptyScene(S.page).catch(() => {}); await S.browser.close().catch(() => {}); }
	process.exit(bad ? 3 : 0);
})().catch((e) => { console.error('SCRIPT FAILED: ' + scrub(e && e.stack ? e.stack : e)); process.exit(2); });
