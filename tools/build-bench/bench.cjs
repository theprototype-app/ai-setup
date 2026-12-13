#!/usr/bin/env node
// bench.cjs <core-dir> --model <id> [--preset anthropic|gemini|grok|custom] [--base-url <url>] [--key-file <file>]
//           [--builds game,logic,prop] [--runs 3] [--out <dir>] [--label <text>] [--no-think 1|system] [--max-prompts 3] [--turn-min 15]
//           [--price-in <per million tokens> --price-out <per million tokens>]
// Runs the fixed build set (builds.cjs) through the app's own AI assistant on a dev server of <core-dir>
// (a checkout of theprototype-app/core at the tag you measure; APP_URL says where it is served).
// One fresh page per build. The key is read from --key-file (or BUILD_BENCH_KEY) in this process and put on the
// request on its way out: it never enters the page, a log, a result or a picture.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { SET_VERSION, BUILDS, prepare } = require('./builds.cjs');

const argv = process.argv.slice(2);
const core = argv[0] && !argv[0].startsWith('--') ? path.resolve(argv.shift()) : null;
const opt = {};
for (let i = 0; i < argv.length; i += 2) opt[argv[i].replace(/^--/, '')] = argv[i + 1];
if (!core || !opt.model) { console.error('usage: bench.cjs <core-dir> --model <id> [--preset anthropic] [--key-file f] [--builds a,b] [--runs 3] [--out dir]'); process.exit(64); }
// --no-think 1: ask the server to skip the thinking block (chat_template_kwargs, honoured by the mlx server);
// --no-think effort-low: for models with no off switch (GLM-5.3): chat_template_kwargs reasoning_effort low (no reasoning block seen);
// --no-think system: fallback, "/no_think" appended to the system message (not honoured by Qwen3.8 on mlx_lm)
function noThinkBody(req) {
	if (!opt['no-think'] || req.method() !== 'POST' || !/\/chat\/completions(\?|$)/.test(req.url())) return null;
	try {
		const b = JSON.parse(req.postData() || '');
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

/** what the page holds after the build: objects with world boxes, graphs, HUD, the app's own checks */
function dumpScene() {
	const v1 = window.__tp.test.v1;
	const read = (store) => new Promise((r) => { try { store.subscribe((v) => r(v))(); } catch { r(null); } });
	const plain = (v, depth = 0) => {
		if (v == null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
		if (depth > 8) return null;
		if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, x]) => [String(k), plain(x, depth + 1)]));
		if (v instanceof Set) return [...v].map((x) => plain(x, depth + 1));
		if (Array.isArray(v)) return v.slice(0, 2000).map((x) => plain(x, depth + 1));
		if (v.isObject3D || v.isMaterial || v.isBufferGeometry) return v.uuid || null;
		const o = {};
		for (const k of Object.keys(v).slice(0, 400)) o[k] = plain(v[k], depth + 1);
		return o;
	};
	return (async () => {
		const group = await read(v1.objectsGroup);
		const objects = [];
		const walk = (o, parent) => {
			if (o !== group && (o.userData?.helper || o.userData?.internal || String(o.name || '').startsWith('__'))) return;
			if (o !== group) {
				const row = { uuid: o.uuid, name: o.name, type: o.type, parent, visible: o.visible !== false };
				if (o.isMesh && o.geometry) {
					if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
					const b = o.geometry.boundingBox;
					o.updateWorldMatrix(true, false);
					const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
					for (let i = 0; i < 8; i++) {
						const p = b.min.clone().set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld);
						[p.x, p.y, p.z].forEach((c, k) => { min[k] = Math.min(min[k], c); max[k] = Math.max(max[k], c); });
					}
					row.box = [min, max];
					row.geo = o.userData?.geometryParams?.type || o.userData?.primitive || o.geometry.type;
					const m = Array.isArray(o.material) ? o.material[0] : o.material;
					if (m?.color?.getHexString) row.color = '#' + m.color.getHexString();
				}
				if (o.isLight) row.intensity = o.intensity;
				if (o.userData?.physics) row.physics = o.userData.physics.mode ?? o.userData.physics;
				objects.push(row);
			}
			for (const c of o.children || []) walk(c, o === group ? null : o.uuid);
		};
		if (group) walk(group, null);
		const tool = (n, a) => v1.aiTools.executeAiTool(n, a).catch((e) => ({ error: String(e) }));
		const flow = { nodes: plain(await read(v1.flowNodes)), edges: plain(await read(v1.flowEdges)), graphs: plain(await read(v1.flowGraphs)) };
		const sceneFlow = await tool('list_scene', { flow: 'scene' });
		const hud = await tool('list_hud', {});
		const validate = await tool('validate_scene', {});
		const listing = await tool('list_scene', { limit: 500 });
		const messages = await read(v1.aiAssistant.aiMessages);
		return { objects, flow, sceneFlow, hud, validate, listing, messages: (messages || []).map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 4000) })) };
	})();
}

async function oneBuild(browser, build, run) {
	const name = `${build.id}-r${run}`;
	const dir = path.join(outDir, name);
	fs.mkdirSync(dir, { recursive: true });
	const A = await h.setupPage(browser, name);
	const page = A.page;
	const net = { calls: 0, httpErrors: 0, failed: 0, in: 0, out: 0, cacheRead: 0, cacheWrite: 0, toolCalls: 0, statuses: [] };
	const pending = [];
	let baseUrl = opt['base-url'] || '';
	// the key goes on here, outside the page
	const isModelCall = (req) => req.method() === 'POST' && baseUrl && req.url().startsWith(baseUrl) && /\/(messages|chat\/completions)(\?|$)/.test(req.url());
	const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
	await page.context().route((url) => !!baseUrl && url.href.startsWith(baseUrl), async (route) => {
		// a local server may send no CORS headers: answer the preflight here and add them to the answer
		if (opt['add-cors'] && route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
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
		pending.push(res.text().then((t) => { const u = usageOf(t); for (const k of ['in', 'out', 'cacheRead', 'cacheWrite', 'toolCalls']) net[k] += u[k]; }).catch(() => {}));
	});
	page.on('requestfailed', (req) => { if (isModelCall(req)) net.failed++; });

	baseUrl = await page.evaluate(([p, model, base]) => {
		const P = window.__tp.test.v1.aiProviders;
		P.addAiProvider({ preset: p, model, apiKey: 'set-by-the-harness', ...(base ? { baseUrl: base } : {}) });
		P.setAiEnabled(true);
		return new Promise((r) => P.aiProviders.subscribe((v) => r(v[v.length - 1].baseUrl))());
	}, [preset, opt.model, opt['base-url'] || '']);
	for (const [tool, args] of build.setup) await page.evaluate(([t, a]) => window.__tp.test.v1.aiTools.executeAiTool(t, a), [tool, args]);
	await page.evaluate(() => {
		window.__bench = { calls: [], errors: 0 };
		window.__tp.test.v1.aiTools.setAiToolObserver((n) => { window.__bench.calls.push(n); return (res) => { if (res && typeof res === 'object' && res.error) window.__bench.errors++; }; });
	});
	const busy = () => page.evaluate(() => new Promise((r) => window.__tp.test.v1.aiAssistant.aiBusy.subscribe((v) => r(v))()));
	const lastSaid = () => page.evaluate(() => new Promise((r) => window.__tp.test.v1.aiAssistant.aiMessages.subscribe((m) => r(String(([...m].reverse().find((x) => x.role === 'assistant') || {}).content || '')))()));

	const t0 = Date.now();
	let prompts = 0, done = false, timedOut = false;
	while (prompts < maxPrompts && !done && !timedOut) {
		const text = prompts === 0 ? build.prompt : 'Continue. When everything is built and checked, reply with the single word DONE.';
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
	const inPage = await page.evaluate(() => { window.__tp.test.v1.aiTools.setAiToolObserver(null); return window.__bench; });
	const dump = await page.evaluate(dumpScene);
	prepare(dump);
	const checks = build.check(dump);
	await page.screenshot({ path: path.join(dir, 'screen.png') }).catch(() => {});
	fs.writeFileSync(path.join(dir, 'scene.json'), JSON.stringify(dump, null, 1));
	const chatErrors = dump.messages.filter((m) => m.role === 'error').length;
	const row = {
		set: SET_VERSION, build: build.id, run, label: opt.label || '', no_think: opt['no-think'] || 'off', model: opt.model, preset, app,
		when: new Date().toISOString(), wall_s: Math.round(wall * 10) / 10, prompts, said_done: done, timed_out: timedOut,
		model_calls: net.calls, tool_calls: inPage.calls.length, tool_calls_wire: net.toolCalls,
		tokens_in: net.in + net.cacheRead + net.cacheWrite, tokens_in_cached: net.cacheRead, tokens_out: net.out,
		errors: { http: net.httpErrors, network: net.failed, tool: inPage.errors, chat: chatErrors },
		score: checks.filter((c) => c.ok).length, of: checks.length, checks
	};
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
	const browser = await h.launch();
	let bad = 0;
	for (let run = 1; run <= runs; run++) {
		for (const build of BUILDS.filter((b) => wanted.includes(b.id))) {
			try { await oneBuild(browser, build, run); } catch (e) { bad++; console.log(`ROW-FAILED ${build.id}-r${run}: ${String(e && e.message ? e.message : e).split('\n')[0]}`); }
		}
	}
	await browser.close().catch(() => {});
	process.exit(bad ? 3 : 0);
})().catch((e) => { console.error('SCRIPT FAILED: ' + (e && e.stack ? e.stack : e)); process.exit(2); });
