// versions.cjs: what a run was made with, recorded in every row so two result files can be compared honestly.
//   model file: size + sha256 (whole file when --model-hash-full 1, else the first and last 16 MiB: quick, still tells files apart)
//   llama.cpp build: from the server's own /props (build_info) when it answers, else --llama-build <text>
//   app: version, tag, commit (bench.cjs already has them); harness: git commit of this checkout
const fs = require('fs');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

function fileHash(file, full = false) {
	const st = fs.statSync(file);
	const h = crypto.createHash('sha256');
	const fd = fs.openSync(file, 'r');
	const CH = 16 * 1024 * 1024, buf = Buffer.alloc(CH);
	const part = (pos, len) => { const n = fs.readSync(fd, buf, 0, Math.min(len, CH), pos); h.update(buf.subarray(0, n)); return n; };
	if (full) { for (let pos = 0; pos < st.size; pos += CH) part(pos, CH); }
	else { part(0, CH); if (st.size > CH) part(Math.max(CH, st.size - CH), CH); }
	fs.closeSync(fd);
	return { bytes: st.size, sha256: h.digest('hex'), scope: full ? 'whole file' : 'first and last 16 MiB' };
}

async function serverBuild(baseUrl) {
	if (!baseUrl) return null;
	try {
		const root = baseUrl.replace(/\/v1\/?$/, '');
		const r = await fetch(root + '/props', { signal: AbortSignal.timeout(5000) });
		if (!r.ok) return null;
		const j = await r.json();
		return j.build_info || j.build_number || null;
	} catch { return null; }
}

async function pinned(opt, benchDir) {
	const out = { node: process.version, harness: '' };
	try { out.harness = execFileSync('git', ['-C', benchDir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
	try { out.playwright = require('playwright-core/package.json').version; } catch {}
	if (opt['model-file']) { try { out.model_file = fileHash(opt['model-file'], opt['model-hash-full'] === '1'); out.model_file.name = require('path').basename(opt['model-file']); } catch (e) { out.model_file = { error: String(e.message).slice(0, 80) }; } }
	out.llama_build = opt['llama-build'] || (await serverBuild(opt['base-url'])) || null;
	if (opt['model-note']) out.model_note = opt['model-note']; // e.g. the quantisation and where it came from
	return out;
}
module.exports = { pinned, fileHash, serverBuild };
