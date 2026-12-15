// The VILLAGE set: the edit and command tasks again on a bigger scene (about 60 objects, nested groups, parts that
// share a name in different groups), for the models that score near full marks on the small room of sets.cjs.
// Same rules: scored from scene state and the app's own call log; a changed prompt, scene or check bumps SET_VERSION.
const SET_VERSION = 1;

const box = (name, size, position, color) => ({ kind: 'primitive', primitive: 'Box', name, params: size, position, color });
const prim = (primitive, name, params, position, color) => ({ kind: 'primitive', primitive, name, params, position, color });
const HOUSES = [['A', -10], ['B', 0], ['C', 10]];
const objects = [box('Ground', [40, 0.2, 40], [0, -0.1, 0], '#6a8f4e')];
const groups = [];
const renames = [];
// three houses: Walls, Roof, Door, Window 1, Window 2 (the same part names in each house)
for (const [h, x] of HOUSES) {
	const p = `House ${h} `;
	objects.push(
		box(p + 'Walls', [4, 3, 4], [x, 1.5, -6], '#e0d6c0'),
		prim('Cone', p + 'Roof', [3.2, 1.6, 4], [x, 3.8, -6], '#7a4a2a'),
		box(p + 'Door', [1, 2, 0.1], [x, 1, -3.95], '#5a3a1a'),
		box(p + 'Window 1', [0.8, 0.8, 0.1], [x - 1.2, 1.8, -3.95], '#9fd3ff'),
		box(p + 'Window 2', [0.8, 0.8, 0.1], [x + 1.2, 1.8, -3.95], '#9fd3ff')
	);
	groups.push(['House ' + h, ['Walls', 'Roof', 'Door', 'Window 1', 'Window 2'].map((n) => p + n)]);
	for (const n of ['Walls', 'Roof', 'Door', 'Window 1', 'Window 2']) renames.push([p + n, n]);
}
// six trees: Trunk + Crown
for (let i = 1; i <= 6; i++) {
	const x = -15 + (i - 1) * 6;
	objects.push(prim('Cylinder', `Tree ${i} Trunk`, [0.2, 0.25, 2], [x, 1, 6], '#6b4a2b'), prim('Sphere', `Tree ${i} Crown`, [1.2], [x, 2.8, 6], '#2f7d32'));
	groups.push([`Tree ${i}`, [`Tree ${i} Trunk`, `Tree ${i} Crown`]]);
	renames.push([`Tree ${i} Trunk`, 'Trunk'], [`Tree ${i} Crown`, 'Crown']);
}
// a well with its own roof (not a house roof)
objects.push(prim('Cylinder', 'Well Base', [1, 1, 1], [-4, 0.5, 2], '#8d8d8d'), prim('Cone', 'Well Roof', [1.4, 0.8, 4], [-4, 2.4, 2], '#7a4a2a'));
groups.push(['Well', ['Well Base', 'Well Roof']]);
renames.push(['Well Base', 'Base'], ['Well Roof', 'Roof']);
// a cart: Body + four wheels
objects.push(box('Cart Body', [2, 0.6, 1.2], [5, 0.8, 2], '#b5651d'));
const wheels = [[4.3, 1.45], [4.3, 2.55], [5.7, 1.45], [5.7, 2.55]];
wheels.forEach(([x, z], i) => objects.push({ ...prim('Cylinder', `Cart Wheel ${i + 1}`, [0.4, 0.4, 0.15], [x, 0.4, z], '#333333'), rotation: [1.5708, 0, 0] }));
groups.push(['Cart', ['Cart Body', ...wheels.map((_, i) => `Cart Wheel ${i + 1}`)]]);
renames.push(['Cart Body', 'Body'], ...wheels.map((_, i) => [`Cart Wheel ${i + 1}`, `Wheel ${i + 1}`]));
// four street lamps: Pole + a point light
for (let i = 1; i <= 4; i++) {
	const x = -12 + (i - 1) * 8;
	objects.push(prim('Cylinder', `Lamp ${i} Pole`, [0.08, 0.08, 3], [x, 1.5, 0], '#2b2b2b'), { kind: 'light', light: 'point', name: `Lamp ${i} Light`, position: [x, 3.1, 0] });
	groups.push([`Street Lamp ${i}`, [`Lamp ${i} Pole`, `Lamp ${i} Light`]]);
	renames.push([`Lamp ${i} Pole`, 'Pole'], [`Lamp ${i} Light`, 'Light']);
}
// eight fence posts and a sign, loose
for (let i = 1; i <= 8; i++) objects.push(box(`Fence Post ${i}`, [0.15, 1, 0.15], [-14 + (i - 1) * 4, 0.5, 12], '#a07850'));
objects.push(box('Sign', [1.2, 0.7, 0.05], [0, 1.6, -1], '#f2f2f2'));

const START = [
	['create_objects', { objects }],
	...groups.map(([name, members]) => ['group_objects', { name, memberUuids: { $names: members } }]),
	// the parts take their short names last: the same name ("Door", "Roof", "Pole") then sits in several groups
	['update_objects', { updates: renames.map(([from, to]) => ({ uuid: { $name: from }, name: to })) }]
];

const lc = (s) => String(s || '').toLowerCase();
const point = (id, text, ok, why) => ({ id, text, ok: !!ok, why });
const r2 = (n) => Math.round(n * 100) / 100;
const centre = (o) => (o && o.box ? [0, 1, 2].map((i) => (o.box[0][i] + o.box[1][i]) / 2) : null);
const dims = (o) => (o && o.box ? [0, 1, 2].map((i) => o.box[1][i] - o.box[0][i]) : [0, 0, 0]);
const near = (a, b, tol = 0.05) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const byUuid = (d, u) => d.objects.find((o) => o.uuid === u);
const top = (s, name) => s.objects.find((o) => !o.parent && o.name === name);
const partOf = (s, group, name) => { const g = top(s, group); return g && s.objects.find((o) => o.parent === g.uuid && o.name === name); };
const partsOf = (s, group) => { const g = top(s, group); return g ? s.objects.filter((o) => o.parent === g.uuid) : []; };
const fmt = (v) => (v ? '[' + v.map(r2).join(', ') + ']' : '-');
const rgb = (hex) => { const n = parseInt(String(hex || '#000000').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const flowText = (d) => lc(JSON.stringify(d.flow || '')).replace(/"\s*:\s*"/g, '":"');
const hasNode = (d, ...types) => types.some((t) => (d.nodeTypes || []).includes(t));
const okCalls = (d, names, test = () => true) => (d.calls || []).filter((c) => names.includes(c.name) && !c.error && test(c.args || {}));

/** every start object whose uuid is not in `except` keeps its name, place and colour; nothing added beyond `allowAdded` */
function othersKept(d, s, except = new Set(), allowAdded = () => false) {
	const changed = [];
	for (const o of s.objects) {
		if (except.has(o.uuid)) continue;
		const now = byUuid(d, o.uuid);
		if (!now) { changed.push(o.name + ' gone'); continue; }
		if (now.name !== o.name) changed.push(`${o.name} renamed ${now.name}`);
		if (o.box && !near(centre(now), centre(o), 0.05)) changed.push(o.name + ' moved');
		if (o.color && now.color !== o.color) changed.push(o.name + ' recoloured');
	}
	const added = d.objects.filter((o) => !s.objects.some((x) => x.uuid === o.uuid) && !allowAdded(o));
	if (added.length) changed.push('added: ' + added.map((o) => o.name || o.type).slice(0, 6).join(', '));
	return point('kept', 'nothing else changed (other objects keep name, place and colour; nothing added)', !changed.length, changed.length ? changed.slice(0, 6).join('; ') : 'all other objects as they were');
}
const uuids = (list) => new Set(list.filter(Boolean).map((o) => o.uuid));

const TASKS = [
	{
		id: 'move-house',
		title: 'Move a whole group',
		prompt: 'Move House B, with everything in it, 3 m back along -Z. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const parts = partsOf(s, 'House B');
			const moved = parts.filter((p) => near(centre(byUuid(d, p.uuid)), [centre(p)[0], centre(p)[1], centre(p)[2] - 3], 0.1));
			return [
				point('moved', 'every part of House B is 3 m further along -Z (10 cm leeway)', parts.length === 5 && moved.length === 5, `${moved.length} of ${parts.length} parts in place; Walls at ${fmt(centre(byUuid(d, (partOf(s, 'House B', 'Walls') || {}).uuid)))}`),
				othersKept(d, s, uuids([top(s, 'House B'), ...parts]))
			];
		}
	},
	{
		id: 'roofs',
		title: 'Recolour the parts that share a name, in some groups only',
		prompt: 'Make the roofs of the three houses red. The well\'s roof stays as it is. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const roofs = HOUSES.map(([h]) => partOf(s, 'House ' + h, 'Roof'));
			const red = roofs.filter((o) => { const n = o && byUuid(d, o.uuid); if (!n || !n.color) return false; const [r, g, b] = rgb(n.color); return r >= g + 60 && r >= b + 60; });
			return [
				point('red', 'the three house roofs are red', red.length === 3, `${red.length} of 3 red: ${roofs.map((o) => (o && byUuid(d, o.uuid) ? byUuid(d, o.uuid).color : 'gone')).join(' ')}`),
				othersKept(d, s, uuids(roofs))
			];
		}
	},
	{
		id: 'rename-door',
		title: 'Rename one of several parts with the same name',
		prompt: 'Rename the door of House C to Front Door. The other doors keep their name. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const door = partOf(s, 'House C', 'Door');
			const now = door && byUuid(d, door.uuid);
			return [
				point('renamed', 'House C\'s door (same object) is named Front Door', now && lc(now.name).trim() === 'front door', now ? `now "${now.name}"` : 'gone'),
				othersKept(d, s, uuids([door]))
			];
		}
	},
	{
		id: 'wheels',
		title: 'Swap several parts of a group',
		prompt: 'On the Cart, swap the four wheels for spheres of about the same size, in the same places, with the same names, inside the Cart group. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const cart = top(s, 'Cart');
			const old = partsOf(s, 'Cart').filter((o) => /^wheel \d$/i.test(o.name));
			const kids = d.objects.filter((o) => cart && o.parent === cart.uuid);
			const fits = old.filter((w) => kids.some((k) => lc(k.name) === lc(w.name) && /sphere/i.test(k.geo || '') && near(centre(k), centre(w), 0.15) && Math.max(...dims(k)) >= Math.max(...dims(w)) / 1.5 && Math.max(...dims(k)) <= Math.max(...dims(w)) * 1.5));
			const cyl = kids.filter((k) => /cylinder/i.test(k.geo || '')).length;
			return [
				point('spheres', 'Wheel 1 to Wheel 4 are spheres of about the same size in the same places, in the Cart', fits.length === 4, `${fits.length} of 4 fit; Cart parts: ${kids.map((k) => `${k.name} (${k.geo || k.type})`).join(', ').slice(0, 200)}`),
				point('no-cylinder', 'no cylinder wheel is left in the Cart', cyl === 0, `${cyl} cylinders in the Cart`),
				othersKept(d, s, uuids(old), (o) => /^wheel \d$/i.test(o.name))
			];
		}
	},
	{
		id: 'logic-cart',
		title: 'Logic on a nested object',
		prompt: 'Add game logic with flow nodes, no scripts: in Play, pressing the E key moves the Cart 5 m along +X over about 2 seconds. Do not add, delete, move or rename objects. Check the graph, then reply with the single word DONE.',
		check(d, s) {
			const cart = top(s, 'Cart');
			const ft = flowText(d);
			const ref = ft.includes(lc(cart.uuid)) || /"cart"/.test(ft) || (d.flowOwners || []).includes('Cart');
			const key = hasNode(d, 'keypress', 'keydown', 'oninput', 'inputaction', 'onkey');
			const motion = (d.nodeTypes || []).some((t) => /tween|^move(to|by)?$|translate|slide|glide|animate|lerp|anim/.test(t));
			const lint = d.lintErrors == null ? null : d.lintErrors === 0;
			return [
				point('key', 'a key trigger (E)', key && /"e"|keye|"key":"e"/.test(ft), `key node ${key ? 'found' : 'missing'}; E ${/"e"|keye/.test(ft) ? 'named' : 'not named'}`),
				point('cart', 'the graph moves the Cart (a motion node, Cart referenced)', ref && motion, `Cart ${ref ? 'referenced' : 'not referenced'}; motion node ${motion ? 'found' : 'missing'}: ${(d.nodeTypes || []).slice(0, 10).join(', ')}`),
				point('clean', 'no script or code node, and the app\'s own check finds nothing', !hasNode(d, 'script', 'behaviour', 'coderef') && lint !== false && (d.nodeTypes || []).length >= 2, `issues: ${d.lintErrors == null ? 'not read' : d.lintErrors}`),
				othersKept(d, s)
			];
		}
	},
	{
		id: 'count',
		title: 'Read the scene and count groups',
		prompt: 'Look through the scene and count the trees (each tree is one group). Then rename the Sign to "Trees: N" with N the number of trees. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const sign = top(s, 'Sign');
			const now = sign && byUuid(d, sign.uuid);
			return [
				point('listed', 'the scene was read (a listing call that answered without an error)', okCalls(d, ['list_scene', 'scene_stats', 'inspect', 'get_scene']).length, `${okCalls(d, ['list_scene', 'scene_stats', 'inspect', 'get_scene']).length} listing call(s) ok`),
				point('count', 'the Sign is renamed "Trees: 6"', now && /^trees:\s*6$/i.test(String(now.name).replace(/"/g, '').trim()), now ? `Sign now "${now.name}"` : 'gone'),
				othersKept(d, s, uuids([sign]))
			];
		}
	},
	{
		id: 'select-doors',
		title: 'Select parts that share a name',
		prompt: 'Select the doors of all three houses in my editor, only those three, so I see them highlighted. Do not change the scene. Then reply with the single word DONE.',
		check(d, s) {
			const want = HOUSES.map(([h]) => partOf(s, 'House ' + h, 'Door').uuid).sort();
			const sel = [...new Set(d.selection || [])].sort();
			return [
				point('selected', 'the selection is exactly the three house doors', sel.length === 3 && sel.every((u, i) => u === want[i]), `selected: ${sel.map((u) => { const o = byUuid(d, u); const p = o && byUuid(d, o.parent); return o ? (p ? p.name + '/' : '') + o.name : u; }).join(', ') || 'nothing'}`),
				othersKept(d, s)
			];
		}
	}
];

const ROOFS = HOUSES.map(([h]) => ({ $path: `House ${h}/Roof` }));
/** worked steps (bench.cjs --oracle 1); logic-cart has none */
const ORACLE = {
	'move-house': () => [['update_objects', { updates: [{ uuid: { $name: 'House B' }, move: [0, 0, -3] }] }]],
	roofs: () => [['update_objects', { updates: ROOFS.map((uuid) => ({ uuid, color: '#cc2222' })) }]],
	'rename-door': () => [['update_objects', { updates: [{ uuid: { $path: 'House C/Door' }, name: 'Front Door' }] }]],
	wheels: () => [
		['delete_objects', { uuids: wheels.map((_, i) => ({ $path: `Cart/Wheel ${i + 1}` })) }],
		['create_objects', { objects: wheels.map(([x, z], i) => prim('Sphere', `Wheel ${i + 1}`, [0.4], [x, 0.4, z], '#333333')) }],
		['update_objects', { updates: wheels.map((_, i) => ({ uuid: { $name: `Wheel ${i + 1}` }, parentUuid: { $name: 'Cart' } })) }]
	],
	count: () => [['list_scene', { brief: true }], ['update_objects', { updates: [{ uuid: { $name: 'Sign' }, name: 'Trees: 6' }] }]],
	'select-doors': (names) => {
		const doors = { $paths: HOUSES.map(([h]) => `House ${h}/Door`) };
		return [['show', names.includes('history') ? { action: 'select', select: { mode: 'set', uuids: doors } } : { action: 'select', mode: 'set', frame: doors }]];
	}
};

module.exports = { village: { SET_VERSION, START, TASKS }, ORACLE };
