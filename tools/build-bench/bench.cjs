#!/usr/bin/env node
// bench.cjs <core-dir> --model <id> [--preset anthropic|gemini|grok|custom] [--base-url <url>] [--key-file <file>]
//           [--builds game,logic,prop] [--runs 3] [--out <dir>] [--label <text>] [--no-think 1|system] [--max-prompts 3] [--turn-min 15]
//           [--price-in <per million tokens> --price-out <per million tokens>]
// WAVE 2 (rigor + extras): --seed <n> (random task order, logged; default from the clock) --order fixed (keep the listed order)
//           --warmup 1 (one throw-away call first, default on for custom servers; --warmup 0 off) --temperature <t> (put on every request)
//           --shots 1 (front/iso/top pictures, default on) --play-smoke 1 (Play 3 s after the checks, errors read) --quality 1 (default on)
//           --price-ref <name in prices.json> --model-file <gguf/safetensors> [--model-hash-full 1] [--llama-build <text>] [--model-note <text>]
//           --raw-dir <dir> (raw logs of every model request/answer, kept OUTSIDE the public repo; default off) [--set build|edit|commands|village] [--oracle 1] [--examples <file>]
// --set edit / commands: the short task sets of sets.cjs on a fixed start scene (default: the build set).
// --oracle 1: no model; each task runs its worked steps (sets.cjs ORACLE) to prove the checks score full marks.
// Runs the fixed build set (builds.cjs) through the app's own AI assistant on a dev server of <core-dir>
// (a checkout of theprototype-app/core at the tag you measure; APP_URL says where it is served).
// One fresh page per build. The key is read from --key-file (or BUILD_BENCH_KEY) in this process and put on the
// request on its way out: it never enters the page, a log, a result or a picture.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const BUILD_SET = require('./builds.cjs');
const { SETS, ORACLE } = require('./sets.cjs');
const { prepare } = BUILD_SET;
const { dumpScene } = require('./scene.cjs');
const { quality } = require('./quality.cjs');
const { shots, renderStats, playSmoke } = require('./capture.cjs');
const { processMetrics } = require('./process.cjs');
const { pinned } = require('./versions.cjs');
const { levelOf } = require('./tags.cjs');

const argv = process.argv.slice(2);
const core = argv[0] && !argv[0].startsWith('--') ? path.resolve(argv.shift()) : null;
const opt = {};
for (let i = 0; i < argv.length; i += 2) opt[argv[i].replace(/^--/, '')] = argv[i + 1];
if (!core || !opt.model) { console.error('usage: bench.cjs <core-dir> --model <id> [--preset anthropic] [--key-file f] [--builds a,b] [--runs 3] [--out dir]'); process.exit(64); }
// --no-think 1: ask the server to skip the thinking block (chat_template_kwargs, honoured by the mlx server);
// --no-think effort-low: for models with no off switch (GLM-5.3): chat_template_kwargs reasoning_effort low (no reasoning block seen);
// --no-think system: fallback, "/no_think" appended to the system message (not honoured by Qwen3.8 on mlx_lm)
function noThinkBody(req) {
	if ((!opt['no-think'] && opt.temperature == null) || req.method() !== 'POST' || !/\/chat\/completions(\?|$)/.test(req.url())) return null;
	try {
		const b = JSON.parse(req.postData() || '');
		if (opt.temperature != null) b.temperature = Number(opt.temperature);
		if (!opt['no-think']) return JSON.stringify(b);
		if (opt['no-think'] === 'system') {
			const m = (b.messages || []).find((x) => x.role === 'system' && typeof x.content === 'string');
			if (m) m.content += ' /no_think'; else (b.messages = b.messages || []).unshift({ role: 'system', content: '/no_think' });
		} else if (opt['no-think'] === 'effort-low') b.chat_template_kwargs = { ...(b.chat_template_kwargs || {}), reasoning_effort: 'low' };
		else b.chat_template_kwargs = { ...(b.chat_template_kwargs || {}), enable_thinking: false };
		return JSON.stringify(b);
	} catch { return null; }
}
const preset = opt.preset || (opt['base-url'] ? 'custom' : 'anthropic');
process.on('unhandledRejection', (e) => console.error('unhandled rejection (kept going):', String(e && e.message || e).split('\n')[0]));
const runs = Number(opt.runs || 3), maxPrompts = Number(opt['max-prompts'] || 3), turnMs = Number(opt['turn-min'] || 15) * 60000;
const SET = opt.set || 'build';
if (SET !== 'build' && !SETS[SET]) { console.error('unknown --set ' + SET + ' (build, ' + Object.keys(SETS).join(', ') + ')'); process.exit(64); }
const SET_VERSION = SET === 'build' ? BUILD_SET.SET_VERSION : SETS[SET].SET_VERSION;
const BUILDS = SET === 'build' ? BUILD_SET.BUILDS : SETS[SET].TASKS.map((t) => ({ ...t, setup: SETS[SET].START }));
const ORACLE_RUN = !!opt.oracle;
// --examples <file>: worked tool-call examples put before the first prompt (the extension runs; the plain sets run without)
const EXAMPLES = opt.examples ? fs.readFileSync(opt.examples, 'utf8').trim() + '\n\n' : '';
const wanted = (opt.builds || BUILDS.map((b) => b.id).join(',')).split(',');
const outDir = path.resolve(opt.out || 'build-bench-out');
const KEY = (opt['key-file'] ? fs.readFileSync(opt['key-file'], 'utf8') : process.env.BUILD_BENCH_KEY || '').trim();
const h = require(path.join(core, 'tests/e2e/helpers.cjs'));
const git = (...a) => { try { return execFileSync('git', ['-C', core, ...a], { encoding: 'utf8' }).trim(); } catch { return ''; } };
const app = { version: JSON.parse(fs.readFileSync(path.join(core, 'package.json'), 'utf8')).version, tag: git('describe', '--tags', '--always'), sha: git('rev-parse', '--short', 'HEAD') };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** token counts out of one model answer, a JSON body or a stream of "data:" lines, in either wire shape */
function usageOf(text) {
	const u = { in: 0, out: 0, cacheRead: 0, cacheWrite: 0, toolCalls: 0 };
	const take = (j) => {
		if (!j || typeof j !== 'object') return;
		const us = j.usage || (j.message && j.message.usage);
		if (us) {
			if (us.input_tokens != null) u.in = Math.max(u.in, us.input_tokens);
			if (us.cache_read_input_tokens != null) u.cacheRead = Math.max(u.cacheRead, us.cache_read_input_tokens);
			if (us.cache_creation_input_tokens != null) u.cacheWrite = Math.max(u.cacheWrite, us.cache_creation_input_tokens);
			if (us.output_tokens != null) u.out = Math.max(u.out, us.output_tokens);
			if (us.prompt_tokens != null) u.in = Math.max(u.in, us.prompt_tokens);
			if (us.completion_tokens != null) u.out = Math.max(u.out, us.completion_tokens);
			if (us.prompt_tokens_details && us.prompt_tokens_details.cached_tokens != null) u.cacheRead = Math.max(u.cacheRead, us.prompt_tokens_details.cached_tokens);
		}
		if (j.type === 'content_block_start' && j.content_block && j.content_block.type === 'tool_use') u.toolCalls++;
		for (const b of j.content || []) if (b && b.type === 'tool_use') u.toolCalls++;
		for (const c of j.choices || []) for (const t of (c.message || c.delta || {}).tool_calls || []) if (t && t.id) u.toolCalls++;
	};
	try { take(JSON.parse(text)); return u; } catch {}
	for (const line of text.split('\n')) {
		if (!line.startsWith('data:')) continue;
		try { take(JSON.parse(line.slice(5))); } catch {}
	}
	return u;
}

// wave 2 rigor: a logged seed for the task order, the pinned versions, one price entry for the API-equivalent column
const SEED = opt.seed != null ? Number(opt.seed) : Date.now() % 1e9;
const ORDER = opt.order === 'fixed' ? 'fixed' : 'shuffled';
let PINNED = null;
const PRICE = (() => { try { const t = JSON.parse(fs.readFileSync(path.join(__dirname, 'prices.json'), 'utf8')); return opt['price-ref'] ? t.models[opt['price-ref']] : null; } catch { return null; } })();
/** a small seeded shuffle (mulberry32): the same seed gives the same order in every run of a pair */
function shuffled(list, seed) {
	let a = seed >>> 0;
	const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
	const out = list.slice();
	for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
	return out;
}
/** one throw-away call so the model is loaded and its caches are warm before the first timed run */
async function warmUp() {
	const base = opt['base-url'];
	if (!base || opt.warmup === '0') return null;
	const t0 = Date.now();
	try {
		const headers = { 'content-type': 'application/json', ...(KEY ? { authorization: 'Bearer ' + KEY } : {}) };
		const body = { model: opt.model, messages: [{ role: 'user', content: 'Reply with the single word OK.' }], max_tokens: 16, ...(opt.temperature != null ? { temperature: Number(opt.temperature) } : {}), ...(opt['no-think'] && opt['no-think'] !== 'system' && opt['no-think'] !== 'effort-low' ? { chat_template_kwargs: { enable_thinking: false } } : {}) };
		const r = await fetch(base.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20 * 60000) });
		await r.text();
		return { status: r.status, s: Math.round((Date.now() - t0) / 100) / 10 };
	} catch (e) { return { error: String(e.message).split('\n')[0] }; }
}

async function oneBuild(browser, build, run) {
	const name = `${build.id}-r${run}`;
	const dir = path.join(outDir, name);
	fs.mkdirSync(dir, { recursive: true });
	const A = await h.setupPage(browser, name);
	const page = A.page;
	const net = { calls: 0, httpErrors: 0, failed: 0, in: 0, out: 0, cacheRead: 0, cacheWrite: 0, toolCalls: 0, statuses: [] };
	const pending = [];
	const starts = new Map();
	const modelCalls = [];
	let offered = null;
	let baseUrl = opt['base-url'] || '';
	// the key goes on here, outside the page
	const isModelCall = (req) => req.method() === 'POST' && baseUrl && req.url().startsWith(baseUrl) && /\/(messages|chat\/completions)(\?|$)/.test(req.url());
	const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
	await page.context().route((url) => !!baseUrl && url.href.startsWith(baseUrl), async (route) => {
		// a local server may send no CORS headers: answer the preflight here and add them to the answer
		if (opt['add-cors'] && route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
		if (!offered && route.request().method() === 'POST') { try { const b = JSON.parse(route.request().postData() || '{}'); if (Array.isArray(b.tools)) offered = b.tools.map((t) => t.name || (t.function && t.function.name)).filter(Boolean); } catch {} }
		const headers = { ...route.request().headers() };
		const post = noThinkBody(route.request());
		if (opt['add-cors']) {
			if (KEY) headers['authorization'] = 'Bearer ' + KEY;
			const res = await route.fetch({ headers, timeout: 0, ...(post ? { postData: post } : {}) });
			return route.fulfill({ response: res, headers: { ...res.headers(), ...cors } });
		}
		if (KEY) {
			if ('x-api-key' in headers) headers['x-api-key'] = KEY;
			else headers['authorization'] = 'Bearer ' + KEY;
		}
		return route.continue({ headers, ...(post ? { postData: post } : {}) });
	});
	page.on('response', (res) => {
		if (!isModelCall(res.request())) return;
		net.calls++;
		net.statuses.push(res.status());
		if (res.status() >= 400) net.httpErrors++;
		const t0 = starts.get(res.request()) || Date.now();
		pending.push(res.text().then((t) => {
			const u = usageOf(t); for (const k of ['in', 'out', 'cacheRead', 'cacheWrite', 'toolCalls']) net[k] += u[k];
			modelCalls.push({ t0, t1: Date.now(), status: res.status(), in: u.in + u.cacheRead + u.cacheWrite, out: u.out });
			// raw log (opt-in, outside the public repo): request body and answer text of every model call
			if (opt['raw-dir']) { try { const d = path.join(path.resolve(opt['raw-dir']), (opt.label || 'run') + '-' + name); fs.mkdirSync(d, { recursive: true }); fs.appendFileSync(path.join(d, 'raw.jsonl'), JSON.stringify({ t0, t1: Date.now(), status: res.status(), request: res.request().postData() || '', answer: t }) + '\n'); } catch {} }
		}).catch(() => {}));
	});
	page.on('request', (req) => { if (isModelCall(req)) starts.set(req, Date.now()); });
	page.on('requestfailed', (req) => { if (isModelCall(req)) net.failed++; });

	baseUrl = await page.evaluate(([p, model, base]) => {
		const P = window.__tp.test.v1.aiProviders;
		P.addAiProvider({ preset: p, model, apiKey: 'set-by-the-harness', ...(base ? { baseUrl: base } : {}) });
		P.setAiEnabled(true);
		return new Promise((r) => P.aiProviders.subscribe((v) => r(v[v.length - 1].baseUrl))());
	}, [preset, opt.model, opt['base-url'] || '']);
	// a setup argument { $name } / { $names } is the uuid(s) of those names, looked up in the page
	// asAssistant: run each call the way the app's own assistant does (its writer turn and history lane), so its undo
	// sees them as its own calls
	const runSteps = (steps, asAssistant = false) => page.evaluate(async ([list, asAssistant]) => {
		const v1 = window.__tp.test.v1;
		const H = v1.history;
		const W = H && H.ASSISTANT_WRITER;
		// each step is one earlier prompt of the assistant: its lane opens, the call runs in it, it closes as an 'AI: ' step
		const exec = async (t, a) => {
			if (!asAssistant) return v1.aiTools.executeAiTool(t, a);
			H.openHistoryLane(W);
			try {
				return await H.writerTurn(W, async () => {
					const mine = H.enterHistoryLane(W);
					try { return await v1.aiTools.executeAiTool(t, a, { person: true }); } finally { if (mine) H.leaveHistoryLane(W); }
				}, { onWait() {}, busy: () => ({ error: 'busy' }) });
			} finally { await H.writerTurn(W, () => H.closeHistoryLane(W, 'AI: ' + t), { force: true }); }
		};
		const group = await new Promise((r) => v1.objectsGroup.subscribe((v) => r(v))());
		const uuidOf = (n) => { let f = null; group.traverse((o) => { if (!f && o.name === n) f = o.uuid; }); return f; };
		// { $path: 'House C/Door' }: a part by its group's name, for parts that share a name
		const pathOf = (p) => { let o = group; for (const n of String(p).split('/')) { o = o && o.children.find((c) => c.name === n); } return o ? o.uuid : null; };
		const fill = (v) => (Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? (v.$name ? uuidOf(v.$name) : v.$names ? v.$names.map(uuidOf) : v.$path ? pathOf(v.$path) : v.$paths ? v.$paths.map(pathOf) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))) : v);
		const out = [];
		for (const [t, a] of list) {
			let r = await exec(t, fill(a));
			// an ask card: the harness answers it (the timer below), the call is repeated with its id as a model would
			if (r && r.needsConfirm && r.confirmId) r = await exec(t, { ...fill(a), confirmId: r.confirmId, wait: 10 });
			out.push(r);
		}
		return out;
	}, [steps, asAssistant]);
	const setupAnswers = [...await runSteps(build.setup), ...await runSteps(build.extraSetup || [], true)];
	const setupErrors = setupAnswers.filter((r) => r && typeof r === 'object' && r.error).map((r) => String(r.error).slice(0, 200));
	if (setupErrors.length) console.log(`SETUP-ERROR ${name}: ${setupErrors.join(' | ')}`);
	const sets = SET !== 'build';
	const start = sets ? prepare(await page.evaluate(dumpScene)) : null;
	await page.evaluate((sets) => {
		const v1 = window.__tp.test.v1;
		window.__bench = { calls: [], errors: 0, log: [], modes: [], asks: [] };
		// one line per call: the tool, its arguments and its error (what local models get wrong, per tool and argument)
		v1.aiTools.setAiToolObserver((n, args) => {
			window.__bench.calls.push(n);
			const line = { t: Date.now(), name: n, args: (() => { try { return JSON.parse(JSON.stringify(args ?? {}).slice(0, 100000)); } catch { return {}; } })() };
			window.__bench.log.push(line);
			return (res) => { if (res && typeof res === 'object' && res.error) { window.__bench.errors++; line.error = String(res.error).slice(0, 400); } if (res && typeof res === 'object' && res.needsConfirm) line.asked = true; };
		});
		if (!sets) return;
		// the task sets: note every editor mode seen (Play started?), and answer the person's ask card "This time"
		// as the person would (Play asks first); every answer is listed in the row
		// Play is the app's pointer lock state (what its own play tool reads); every change is kept, however short
		try { window.__bench.unsub = v1.isLocked.subscribe((m) => { if (window.__bench.modes[window.__bench.modes.length - 1] !== m) window.__bench.modes.push(m); }); } catch {}
		window.__bench.timer = setInterval(() => {
			try { if (v1.personAsk && v1.personAsk.answerNewestAsk('This time')) window.__bench.asks.push(Date.now()); } catch {}
		}, 250);
	}, sets);
	const busy = () => page.evaluate(() => new Promise((r) => window.__tp.test.v1.aiAssistant.aiBusy.subscribe((v) => r(v))()));
	const lastSaid = () => page.evaluate(() => new Promise((r) => window.__tp.test.v1.aiAssistant.aiMessages.subscribe((m) => r(String(([...m].reverse().find((x) => x.role === 'assistant') || {}).content || '')))()));

	const t0 = Date.now();
	let prompts = 0, done = false, timedOut = false;
	if (ORACLE_RUN) {
		const names = await page.evaluate(() => window.__tp.test.v1.aiTools.getAiTools({ person: true }).map((t) => t.name || (t.function && t.function.name)));
		const steps = (ORACLE[build.id] || (() => []))(names);
		const answers = await runSteps(steps, true);
		answers.forEach((a, i) => console.log(`  oracle ${steps[i][0]}: ${JSON.stringify(a).slice(0, 160)}`));
		await sleep(1500);
		done = true;
	}
	while (!ORACLE_RUN && prompts < maxPrompts && !done && !timedOut) {
		const text = prompts === 0 ? EXAMPLES + build.prompt : 'Continue. When everything is built and checked, reply with the single word DONE.';
		prompts++;
		const calls0 = net.calls;
		await page.evaluate((t) => void window.__tp.test.v1.aiAssistant.runPrompt(t), text);
		const tEnd = Date.now() + turnMs;
		await sleep(1500);
		while ((await busy()) && Date.now() < tEnd) await sleep(1000);
		if (await busy()) { timedOut = true; await page.evaluate(() => window.__tp.test.v1.aiAssistant.stopAi()); }
		done = /\bDONE\b/.test(await lastSaid());
		if (net.calls === calls0) break; // the model was never reached: asking again changes nothing
	}
	const wall = (Date.now() - t0) / 1000;
	await Promise.all(pending);
	const inPage = await page.evaluate(() => { clearInterval(window.__bench.timer); if (window.__bench.unsub) window.__bench.unsub(); window.__tp.test.v1.aiTools.setAiToolObserver(null); return window.__bench; });
	const dump = await page.evaluate(dumpScene);
	prepare(dump);
	if (sets) {
		Object.assign(dump, await page.evaluate(async () => {
			const v1 = window.__tp.test.v1;
			const read = (st) => new Promise((r) => { try { st.subscribe((v) => r(v))(); } catch { r(null); } });
			const sel = await read(v1.selectedObjects);
			const one = await read(v1.selectedObject);
			const ids = [...(Array.isArray(sel) ? sel : sel instanceof Set ? [...sel] : []), ...(one ? [one] : [])].map((x) => (x && x.uuid) || x).filter((x) => typeof x === 'string');
			return { selection: [...new Set(ids)], playing: (await read(v1.isLocked)) === true };
		}));
		dump.calls = inPage.log;
		dump.modesSeen = inPage.modes;
		dump.offered = offered || [];
		dump.start = start;
	}
	const checks = sets ? build.check(dump, start) : build.check(dump);
	fs.writeFileSync(path.join(dir, 'calls.jsonl'), inPage.log.map((l) => JSON.stringify(l) + '\n').join(''));
	await page.screenshot({ path: path.join(dir, 'screen.png') }).catch(() => {});
	fs.writeFileSync(path.join(dir, 'scene.json'), JSON.stringify(dump, null, 1));
	const chatErrors = dump.messages.filter((m) => m.role === 'error').length;
	// wave 2: render counters first (the scene as built), the play smoke next, the three pictures last; none of it can move a score
	const stats = await renderStats(page);
	if (stats) fs.writeFileSync(path.join(dir, 'page.json'), JSON.stringify(stats));
	const smoke = opt['play-smoke'] === '1' && !ORACLE_RUN ? await playSmoke(page) : null;
	const pics = opt.shots === '0' ? null : await shots(page, dir).catch((e) => ({ error: String(e.message).split('\n')[0] }));
	const qual = opt.quality === '0' ? null : quality(dump, stats || {});
	if (qual) fs.writeFileSync(path.join(dir, 'quality.json'), JSON.stringify(qual, null, 1));
	fs.writeFileSync(path.join(dir, 'model-calls.jsonl'), modelCalls.map((m) => JSON.stringify(m) + '\n').join(''));
	const row = {
		set: SET_VERSION, set_name: SET, oracle: ORACLE_RUN || undefined, examples: opt.examples ? path.basename(opt.examples) : undefined, build: build.id, run, label: opt.label || '', no_think: opt['no-think'] || 'off', model: opt.model, preset, app,
		when: new Date().toISOString(), wall_s: Math.round(wall * 10) / 10, prompts, said_done: done, timed_out: timedOut,
		model_calls: net.calls, tool_calls: inPage.calls.length, tool_calls_wire: net.toolCalls,
		tokens_in: net.in + net.cacheRead + net.cacheWrite, tokens_in_cached: net.cacheRead, tokens_out: net.out,
		errors: { http: net.httpErrors, network: net.failed, tool: inPage.errors, chat: chatErrors },
		score: checks.filter((c) => c.ok).length, of: checks.length, checks,
		tool_errors: inPage.log.filter((l) => l.error).map((l) => ({ tool: l.name, keys: Object.keys(l.args || {}).sort().join(','), error: l.error.slice(0, 200) })),
		asks_answered: inPage.asks ? inPage.asks.length : 0, tools_offered: offered ? offered.length : null, setup_errors: setupErrors.length || undefined,
		level: levelOf(SET, build.id), heldout: SET === 'heldout' || undefined, seed: SEED, temperature: opt.temperature != null ? Number(opt.temperature) : undefined, order: ORDER,
		pinned: PINNED, shots: pics ? Object.fromEntries(Object.entries(pics).map(([k, v]) => [k, v.file || v.error])) : undefined,
		quality: qual ? { ...qual.metrics, flagged: qual.flagged } : undefined, play_smoke: smoke || undefined
	};
	row.process = processMetrics(row, inPage.log, modelCalls, PRICE);
	// --price-in / --price-out: your model's price per million tokens (cached input is counted at the full price)
	if (opt['price-in'] && opt['price-out']) row.cost = Math.round((row.tokens_in * Number(opt['price-in']) + row.tokens_out * Number(opt['price-out'])) / 1e4) / 100;
	fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(row, null, 1));
	fs.appendFileSync(path.join(outDir, 'results.jsonl'), JSON.stringify(row) + '\n');
	console.log(`ROW ${name} score ${row.score}/${row.of} wall ${row.wall_s}s calls ${row.model_calls} tools ${row.tool_calls} in ${row.tokens_in} out ${row.tokens_out} errors ${JSON.stringify(row.errors)} done ${done}`);
	for (const c of checks) console.log(`  ${c.ok ? 'yes' : 'NO '} ${c.id}: ${c.why}`);
	await page.context().close().catch(() => {});
	return row;
}

if (require.main === module) (async () => {
	if (process.env.BUILD_BENCH_REMOTE_ONLY && !process.env.E2E_SLOT_REMOTE) { console.log('LOCAL-SLOT-REFUSED'); process.exit(97); }
	fs.mkdirSync(outDir, { recursive: true });
	console.log(`build bench: set v${SET_VERSION}, app ${app.version} (${app.tag}), model ${opt.model}, ${runs} run(s) of ${wanted.join(', ')}`);
	PINNED = await pinned(opt, __dirname);
	const warm = await warmUp();
	fs.writeFileSync(path.join(outDir, 'run-info.json'), JSON.stringify({ when: new Date().toISOString(), set: SET, set_version: SET_VERSION, label: opt.label || '', model: opt.model, seed: SEED, order: ORDER, temperature: opt.temperature != null ? Number(opt.temperature) : null, no_think: opt['no-think'] || 'off', warmup: warm, app, pinned: PINNED, argv: process.argv.slice(2).filter((a, i, all) => !['--key-file','--model-file','--raw-dir'].includes(all[i - 1]) && !/key|model-file|raw-dir/i.test(a)) }, null, 1));
	console.log(`seed ${SEED} (${ORDER} order), warm-up ${JSON.stringify(warm)}, pinned ${JSON.stringify(PINNED)}`);
	const browser = await h.launch();
	let bad = 0;
	for (let run = 1; run <= runs; run++) {
		const todo = BUILDS.filter((b) => wanted.includes(b.id));
		for (const build of ORDER === 'fixed' ? todo : shuffled(todo, SEED + run)) {
			try { await oneBuild(browser, build, run); } catch (e) { bad++; console.log(`ROW-FAILED ${build.id}-r${run}: ${String(e && e.message ? e.message : e).split('\n')[0]}`); }
		}
	}
	await browser.close().catch(() => {});
	process.exit(bad ? 3 : 0);
})().catch((e) => { console.error('SCRIPT FAILED: ' + (e && e.stack ? e.stack : e)); process.exit(2); });
