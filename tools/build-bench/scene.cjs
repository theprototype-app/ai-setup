// scene.cjs: what a page holds after a build (runs IN the page, through the app's test hooks).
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
		const either = async (...tries) => { let r; for (const [n, a] of tries) { r = await tool(n, a); if (!(r && r.error)) return r; } return r; };
		const hud = await either(['list_hud', {}], ['hud', { action: 'list' }]);
		const validate = await either(['validate_scene', {}], ['run', { action: 'validate' }]);
		const listing = await tool('list_scene', { limit: 500 });
		const messages = await read(v1.aiAssistant.aiMessages);
		return { objects, flow, sceneFlow, hud, validate, listing, messages: (messages || []).map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 4000) })) };
	})();
}

module.exports = { dumpScene };
