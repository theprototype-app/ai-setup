#!/usr/bin/env node
// transcript.cjs <session.jsonl> [--server <text>] [--from <marker>] [--to <marker>] [--since <ISO time>] [--until <ISO time>]
// Counts what one Claude Code session spent, from its own transcript file: model calls, tokens, connector tool calls.
// A model call is written as several lines with the same message.id: one usage is taken per id (the largest value
// of each field, since a later line of the same call can only have grown), then summed.
// --server: a tool counts as a connector tool when its name is mcp__<server>__<tool> and <server> holds this text
//           (default "prototype", any case).
// --from / --to: count only the calls after the first prompt that holds <from> and before the first one that
//           holds <to> (for a session that did more than one job).
// Prints counts and tool NAMES only. Tool arguments and answers are never printed or copied: they can hold ids.
const fs = require('fs');

/** @param {string} file @param {{server?: string, from?: string, to?: string, since?: string, until?: string}} [o] */
function readTranscript(file, o = {}) {
	const server = String(o.server || 'prototype').toLowerCase();
	const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
	const textOf = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).filter((b) => b && b.type === 'text').map((b) => b.text).join('\n'));
	const isPrompt = (l) => l.type === 'user' && l.message && !l.isSidechain && !(Array.isArray(l.message.content) && l.message.content.some((b) => b && b.type === 'tool_result'));
	let start = 0, end = lines.length;
	if (o.from) { const i = lines.findIndex((l) => isPrompt(l) && textOf(l.message).includes(o.from)); if (i < 0) throw new Error('no prompt holds the --from marker'); start = i; }
	if (o.to) { const i = lines.findIndex((l, k) => k > start && isPrompt(l) && textOf(l.message).includes(o.to)); if (i >= 0) end = i; }
	// since / until: ISO times, for a window that did the job in the middle of other work (no prompt of its own to mark it)
	const t0 = o.since ? Date.parse(o.since) : -Infinity, t1 = o.until ? Date.parse(o.until) : Infinity;
	const timed = Number.isFinite(t0) || Number.isFinite(t1);
	const part = lines.slice(start, end).filter((l) => !timed || (l.timestamp && Date.parse(l.timestamp) >= t0 && Date.parse(l.timestamp) <= t1));
	const calls = new Map(); // message.id -> usage
	const connector = (name) => { const m = /^mcp__(.+?)__(.+)$/.exec(name || ''); return m && m[1].toLowerCase().includes(server) ? m[2] : null; };
	const tools = [], other = [], toolIds = new Map(), seenUse = new Set(), callLog = new Map();
	const models = new Set(), efforts = new Set();
	let firstPrompt = null, lastAssistant = null, version = '', sidechain = 0, prompts = 0, lastText = '', lastStop = '';
	for (const l of part) {
		if (l.isSidechain) { sidechain++; continue; }
		if (l.version) version = l.version;
		if (isPrompt(l)) { prompts++; if (!firstPrompt) firstPrompt = l.timestamp; }
		if (l.type !== 'assistant' || !l.message) continue;
		const m = l.message;
		if (m.model === '<synthetic>') continue;
		lastAssistant = l.timestamp;
		if (m.model) models.add(m.model);
		if (l.effort) efforts.add(String(l.effort));
		const u = m.usage || {};
		const c = calls.get(m.id) || { in: 0, cacheRead: 0, cacheWrite: 0, out: 0 };
		c.in = Math.max(c.in, u.input_tokens || 0);
		c.cacheRead = Math.max(c.cacheRead, u.cache_read_input_tokens || 0);
		c.cacheWrite = Math.max(c.cacheWrite, u.cache_creation_input_tokens || 0);
		c.out = Math.max(c.out, u.output_tokens || 0);
		calls.set(m.id, c);
		if (m.stop_reason) lastStop = m.stop_reason;
		for (const b of m.content || []) {
			if (b && b.type === 'text' && b.text) lastText = b.text;
			if (!b || b.type !== 'tool_use' || seenUse.has(b.id)) continue;
			seenUse.add(b.id);
			const t = connector(b.name);
			if (t) { tools.push(t); toolIds.set(b.id, t); callLog.set(b.id, { name: t, args: b.input || {} }); } else other.push(b.name);
		}
	}
	let toolErrors = 0;
	for (const l of part) {
		if (l.isSidechain || l.type !== 'user' || !l.message || !Array.isArray(l.message.content)) continue;
		for (const b of l.message.content) if (b && b.type === 'tool_result' && toolIds.has(b.tool_use_id) && (b.is_error || answersError(b.content))) { toolErrors++; callLog.get(b.tool_use_id).error = 'tool error'; }
	}
	const sum = { in: 0, cacheRead: 0, cacheWrite: 0, out: 0 };
	for (const c of calls.values()) for (const k of Object.keys(sum)) sum[k] += c[k];
	if (!firstPrompt && Number.isFinite(t0)) firstPrompt = new Date(t0).toISOString();
	const wall = firstPrompt && lastAssistant ? (Date.parse(lastAssistant) - Date.parse(firstPrompt)) / 1000 : 0;
	return {
		claude_code: version, models: [...models], effort: [...efforts], prompts,
		model_calls: calls.size, wall_s: Math.round(wall * 10) / 10,
		tokens_in: sum.in + sum.cacheRead + sum.cacheWrite, tokens_in_fresh: sum.in, tokens_in_cached: sum.cacheRead, tokens_cache_write: sum.cacheWrite, tokens_out: sum.out,
		tool_calls: tools.length, calls: [...callLog.values()], tool_errors: toolErrors, tools, other_tool_calls: other.length, other_tools: [...new Set(other)],
		sub_agent_lines: sidechain, said_done: /\bDONE\b/.test(lastText), last_stop: lastStop
	};
}

/** a connector answer that is an error object: {"error": ...} as the whole answer */
function answersError(content) {
	const text = typeof content === 'string' ? content : (content || []).filter((b) => b && b.type === 'text').map((b) => b.text).join('');
	const t = text.trim();
	if (!t.startsWith('{')) return false;
	try { const j = JSON.parse(t); return !!(j && typeof j === 'object' && j.error); } catch { return /^\{\s*"error"\s*:/.test(t); }
}

module.exports = { readTranscript };

if (require.main === module) {
	const argv = process.argv.slice(2);
	const file = argv[0] && !argv[0].startsWith('--') ? argv.shift() : null;
	const opt = {};
	for (let i = 0; i < argv.length; i += 2) opt[argv[i].replace(/^--/, '')] = argv[i + 1];
	if (!file) { console.error('usage: transcript.cjs <session.jsonl> [--server <text>] [--from <marker>] [--to <marker>]'); process.exit(64); }
	console.log(JSON.stringify(readTranscript(file, opt), null, 1));
}
