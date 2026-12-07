// host.cjs <core-dir> <mcpmap.py args...>
// Runs while a dev server of <core-dir> (a checkout of theprototype-app/core) serves the app at APP_URL.
// Opens one headless HOST page (empty scene) with core's own e2e helpers, approves whoever knocks, hands the
// room link to the runner on stdin (never printed) and waits for it. The runner (mcpmap.py) does every case
// inside that one room.
const path = require('path');
const { spawn } = require('child_process');
const [core, ...pyArgs] = process.argv.slice(2);
const root = path.resolve(core);
const h = require(path.join(root, 'tests/e2e/helpers.cjs'));
const BASE = h.URL.replace(/\/+$/, '');
let browserPath = process.env.TP_AGENT_BROWSER || '';
if (!browserPath) {
	try { browserPath = require(require.resolve('playwright', { paths: [root] })).chromium.executablePath(); } catch {}
}
(async () => {
	const browser = await h.launch();
	let A;
	for (let i = 0; i < 3 && !A; i++) { try { A = await h.setupPage(browser, 'host'); } catch (e) { console.log('setupPage retry ' + i); } }
	if (!A) throw new Error('host page did not open');
	const approver = setInterval(async () => {
		try { const b = h.approveButton(A.page); if (await b.count()) await b.first().click({ timeout: 2000 }); } catch {}
	}, 2000);
	const python = process.env.AI_BENCH_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
	const env = Object.assign({}, process.env, browserPath ? { TP_AGENT_BROWSER: browserPath } : {});
	const py = spawn(python, ['-I', path.join(__dirname, 'mcpmap.py'), ...pyArgs, '--tree', root], { stdio: ['pipe', 'inherit', 'inherit'], env });
	py.stdin.end(BASE + '/#' + A.id + '\n');
	const rc = await new Promise((r) => py.on('exit', (c) => r(c)));
	clearInterval(approver);
	await browser.close().catch(() => {});
	process.exit(rc || 0);
})().catch((e) => { console.error('SCRIPT FAILED: ' + (e && e.stack ? e.stack : e)); process.exit(2); });
