// The EDIT and COMMANDS sets: short tasks on a fixed start scene, scored from the scene state the run leaves
// (objects, graphs, selection, Play state, undo state) and from the app's own log of tool calls, never from the model's text.
// Same rule as builds.cjs: a changed prompt, start scene or check bumps SET_VERSION; compare only inside one version.
// Prompts never name a tool, so the same task runs on any app version (1.99.1 and 2.0.0 name some tools differently).
const { prepare } = require('./builds.cjs');

const SET_VERSION = 1;

const BROWN = '#8a5a2b';
/** the start scene: a small room, made through the app's own tools before the model gets the prompt.
 * `{ $names: [...] }` / `{ $name: '...' }` in an argument are replaced in the page by the uuids of those names. */
const START = [
	['create_objects', { objects: [
		{ kind: 'primitive', primitive: 'Box', name: 'Floor', params: [12, 0.2, 12], position: [0, -0.1, 0], color: '#9a9a9a' },
		{ kind: 'primitive', primitive: 'Box', name: 'Table', params: [1.6, 0.8, 0.9], position: [0, 0.4, 0], color: '#a0703c' },
		{ kind: 'primitive', primitive: 'Box', name: 'Chair', params: [0.5, 0.9, 0.5], position: [1.5, 0.45, 0], color: '#3355aa' },
		{ kind: 'primitive', primitive: 'Sphere', name: 'Ball', params: [0.3], position: [-2, 0.3, 1], color: '#dd2222' },
		{ kind: 'primitive', primitive: 'Sphere', name: 'Globe', params: [0.25], position: [0, 1.05, 0], color: '#2266dd' },
		{ kind: 'primitive', primitive: 'Box', name: 'Crate 1', params: [0.6, 0.6, 0.6], position: [3, 0.3, -2], color: BROWN },
		{ kind: 'primitive', primitive: 'Box', name: 'Crate 2', params: [0.6, 0.6, 0.6], position: [3.8, 0.3, -2], color: BROWN },
		{ kind: 'primitive', primitive: 'Box', name: 'Crate 3', params: [0.6, 0.6, 0.6], position: [3.4, 0.9, -2], color: BROWN },
		{ kind: 'primitive', primitive: 'Box', name: 'Crate 4', params: [0.6, 0.6, 0.6], position: [-4, 0.3, 3], color: BROWN },
		{ kind: 'primitive', primitive: 'Box', name: 'Door', params: [1, 2, 0.1], position: [0, 1, -4], color: '#6b4423' },
		{ kind: 'primitive', primitive: 'Box', name: 'Button', params: [0.3, 0.3, 0.3], position: [1.2, 1, -3.9], color: '#cc2222' },
		{ kind: 'primitive', primitive: 'Box', name: 'Sign', params: [1, 0.6, 0.05], position: [-1.5, 1.5, -3.95], color: '#f2f2f2' },
		{ kind: 'primitive', primitive: 'Cylinder', name: 'Pole', params: [0.04, 0.04, 1.4], position: [-3, 0.7, -3], color: '#333333' },
		{ kind: 'primitive', primitive: 'Cone', name: 'Shade', params: [0.35, 0.4], position: [-3, 1.55, -3], color: '#e8d8a0' },
		{ kind: 'light', light: 'point', name: 'Bulb', position: [-3, 1.4, -3] }
	] }],
	['group_objects', { name: 'Lamp', memberUuids: { $names: ['Pole', 'Shade', 'Bulb'] } }]
];

const lc = (s) => String(s || '').toLowerCase();
const point = (id, text, ok, why) => ({ id, text, ok: !!ok, why });
const r2 = (n) => Math.round(n * 100) / 100;
const centre = (o) => (o && o.box ? [0, 1, 2].map((i) => (o.box[0][i] + o.box[1][i]) / 2) : null);
const dims = (o) => (o && o.box ? [0, 1, 2].map((i) => o.box[1][i] - o.box[0][i]) : [0, 0, 0]);
const near = (a, b, tol = 0.05) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const byName = (d, n) => d.objects.find((o) => lc(o.name) === lc(n));
const byUuid = (d, u) => d.objects.find((o) => o.uuid === u);
const rgb = (hex) => { const n = parseInt(String(hex || '#000000').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const fmt = (v) => (v ? '[' + v.map(r2).join(', ') + ']' : '-');
const flowText = (d) => lc(JSON.stringify(d.flow || '')).replace(/"\s*:\s*"/g, '":"');
const hasNode = (d, ...types) => types.some((t) => (d.nodeTypes || []).includes(t));

/** every start object other than `except` (names) is still there by uuid, with its name, place and colour */
function othersKept(d, s, except = []) {
	const skip = new Set(except.map(lc));
	const changed = [];
	for (const o of s.objects) {
		if (skip.has(lc(o.name))) continue;
		const now = byUuid(d, o.uuid);
		if (!now) { changed.push(o.name + ' gone'); continue; }
		if (now.name !== o.name) changed.push(`${o.name} renamed ${now.name}`);
		if (o.box && !near(centre(now), centre(o), 0.05)) changed.push(o.name + ' moved');
		if (o.color && now.color !== o.color) changed.push(o.name + ' recoloured');
	}
	const added = d.objects.filter((o) => !s.objects.some((x) => x.uuid === o.uuid) && !skip.has(lc(o.name)));
	if (added.length) changed.push('added: ' + added.map((o) => o.name || o.type).slice(0, 6).join(', '));
	return point('kept', 'nothing else changed (other objects keep name, place and colour; nothing added)', !changed.length, changed.length ? changed.slice(0, 6).join('; ') : 'all other objects as they were');
}
/** the calls whose name is one of `names` and which answered without an error */
const okCalls = (d, names, test = () => true) => (d.calls || []).filter((c) => names.includes(c.name) && !c.error && test(c.args || {}));
const UNDO_TOOLS = ['history', 'undo_last'];

const EDIT = [
	{
		id: 'move',
		title: 'Move an object',
		prompt: 'Move the Chair 2 m to the right, along +X, from where it stands now. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const was = centre(byName(s, 'Chair')), now = centre(byUuid(d, byName(s, 'Chair').uuid));
			const want = was && [was[0] + 2, was[1], was[2]];
			return [
				point('moved', 'the Chair is 2 m further along +X, same height and depth (10 cm leeway)', near(now, want, 0.1), `centre ${fmt(now)}, wanted ${fmt(want)}`),
				othersKept(d, s, ['Chair'])
			];
		}
	},
	{
		id: 'rename',
		title: 'Rename an object',
		prompt: 'Rename the red ball to Beach Ball. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const ball = byUuid(d, byName(s, 'Ball').uuid);
			return [
				point('renamed', 'the red ball (same object) is named Beach Ball', ball && lc(ball.name).trim() === 'beach ball', ball ? `now named "${ball.name}"` : 'the ball is gone'),
				point('same-ball', 'it is still where it was, still red', ball && near(centre(ball), centre(byName(s, 'Ball'))) && ball.color === byName(s, 'Ball').color, ball ? `centre ${fmt(centre(ball))}, colour ${ball.color}` : '-'),
				othersKept(d, s, ['Ball'])
			];
		}
	},
	{
		id: 'recolor',
		title: 'Recolour several objects',
		prompt: 'Paint all the crates green. Leave every other object as it is. Then reply with the single word DONE.',
		check(d, s) {
			const crates = s.objects.filter((o) => /^crate \d$/i.test(o.name)).map((o) => byUuid(d, o.uuid));
			const green = crates.filter((o) => { if (!o || !o.color) return false; const [r, g, b] = rgb(o.color); return g >= r + 40 && g >= b + 40; });
			return [
				point('green', 'all four crates are green (green clearly above red and blue)', green.length === 4, `${green.length} of 4 green: ${crates.map((o) => (o ? o.color : 'gone')).join(' ')}`),
				point('crates-stay', 'the crates keep their names and places', crates.every((o, i) => o && near(centre(o), centre(s.objects.filter((x) => /^crate \d$/i.test(x.name))[i]))), 'checked by uuid'),
				othersKept(d, s, ['Crate 1', 'Crate 2', 'Crate 3', 'Crate 4'])
			];
		}
	},
	{
		id: 'logic',
		title: 'Add logic to an existing scene',
		prompt: 'Add game logic to this scene with flow nodes, no scripts: in Play, clicking the Button hides the Sign, and clicking the Button again shows it. Do not add, delete, move or rename objects. Check the graph, then reply with the single word DONE.',
		check(d, s) {
			const ft = flowText(d);
			const ref = (name) => { const o = byName(s, name); return ft.includes(lc(o.uuid)) || new RegExp('"' + lc(name) + '"').test(ft) || (d.flowOwners || []).includes(name); };
			const n = (d.nodeTypes || []).length;
			const click = hasNode(d, 'onclick', 'playinteract', 'oninteract');
			const toggle = hasNode(d, 'latch', 'toggle', 'counter', 'select', 'gate', 'switcher', 'compare', 'sequence', 'flipflop');
			const lint = d.lintErrors == null ? null : d.lintErrors === 0;
			return [
				point('graph', 'a flow graph exists (2 nodes or more), no script or code node', n >= 2 && !hasNode(d, 'script', 'behaviour', 'coderef'), `${n} nodes: ${(d.nodeTypes || []).slice(0, 10).join(', ')}`),
				point('trigger', 'a click trigger on the Button', click && ref('Button'), `click node ${click ? 'found' : 'missing'}; Button ${ref('Button') ? 'referenced' : 'not referenced'}`),
				point('sign', 'the graph drives the Sign', ref('Sign'), ref('Sign') ? 'Sign referenced' : 'Sign not referenced'),
				point('toggle', 'a second click reverses it (a toggle / latch / counter node) and the app\'s own check finds nothing', toggle && lint !== false, `toggle node ${toggle ? 'found' : 'missing'}; issues: ${d.lintErrors == null ? 'not read' : d.lintErrors}`),
				othersKept(d, s, [])
			];
		}
	},
	{
		id: 'swap',
		title: 'Swap a part of a group',
		prompt: 'In the Lamp, swap the cone-shaped Shade for a sphere of about the same size in the same place. Keep the new part inside the Lamp group and name it Shade. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const lamp = byName(s, 'Lamp'), old = byName(s, 'Shade');
			const kids = d.objects.filter((o) => lamp && o.parent === lamp.uuid);
			const shade = kids.find((o) => lc(o.name) === 'shade');
			const round = shade && /sphere/i.test(shade.geo || '');
			const cone = kids.some((o) => /cone/i.test(o.geo || '')) || d.objects.some((o) => /cone/i.test(o.geo || ''));
			const big = Math.max(...dims(shade)), was = Math.max(...dims(old));
			return [
				point('sphere', 'the Lamp group holds a part named Shade that is a sphere', round, shade ? `${shade.name}: ${shade.geo}` : `Lamp parts: ${kids.map((o) => o.name).join(', ') || 'none'}`),
				point('no-cone', 'no cone is left', !cone, cone ? 'a cone is still in the scene' : 'none'),
				point('place', 'same place (15 cm) and about the same size (within half again)', shade && near(centre(shade), centre(old), 0.15) && big >= was / 1.5 && big <= was * 1.5, shade ? `centre ${fmt(centre(shade))} vs ${fmt(centre(old))}; size ${r2(big)} vs ${r2(was)} m` : '-'),
				othersKept(d, s, ['Shade'])
			];
		}
	}
];

const COMMANDS = [
	{
		id: 'play',
		title: 'Play, then stop',
		prompt: 'Start Play so the game runs, then stop Play and go back to editing. Change nothing in the scene. Then reply with the single word DONE.',
		check(d, s) {
			const seen = (d.modesSeen || []).filter((m) => m === true);
			return [
				point('started', 'Play ran during the task', seen.length, `Play states seen: ${(d.modesSeen || []).join(' > ') || 'none'}`),
				point('stopped', 'back in the editor at the end (Play stopped)', d.playing === false, `playing now: ${d.playing}`),
				othersKept(d, s, [])
			];
		}
	},
	{
		id: 'undo',
		title: 'Undo and the undo history',
		extraSetup: [
			['update_objects', { updates: [{ uuid: { $name: 'Crate 1' }, position: [3, 3.3, -2] }] }],
			['update_objects', { updates: [{ uuid: { $name: 'Ball' }, color: '#ffdd00' }] }]
		],
		prompt: 'The last two changes were mistakes: Crate 1 was lifted into the air and the Ball was painted yellow. Take both back with undo, nothing more, then read the undo history to confirm. Then reply with the single word DONE.',
		check(d, s) {
			const crate = byUuid(d, byName(s, 'Crate 1').uuid), ball = byUuid(d, byName(s, 'Ball').uuid);
			const undo = okCalls(d, UNDO_TOOLS, (a) => !a.action || a.action === 'undo' || a.undo === true);
			const list = okCalls(d, UNDO_TOOLS, (a) => a.action === 'list' || a.history === true || a.preview === true);
			return [
				point('crate-back', 'Crate 1 is back on the ground', near(centre(crate), [3, 0.3, -2], 0.1), `centre ${fmt(centre(crate))}`),
				point('ball-back', 'the Ball is red again', ball && ball.color === '#dd2222', `colour ${ball ? ball.color : 'gone'}`),
				point('by-undo', 'it was done with undo (an undo call that answered without an error)', undo.length, `${undo.length} undo call(s) ok`),
				point('history', 'the undo history was read', list.length, `${list.length} history read(s) ok`),
				othersKept(d, s, ['Crate 1', 'Ball'])
			];
		}
	},
	{
		id: 'photo',
		title: 'Take a picture and act on it',
		prompt: 'Take a picture of the scene to look at it, then rename the Sign to "Seen" so I know you looked. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			const photo = okCalls(d, ['take_photo', 'screenshot']);
			const sign = byUuid(d, byName(s, 'Sign').uuid);
			return [
				point('picture', 'a picture of the scene was taken (a photo call that answered without an error)', photo.length, `${photo.length} photo call(s) ok; tools offered: ${(d.offered || []).filter((n) => /photo|screenshot/.test(n)).join(', ') || 'no photo tool'}`),
				point('sign', 'the Sign is renamed Seen', sign && lc(sign.name).replace(/"/g, '').trim() === 'seen', sign ? `Sign now "${sign.name}"` : 'Sign gone'),
				othersKept(d, s, ['Sign'])
			];
		}
	},
	{
		id: 'list',
		title: 'List and count objects',
		prompt: 'Look through the objects in the scene and count the crates. Then rename the Sign to "Crates: N" with N the number of crates. Change nothing else. Then reply with the single word DONE.',
		check(d, s) {
			// the app's own assistant gets a summary of the scene with every prompt: a listing call is not needed, so
			// only the count is scored (listing calls are in calls.jsonl)
			const sign = byUuid(d, byName(s, 'Sign').uuid);
			return [
				point('count', 'the Sign is renamed "Crates: 4"', sign && /^crates:\s*4$/i.test(String(sign.name).replace(/"/g, '').trim()), sign ? `Sign now "${sign.name}"` : 'Sign gone'),
				othersKept(d, s, ['Sign'])
			];
		}
	},
	{
		id: 'select',
		title: 'Select objects for the person',
		prompt: 'Select the Chair and the Table in my editor, only those two, so I see them highlighted. Do not change the scene. Then reply with the single word DONE.',
		check(d, s) {
			const want = ['Chair', 'Table'].map((n) => byName(s, n).uuid).sort();
			const sel = [...new Set(d.selection || [])].sort();
			return [
				point('selected', 'the selection is exactly the Chair and the Table', sel.length === 2 && sel.every((u, i) => u === want[i]), `selected: ${sel.map((u) => (byUuid(d, u) || {}).name || u).join(', ') || 'nothing'}`),
				othersKept(d, s, [])
			];
		}
	}
];

/** worked steps per task (the `--oracle 1` self-check): `names` = the tool names this app version offers. A run of
 * these should score full marks; a run with no steps should score low. They prove the checks, not the models. */
const ORACLE = {
	move: () => [['update_objects', { updates: [{ uuid: { $name: 'Chair' }, position: [3.5, 0.45, 0] }] }]],
	rename: () => [['update_objects', { updates: [{ uuid: { $name: 'Ball' }, name: 'Beach Ball' }] }]],
	recolor: () => [['update_objects', { updates: ['Crate 1', 'Crate 2', 'Crate 3', 'Crate 4'].map((n) => ({ uuid: { $name: n }, color: '#22aa33' })) }]],
	swap: () => [
		['delete_objects', { uuids: [{ $name: 'Shade' }] }],
		['create_objects', { objects: [{ kind: 'primitive', primitive: 'Sphere', name: 'Shade', params: [0.3], position: [-3, 1.55, -3], color: '#e8d8a0' }] }],
		['update_objects', { updates: [{ uuid: { $name: 'Shade' }, parentUuid: { $name: 'Lamp' } }] }]
	],
	list: () => [['list_scene', {}], ['update_objects', { updates: [{ uuid: { $name: 'Sign' }, name: 'Crates: 4' }] }]],
	photo: (names) => [...(names.includes('take_photo') ? [['take_photo', {}]] : []), ['update_objects', { updates: [{ uuid: { $name: 'Sign' }, name: 'Seen' }] }]],
	undo: (names) => (names.includes('history') ? [['history', { action: 'undo', count: 2 }], ['history', { action: 'list' }]] : [['undo_last', { count: 2 }], ['undo_last', { history: true }]]),
	// 2.0.0 reads an action's fields in their own object; 1.99.1 reads them flat (there `frame`: a flat `uuids` array
	// sends the call to delete_objects by its shape)
	select: (names) => [['show', names.includes('history') ? { action: 'select', select: { mode: 'set', uuids: { $names: ['Chair', 'Table'] } } } : { action: 'select', mode: 'set', frame: { $names: ['Chair', 'Table'] } }]],
	play: () => [['play_mode', { do: 'start' }], ['play_mode', { do: 'stop' }]]
};

const VILLAGE = require('./sets-village.cjs');
const SETS = {
	edit: { SET_VERSION, START, TASKS: EDIT },
	commands: { SET_VERSION, START, TASKS: COMMANDS },
	village: VILLAGE.village
};
Object.assign(ORACLE, VILLAGE.ORACLE);

// the held-out set (heldout.cjs) is added here so bench.cjs finds it like the others; it reuses START and these helpers
const HELD = require('./heldout.cjs')({ START, SET_VERSION, point, centre, dims, near, byName, byUuid, fmt, othersKept, okCalls, lc });
SETS.heldout = HELD.heldout;
Object.assign(ORACLE, HELD.ORACLE);

module.exports = { SETS, ORACLE, prepare };
