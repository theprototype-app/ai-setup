// capture.cjs: what a run leaves behind for looking and for the quality checks (runs against a live page).
//   shots(page, dir)      front / iso / top pictures, one fixed size, the app's own clean-frame camera
//   renderStats(page)     draw calls and triangles as the renderer counted them (null when this build does not expose them)
//   playSmoke(page, ms)   starts Play, lets it run, reads page errors, stops it: "logic runs without errors"
// The camera is the app's own named view (front, iso, top) framed on the scene's bounds, so it is the same for every
// run of the same scene; the light is the scene's own (plus the default sky when it has none), because a bench must
// not change the scene it is judging. Pictures are taken AFTER the checks and the dump, so nothing here can move a score.
const fs = require('fs');
const path = require('path');

const VIEWS = ['front', 'iso', 'top'];
const SIZE = 800; // longest side in pixels

async function shots(page, dir, size = SIZE) {
	const out = {};
	for (const view of VIEWS) {
		const r = await page.evaluate(async ([view, size]) => {
			// the page runs without window.tpAgent (only &agent turns it on): install it now, after the checks (dev server only)
			if (!window.tpAgent) { try { const m = await import(/* @vite-ignore */ '/src/lib/agent/tpAgent.js'); m.installTpAgent(); } catch (e) { return { error: 'tpAgent install failed: ' + String(e.message).split('\n')[0] }; } }
			const api = window.tpAgent;
			if (!api || typeof api.screenshot !== 'function') return { error: 'no tpAgent.screenshot in this build' };
			try {
				let p = await api.screenshot({ view, size });
				if (p && typeof Blob !== 'undefined' && p instanceof Blob) p = await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(p); });
				const data = p && typeof p === 'object' ? p.data : p;
				if (typeof data !== 'string') { const last = typeof api.lastShot === 'function' ? api.lastShot() : null; return { error: (last && last.error) || 'no picture' }; }
				return { data };
			} catch (e) { return { error: String(e && e.message || e).split('\n')[0] }; }
		}, [view, size]);
		if (r.error) { out[view] = { error: r.error }; continue; }
		const b64 = r.data.replace(/^data:[^,]*,/, '');
		const file = `shot-${view}.png`;
		fs.writeFileSync(path.join(dir, file), Buffer.from(b64, 'base64'));
		out[view] = { file, bytes: Buffer.byteLength(b64, 'base64') };
	}
	return out;
}

/** draw calls and triangles from the renderer's own counters, through whichever hook this build has; null when none */
async function renderStats(page) {
	return page.evaluate(async () => {
		const v1 = window.__tp && window.__tp.test && window.__tp.test.v1;
		const read = (st) => new Promise((r) => { try { st.subscribe((v) => r(v))(); } catch { r(null); } });
		const renderer = v1 && v1.globalRenderer ? await read(v1.globalRenderer) : window.__renderer || null;
		const info = renderer && renderer.info && renderer.info.render;
		if (!info) return null;
		return { drawCalls: info.calls, triangles: info.triangles };
	}).catch(() => null);
}

/** Play for ms, then stop: did it start, and did the page throw while it ran (uncaught errors, console errors) */
async function playSmoke(page, ms = 3000) {
	const errors = [];
	const onErr = (e) => errors.push(String(e && e.message || e).split('\n')[0].slice(0, 160));
	const onCons = (m) => { if (m.type() === 'error') errors.push(m.text().split('\n')[0].slice(0, 160)); };
	page.on('pageerror', onErr);
	page.on('console', onCons);
	let started = false, answer = null;
	try {
		answer = await page.evaluate(async () => {
			const v1 = window.__tp.test.v1;
			let r = await v1.aiTools.executeAiTool('play_mode', { do: 'start' }, { person: true });
			if (r && r.needsConfirm && r.confirmId) r = await v1.aiTools.executeAiTool('play_mode', { do: 'start', confirmId: r.confirmId, wait: 10 }, { person: true });
			return r;
		});
		// the person's ask card, as the harness answers it everywhere else
		const t = setInterval(() => page.evaluate(() => { try { window.__tp.test.v1.personAsk.answerNewestAsk('This time'); } catch {} }).catch(() => {}), 250);
		await new Promise((r) => setTimeout(r, ms));
		clearInterval(t);
		// headless pages cannot hold a pointer lock, so 'started' = the app accepted the call (no error answer) and nothing threw
		started = !(answer && typeof answer === 'object' && answer.error);
		await page.evaluate(() => window.__tp.test.v1.aiTools.executeAiTool('play_mode', { do: 'stop' }, { person: true })).catch(() => {});
	} catch (e) { errors.push('play smoke: ' + String(e && e.message || e).split('\n')[0]); }
	page.off('pageerror', onErr);
	page.off('console', onCons);
	const own = answer && typeof answer === 'object' && answer.error ? String(answer.error).slice(0, 160) : null;
	return { started, errors: [...new Set(errors)].slice(0, 8), refused: own, ok: started && errors.length === 0 };
}

module.exports = { shots, renderStats, playSmoke, VIEWS, SIZE };
