// window.cjs: one fresh interactive Claude Code session in a tmux window, as the agent of one build.
// It is the person's own Claude Code (their sign-in, their plan): this file starts `claude` the way a person would
// in a terminal, gives it the prompt, waits for the turn to end, and closes the window. It never reads, copies or
// sets a sign-in token or an API key, and it does not use print mode (`claude -p`).
// The session's transcript (<uuid>.jsonl under ~/.claude/projects) is what transcript.cjs counts afterwards.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmux = (...a) => execFileSync('tmux', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const CONTINUE = 'Continue. When everything is built and checked, reply with the single word DONE.';

/** the transcript file of a session id, wherever Claude Code put it */
function transcriptOf(sessionId) {
	const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
	if (!fs.existsSync(root)) return null;
	for (const d of fs.readdirSync(root)) {
		const f = path.join(root, d, sessionId + '.jsonl');
		if (fs.existsSync(f)) return f;
	}
	return null;
}

/** where the main thread of a transcript stands: the last assistant line's stop reason and text */
function tail(file) {
	let stop = '', text = '', assistants = 0, pendingTool = false;
	for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
		if (!line) continue;
		let l; try { l = JSON.parse(line); } catch { continue; }
		if (l.isSidechain || !l.message) continue;
		if (l.type === 'assistant' && l.message.model !== '<synthetic>') {
			assistants++;
			stop = l.message.stop_reason || stop;
			for (const b of l.message.content || []) {
				if (b && b.type === 'text' && b.text) text = b.text;
				if (b && b.type === 'tool_use') pendingTool = true;
			}
			if (l.message.stop_reason === 'end_turn') pendingTool = false;
		}
		if (l.type === 'user' && Array.isArray(l.message.content) && l.message.content.some((b) => b && b.type === 'tool_result')) { pendingTool = false; stop = ''; }
	}
	return { stop, text, assistants, pendingTool };
}

/**
 * @param {{dir: string, prompt: string, model?: string, effort?: string, args?: string[], maxPrompts?: number,
 *   turnMs?: number, name?: string, log?: (s: string) => void}} o
 * dir = a small folder whose .mcp.json / settings switch on the one connector; args = extra `claude` arguments.
 */
async function runWindow(o) {
	const log = o.log || (() => {});
	const id = crypto.randomUUID();
	const name = (o.name || 'bench') + '-' + id.slice(0, 4);
	const turnMs = o.turnMs || 15 * 60000, maxPrompts = o.maxPrompts || 3;
	const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
	const cmd = [process.env.CLAUDE_BIN || 'claude', '--session-id', id, ...(o.model ? ['--model', o.model] : []), ...(o.effort ? ['--effort', o.effort] : []), ...(o.args || [])].map(q).join(' ') + ' -- "$BENCH_PROMPT"';
	// its own tmux session, so it never lands in (or steals the view of) a window someone is using
	const session = 'build-bench';
	try { tmux('has-session', '-t', session); } catch { tmux('new-session', '-d', '-s', session, '-x', '200', '-y', '50', '-c', o.dir, 'sleep 86400'); }
	// the prompt travels in the window's environment, so no quoting of it is needed in the command line
	const target = tmux('new-window', '-d', '-P', '-F', '#{window_id}', '-t', session + ':', '-n', name, '-c', o.dir, '-e', 'BENCH_PROMPT=' + o.prompt, cmd).trim();
	const pane = () => { try { return tmux('capture-pane', '-p', '-t', target); } catch { return null; } };
	const send = (text) => { tmux('send-keys', '-t', target, '-l', text); tmux('send-keys', '-t', target, 'Enter'); };
	const t0 = Date.now();
	let prompts = 1, done = false, timedOut = false, problem = '', file = null;
	try {
		let turnEnd = Date.now() + turnMs, quietSince = 0, lastSize = -1;
		for (;;) {
			await sleep(2000);
			const screen = pane();
			if (screen == null) { problem = 'the window closed by itself'; break; }
			file = file || transcriptOf(id);
			if (!file) {
				// first start in a folder: Claude Code asks whether the folder is trusted and whether its servers may run
				// (run it in a folder you made for this). Yes to the folder; no to rule files imported from outside it.
				if (/Yes, I trust this folder/.test(screen)) { tmux('send-keys', '-t', target, 'Down'); await sleep(500); tmux('send-keys', '-t', target, 'Enter'); }
				else if (/No, disable external imports/.test(screen) || /New MCP server found/i.test(screen)) tmux('send-keys', '-t', target, 'Enter');
				if (Date.now() - t0 > 120000) { problem = 'no transcript after 120 s (is the folder set up? see the README)'; break; }
				continue;
			}
			if (/Do you want to (proceed|allow)|Allow this tool/i.test(screen)) { problem = 'the session asks for a permission: allow the connector in the folder settings (README)'; break; }
			const size = fs.statSync(file).size;
			if (size !== lastSize) { lastSize = size; quietSince = Date.now(); }
			const t = tail(file);
			const idle = t.assistants > 0 && t.stop === 'end_turn' && !t.pendingTool && Date.now() - quietSince > 6000;
			if (idle) {
				done = /^\W*DONE\W*$/.test(String(t.text || '').trim().split('\n').pop()); // "I am not replying DONE" is not it
				if (done || prompts >= maxPrompts) break;
				prompts++;
				log(`  no DONE yet: prompt ${prompts}`);
				send(CONTINUE);
				turnEnd = Date.now() + turnMs; quietSince = Date.now();
				await sleep(4000);
				continue;
			}
			if (Date.now() > turnEnd) { timedOut = true; tmux('send-keys', '-t', target, 'Escape'); await sleep(3000); break; }
		}
	} finally {
		try { tmux('send-keys', '-t', target, 'C-c'); tmux('send-keys', '-t', target, 'C-c'); } catch {}
		await sleep(1500);
		try { tmux('kill-window', '-t', target); } catch {}
	}
	return { session_id: id, transcript: file, prompts, said_done: done, timed_out: timedOut, problem, wall_s: Math.round((Date.now() - t0) / 100) / 10 };
}

module.exports = { runWindow, transcriptOf, CONTINUE };
