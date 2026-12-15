// quality.cjs: automatic scene-quality checks from a saved scene.json (what dumpScene wrote). No page, no model.
//   node tools/build-bench/quality.cjs <out-dir>     prints one line per saved run and writes quality.json beside each scene
// quality(dump, page?) -> { metrics, flags }. A flag is a finding to read, not a score: intended floating coins or
// bands that overlap inside one group are normal, so the numbers are listed beside the build's own checklist score.
const fs = require('fs');
const path = require('path');

const DEFAULT_NAME = /^(box|cube|sphere|cylinder|cone|plane|mesh|group|object|torus|capsule|light|point ?light)[ _.-]?\d*$/i;
const GROUND_SPAN = 12; // a mesh this wide (x or z) and flat is a ground, exempt from sunk / overlap / scale checks
const EPS = 0.05;

const size = (b) => [b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]];
const vol = (b) => { const s = size(b); return Math.max(s[0], 0) * Math.max(s[1], 0) * Math.max(s[2], 0); };
function inter(a, b) {
	const lo = [0, 1, 2].map((i) => Math.max(a[0][i], b[0][i]));
	const hi = [0, 1, 2].map((i) => Math.min(a[1][i], b[1][i]));
	return vol([lo, hi]) * (hi.every((v, i) => v > lo[i]) ? 1 : 0);
}
const xzOverlap = (a, b) => a[0][0] < b[1][0] - EPS && b[0][0] < a[1][0] - EPS && a[0][2] < b[1][2] - EPS && b[0][2] < a[1][2] - EPS;

function quality(d, page = {}) {
	const objs = d.objects || [];
	const byId = new Map(objs.map((o) => [o.uuid, o]));
	const kids = new Map();
	for (const o of objs) if (o.parent) (kids.get(o.parent) || kids.set(o.parent, []).get(o.parent)).push(o);
	const top = (o) => { let c = o; while (c.parent && byId.has(c.parent)) c = byId.get(c.parent); return c.uuid; };
	const depth = (o) => { let n = 0, c = o; while (c.parent && byId.has(c.parent)) { c = byId.get(c.parent); n++; } return n; };
	const meshes = objs.filter((o) => o.box && o.visible !== false);
	const lights = objs.filter((o) => /Light$/.test(o.type));
	const groups = objs.filter((o) => !o.box && !/Light$|Camera$/.test(o.type) && !o.geo);
	const isGround = (o) => { const s = size(o.box); return Math.max(s[0], s[2]) >= GROUND_SPAN && s[1] < Math.max(s[0], s[2]) * 0.2; };

	const flags = [];
	const flag = (id, ok, why, list) => flags.push({ id, ok, why, ...(list && list.length ? { items: list.slice(0, 6) } : {}) });
	const named = (o) => o.name || o.uuid.slice(0, 6);

	// floating: bottom above the ground and no other mesh's top meets it under it (not a ground itself)
	const floating = meshes.filter((o) => {
		if (isGround(o) || o.box[0][1] <= EPS) return false;
		return !meshes.some((p) => p !== o && Math.abs(p.box[1][1] - o.box[0][1]) <= EPS * 2 && xzOverlap(o.box, p.box)) &&
			!meshes.some((p) => p !== o && p.box[0][1] <= o.box[0][1] + EPS && p.box[1][1] >= o.box[0][1] - EPS && xzOverlap(o.box, p.box));
	});
	flag('floating', floating.length === 0, `${floating.length} mesh(es) with nothing under them above the ground`, floating.map(named));
	const sunk = meshes.filter((o) => !isGround(o) && o.box[1][1] < -EPS);
	flag('sunk', sunk.length === 0, `${sunk.length} mesh(es) wholly below the ground plane`, sunk.map(named));

	// overlapping: two meshes of DIFFERENT top-level objects sharing more than half of the smaller one's volume
	const overlaps = [];
	for (let i = 0; i < meshes.length; i++) for (let j = i + 1; j < meshes.length; j++) {
		const a = meshes[i], b = meshes[j];
		if (isGround(a) || isGround(b) || top(a) === top(b)) continue;
		const v = Math.min(vol(a.box), vol(b.box));
		if (v > 1e-6 && inter(a.box, b.box) / v > 0.5) overlaps.push(`${named(a)} / ${named(b)}`);
	}
	flag('overlap', overlaps.length === 0, `${overlaps.length} pair(s) of separate objects sharing over half the smaller one's volume`, overlaps);

	// odd scale: a dimension under 1 cm or over 100 m (a ground is exempt on the large side); the scene wider than 300 m
	const odd = meshes.filter((o) => { const s = size(o.box); const m = Math.min(...s), M = Math.max(...s); return M > 0 && (m < 0.01 && M < 0.01 || M < 0.02 || (!isGround(o) && M > 100)); });
	let lo = Infinity, hi = -Infinity;
	for (const o of meshes) for (const i of [0, 2]) { lo = Math.min(lo, o.box[0][i]); hi = Math.max(hi, o.box[1][i]); }
	const spread = meshes.length ? hi - lo : 0;
	flag('scale', odd.length === 0 && spread <= 300, `${odd.length} object(s) tiny (< 2 cm) or huge (> 100 m); scene spans ${Math.round(spread * 10) / 10} m`, odd.map(named));

	// empty groups: a group-like object with nothing under it
	const empty = groups.filter((o) => !(kids.get(o.uuid) || []).length);
	flag('empty-groups', empty.length === 0, `${empty.length} group(s) with no children`, empty.map(named));

	// naming + hierarchy
	const nameable = objs.filter((o) => o.box || !/Light$|Camera$/.test(o.type) || true);
	const defaults = nameable.filter((o) => !o.name || DEFAULT_NAME.test(o.name));
	const sib = new Map();
	for (const o of objs) { const k = (o.parent || '') + '|' + (o.name || ''); sib.set(k, (sib.get(k) || 0) + 1); }
	const dupes = [...sib.entries()].filter(([k, n]) => n > 1 && !k.endsWith('|')).map(([k]) => k.split('|')[1]);
	flag('naming', defaults.length <= Math.ceil(nameable.length * 0.25), `${defaults.length} of ${nameable.length} objects keep a default name; ${dupes.length} sibling name(s) repeated`, defaults.map(named));
	const topLevel = objs.filter((o) => !o.parent);
	const maxDepth = objs.reduce((m, o) => Math.max(m, depth(o)), 0);
	flag('hierarchy', !(topLevel.length > 12 && maxDepth === 0), `${topLevel.length} top-level objects, deepest nesting ${maxDepth}${topLevel.length > 12 && maxDepth === 0 ? ' (a flat pile: group related parts)' : ''}`);

	// logic: the app's own validate_scene and the node lint, plus whether any flow exists at all
	const issues = (d.validate && d.validate.issues) || [];
	const errs = issues.filter((i) => i.level === 'error');
	const graphs = d.flow && d.flow.graphs ? Object.keys(d.flow.graphs).length : 0;
	const nodes = d.flow && Array.isArray(d.flow.nodes) ? d.flow.nodes.length : d.flow && d.flow.nodes ? Object.keys(d.flow.nodes).length : 0;
	flag('logic-valid', d.validate ? errs.length === 0 && !(d.lintErrors > 0) : true, d.validate ? `${errs.length} validate error(s), ${issues.length - errs.length} warning(s), ${d.lintErrors || 0} lint error(s)` : 'validate_scene not available', errs.map((i) => i.code));

	// listing facts: triangles (faces), materials (type + colour), draw calls (page value when measured, else visible meshes)
	const lst = (d.listing && d.listing.objects) || [];
	const tris = lst.reduce((n, o) => n + ((o.mesh && o.mesh.faceCount) || 0), 0);
	const mats = new Set(lst.filter((o) => o.materialType).map((o) => o.materialType + '|' + (o.color || '')));
	// the renderer's counter only counts when it saw the scene's meshes (a last post pass resets it to one call)
	const okCalls = page.drawCalls != null && page.drawCalls >= meshes.length;
	const metrics = {
		objects: objs.length, meshes: meshes.length, lights: lights.length, groups: groups.length,
		triangles: okCalls && page.triangles != null ? page.triangles : tris, listing_triangles: tris, materials: mats.size,
		draw_calls: okCalls ? page.drawCalls : meshes.length, draw_calls_measured: okCalls,
		flow_graphs: graphs, flow_nodes: nodes, max_depth: maxDepth, top_level: topLevel.length, extent_m: Math.round(spread * 10) / 10
	};
	return { metrics, flags, flagged: flags.filter((f) => !f.ok).map((f) => f.id) };
}

module.exports = { quality };

if (require.main === module) {
	const dir = process.argv[2];
	if (!dir) { console.error('usage: quality.cjs <out-dir>'); process.exit(64); }
	for (const name of fs.readdirSync(dir).sort()) {
		const f = path.join(dir, name, 'scene.json');
		if (!fs.existsSync(f)) continue;
		const q = quality(JSON.parse(fs.readFileSync(f, 'utf8')), fs.existsSync(path.join(dir, name, 'page.json')) ? JSON.parse(fs.readFileSync(path.join(dir, name, 'page.json'), 'utf8')) : {});
		fs.writeFileSync(path.join(dir, name, 'quality.json'), JSON.stringify(q, null, 1));
		const m = q.metrics;
		console.log(`${name}: objects ${m.objects} tris ${m.triangles} mats ${m.materials} draw ${m.draw_calls} flagged [${q.flagged.join(', ')}]`);
	}
}
