// process.cjs: how a run went, not only whether it scored. Built from the app's own tool log (calls.jsonl rows) and the
// per-model-call log (model-calls.jsonl rows {t0, t1, status, in, out}) bench.cjs writes.
//   refused      a tool answered that it could not or would not (permission, busy, not allowed)
//   wrong_tool   a tool or action that does not exist, or arguments the tool could not read (the model chose badly)
//   retries      the same tool called again right after it failed
//   first_object steps (tool calls) before the first object was made, or null when none was
const MAKERS = /^(create_objects|add_|create_|import_|generate_|spawn_|group_objects)/;
const REFUSED = /refus|not allowed|permission|needs? (the )?(person|host)|asks? the|busy|read.?only|view.?only|declined/i;
const WRONG = /unknown (tool|action|argument|field|node)|no such|not a (tool|valid)|unrecogni[sz]ed|invalid (argument|action|input|json)|unreadable|must be|expected|did you mean|missing (required|argument)|required/i;

function callStats(calls) {
	const c = calls || [];
	const errs = c.filter((x) => x.error);
	let retries = 0;
	for (let i = 1; i < c.length; i++) if (c[i - 1].error && c[i].name === c[i - 1].name) retries++;
	const first = c.findIndex((x) => MAKERS.test(x.name) && !x.error);
	const refused = errs.filter((x) => REFUSED.test(x.error)).length;
	const wrong = errs.filter((x) => !REFUSED.test(x.error) && WRONG.test(x.error)).length;
	return { calls: c.length, errors: errs.length, refused, wrong_tool: wrong, retries, first_object: first < 0 ? null : first };
}

/** per model call: seconds, tokens per second of output, context size (input tokens, cache included) */
function callTimes(mc) {
	const rows = (mc || []).filter((x) => x.t1 && x.status < 400);
	if (!rows.length) return { per_call_s: null, tok_per_s: null, peak_context: null, total_model_s: null };
	const secs = rows.map((x) => (x.t1 - x.t0) / 1000);
	const tot = secs.reduce((a, b) => a + b, 0);
	const out = rows.reduce((a, x) => a + (x.out || 0), 0);
	return {
		per_call_s: round(tot / rows.length), tok_per_s: tot > 0 && out > 0 ? round(out / tot) : null,
		peak_context: Math.max(...rows.map((x) => x.in || 0)), total_model_s: round(tot)
	};
}
const round = (n) => Math.round(n * 100) / 100;

/** API-price equivalent in USD at list price per million tokens (computed only; cached input at the cache-read price when given) */
function priceEquivalent(row, price) {
	if (!price || price.in == null || price.out == null) return null;
	const cached = row.tokens_in_cached || 0, fresh = Math.max(0, row.tokens_in - cached);
	const cacheRead = price.cache_read != null ? price.cache_read : price.in;
	return round((fresh * price.in + cached * cacheRead + row.tokens_out * price.out) / 1e6);
}

function processMetrics(row, calls, modelCalls, price) {
	const s = callStats(calls), t = callTimes(modelCalls);
	const success = row.score === row.of;
	const tok = row.tokens_in + row.tokens_out;
	return { ...s, ...t, success, tokens_total: tok, tokens_per_success: success ? tok : null, price_usd: priceEquivalent(row, price) };
}

module.exports = { processMetrics, callStats, callTimes, priceEquivalent };
