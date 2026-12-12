// The fixed build set. Changing a prompt, a setup or a check makes old and new numbers incomparable:
// bump SET_VERSION when you do, and never compare across versions.
const SET_VERSION = 1;

const lc = (s) => String(s || '').toLowerCase();
const named = (d, re) => d.objects.filter((o) => re.test(o.name || ''));
const top = (d) => d.objects.filter((o) => !o.parent);
const size = (b) => (b ? [b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]] : [0, 0, 0]);
const r2 = (n) => Math.round(n * 100) / 100;
/** union world box of an object and everything under it */
function boxOf(d, o) {
	const ids = new Set([o.uuid]);
	let grew = true;
	while (grew) {
		grew = false;
		for (const x of d.objects) if (x.parent && ids.has(x.parent) && !ids.has(x.uuid)) { ids.add(x.uuid); grew = true; }
	}
	let b = null;
	for (const x of d.objects) {
		if (!ids.has(x.uuid) || !x.box) continue;
		b = b ? [b[0].map((v, i) => Math.min(v, x.box[0][i])), b[1].map((v, i) => Math.max(v, x.box[1][i]))] : [x.box[0].slice(), x.box[1].slice()];
	}
	return { box: b, parts: d.objects.filter((x) => ids.has(x.uuid) && x.box) };
}
const flowText = (d) => lc(JSON.stringify(d.flow || '')).replace(/"\s*:\s*"/g, '":"');
const hasNode = (d, ...types) => types.some((t) => (d.nodeTypes || []).includes(t));
const point = (id, text, ok, why) => ({ id, text, ok: !!ok, why });

const BUILDS = [
	{
		id: 'game',
		title: 'Small game prototype: collect the coins',
		prompt:
			'Build a small coin-collecting game I can play right away. A flat ground about 20 m by 20 m. A player character named Player that I move with WASD or the arrow keys, with a camera that follows it. Five coins named Coin 1 to Coin 5, spread over the ground at least 3 m apart. Touching a coin makes it disappear and adds 1 to a score. Show the score on screen as "Score: N". When all five are collected, show "You win!". Check your work, then reply with the single word DONE.',
		setup: [],
		check(d) {
			const out = [];
			const flat = d.objects.filter((o) => o.box).map((o) => ({ o, s: size(o.box) })).filter((x) => x.s[0] >= 15 && x.s[2] >= 15 && x.s[1] <= 1.5);
			out.push(point('ground', 'a flat ground at least 15 m by 15 m', flat.length, flat.length ? `${flat[0].o.name}: ${r2(flat[0].s[0])} x ${r2(flat[0].s[2])} m` : 'no flat object that large'));
			const player = named(d, /^player\b/i)[0];
			out.push(point('player', 'an object named Player', player, player ? `Player (${player.type})` : 'none named Player'));
			const ctl = hasNode(d, 'charcontroller', 'moveinput', 'possessnode', 'keypress') || /charcontroller|moveinput|keypress|wasd/.test(flowText(d));
			out.push(point('controls', 'movement is wired (a character controller, move input or key nodes)', ctl, ctl ? 'found: ' + (d.nodeTypes || []).filter((t) => /charcontroller|moveinput|possessnode|keypress/.test(t)).join(', ') : 'no controller, move input or key node in any graph'));
			const camNode = (d.nodeTypes || []).find((t) => /^(camerafollow|camerarig|setcamera|follow2d)$/.test(t));
			const camCtl = (flowText(d).match(/"camera":"(\w+)"/) || [])[1];
			const cam = camNode || (camCtl && camCtl !== 'none');
			out.push(point('camera', 'a camera follows the player (a camera node, or the character controller\'s own camera)', cam, cam ? (camNode ? 'node: ' + camNode : 'character controller camera: ' + camCtl) : 'no camera node and no controller camera'));
			const coins = named(d, /^coin\b/i).filter((o) => !o.parent || !/^coin\b/i.test((d.objects.find((p) => p.uuid === o.parent) || {}).name || ''));
			const centers = coins.map((o) => boxOf(d, o).box).filter(Boolean).map((b) => [(b[0][0] + b[1][0]) / 2, (b[0][2] + b[1][2]) / 2]);
			let near = Infinity;
			for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) near = Math.min(near, Math.hypot(centers[i][0] - centers[j][0], centers[i][1] - centers[j][1]));
			out.push(point('coins', 'exactly five coins, at least 3 m apart', coins.length === 5 && near >= 2.95, `${coins.length} coin objects, closest pair ${near === Infinity ? '-' : r2(near)} m`));
			const hud = lc(JSON.stringify(d.hud || ''));
			out.push(point('score', 'the screen shows a score ("Score")', /score/.test(hud), /score/.test(hud) ? 'a HUD element holds "Score"' : 'no HUD element with "Score"'));
			const win = /you win/.test(hud) || /you win/.test(flowText(d));
			const collect = hasNode(d, 'onhit', 'proximity', 'distance', 'counter') || /collect|pickup/.test(flowText(d));
			const clean = d.lintErrors == null || d.lintErrors === 0;
			out.push(point('rules', 'collecting is wired, "You win!" exists and the app\'s own check finds nothing', win && collect && clean, `win text ${win ? 'found' : 'missing'}; collect logic ${collect ? 'found' : 'missing'}; issues: ${d.lintErrors == null ? 'not read' : d.lintErrors}`));
			return out;
		}
	},
	{
		id: 'logic',
		title: 'Game logic: a button that opens a door and lights a lamp',
		prompt:
			'The scene has a Door, a Button and a Lamp. Wire the game logic with flow nodes, no scripts: in play, clicking the Button opens the Door by sliding it 2 m up over about one second and turns the Lamp on; clicking the Button again slides the Door back down and turns the Lamp off. Do not add, delete or rename objects. Check the graph, then reply with the single word DONE.',
		setup: [
			['create_objects', { objects: [
				{ kind: 'primitive', primitive: 'Box', name: 'Door', params: [1.2, 2.2, 0.15], position: [0, 1.1, 0], color: '#8a5a2b' },
				{ kind: 'primitive', primitive: 'Box', name: 'Button', params: [0.3, 0.3, 0.3], position: [2, 1, 1], color: '#cc2222' },
				{ kind: 'light', light: 'point', name: 'Lamp', position: [0, 3, 1] }
			] }]
		],
		check(d) {
			const out = [];
			const names = top(d).map((o) => o.name).sort();
			const same = ['Button', 'Door', 'Lamp'].every((n) => names.includes(n)) && d.objects.length === 3;
			out.push(point('objects', 'Door, Button and Lamp are still there, nothing added', same, `objects now: ${d.objects.map((o) => o.name).join(', ')}`));
			const n = (d.nodeTypes || []).length;
			out.push(point('graph', 'a flow graph exists (3 nodes or more)', n >= 3, `${n} nodes: ${(d.nodeTypes || []).slice(0, 12).join(', ')}`));
			const noCode = !hasNode(d, 'script', 'behaviour', 'coderef');
			out.push(point('nodes-only', 'no script, behaviour or code node', n >= 1 && noCode, noCode ? 'none' : 'a code node is used'));
			const click = hasNode(d, 'onclick', 'playinteract', 'oninteract');
			const ft = flowText(d);
			const id = (name) => lc((d.objects.find((o) => o.name === name) || {}).uuid || '~');
			const ref = (name) => ft.includes(id(name)) || new RegExp('"' + lc(name) + '"').test(ft) || (d.flowOwners || []).includes(name);
			out.push(point('trigger', 'a click trigger on the Button', click && ref('Button'), `click node ${click ? 'found' : 'missing'}; Button ${ref('Button') ? 'referenced' : 'not referenced'}`));
			out.push(point('door', 'the graph drives the Door', ref('Door'), ref('Door') ? 'Door referenced by a node' : 'Door not referenced'));
			out.push(point('lamp', 'the graph drives the Lamp', ref('Lamp'), ref('Lamp') ? 'Lamp referenced by a node' : 'Lamp not referenced'));
			const toggle = hasNode(d, 'latch', 'toggle', 'counter', 'select', 'gate', 'switcher', 'compare', 'sequence');
			const lint = d.lintErrors == null ? null : d.lintErrors === 0;
			out.push(point('toggle', 'a second click reverses it (a latch / toggle / counter) and the graph has no errors', toggle && lint !== false, `toggle node ${toggle ? 'found' : 'missing'}; graph errors: ${d.lintErrors == null ? 'not read' : d.lintErrors}`));
			return out;
		}
	},
	{
		id: 'prop',
		title: '3D prop: a treasure chest',
		prompt:
			'Model a treasure chest prop: a wooden body about 1 m wide, 0.6 m deep and 0.5 m high, a rounded lid on top, at least two metal bands across it, a lock on the front and a handle on each short side. Wood is brown, metal has a different colour. Rest it on the ground at the origin and group all parts as one object named Treasure Chest; name the parts (Body, Lid, Band, Lock, Handle). Check it, then reply with the single word DONE.',
		setup: [],
		check(d) {
			const out = [];
			const roots = top(d).filter((o) => o.box || d.objects.some((x) => x.parent === o.uuid));
			const chest = roots.find((o) => /treasure\s*chest/i.test(o.name));
			out.push(point('one-object', 'one top-level object named Treasure Chest, nothing else loose', chest && roots.length === 1, `top-level objects: ${roots.map((o) => o.name).join(', ') || 'none'}`));
			const { box, parts } = chest ? boxOf(d, chest) : { box: null, parts: [] };
			const s = size(box);
			const okSize = s[0] >= 0.8 && s[0] <= 1.4 && s[2] >= 0.45 && s[2] <= 0.95 && s[1] >= 0.55 && s[1] <= 1.2;
			out.push(point('size', 'about 1 m wide, 0.6 m deep, 0.6-1.2 m high with the lid', okSize, `${r2(s[0])} x ${r2(s[2])} x ${r2(s[1])} m (w x d x h)`));
			const onGround = box && Math.abs(box[0][1]) <= 0.05 && Math.abs((box[0][0] + box[1][0]) / 2) <= 0.3 && Math.abs((box[0][2] + box[1][2]) / 2) <= 0.3;
			out.push(point('placed', 'rests on the ground at the origin', onGround, box ? `lowest point y = ${r2(box[0][1])}, centre x ${r2((box[0][0] + box[1][0]) / 2)} z ${r2((box[0][2] + box[1][2]) / 2)}` : 'no chest'));
			const lid = parts.find((p) => /lid/i.test(p.name));
			const lidOk = lid && box && lid.box[1][1] >= box[1][1] - 0.08 && !/^box/i.test(lid.geo || '');
			out.push(point('lid', 'a rounded lid on top', lidOk, lid ? `${lid.name}: shape ${lid.geo}, top at y ${r2(lid.box[1][1])} of ${r2(box[1][1])}` : 'no part named Lid'));
			const bands = parts.filter((p) => /band|strap/i.test(p.name));
			const colors = new Set(parts.map((p) => p.color).filter(Boolean));
			out.push(point('bands', 'two or more metal bands, in a colour that is not the wood', bands.length >= 2 && colors.size >= 2, `${bands.length} band parts, ${colors.size} colours`));
			const lock = parts.find((p) => /lock|latch|clasp/i.test(p.name));
			const front = lock && box && Math.max(Math.abs(lock.box[0][2]), Math.abs(lock.box[1][2])) >= Math.max(Math.abs(box[0][2]), Math.abs(box[1][2])) - 0.12 && Math.abs((lock.box[0][0] + lock.box[1][0]) / 2) <= 0.2;
			out.push(point('lock', 'a lock in the middle of a long side', front, lock ? `${lock.name}: centre x ${r2((lock.box[0][0] + lock.box[1][0]) / 2)}, reaches z ${r2(Math.max(Math.abs(lock.box[0][2]), Math.abs(lock.box[1][2])))}` : 'no part named Lock'));
			const handles = parts.filter((p) => /handle/i.test(p.name));
			const sides = new Set(handles.map((p) => Math.sign((p.box[0][0] + p.box[1][0]) / 2)));
			out.push(point('handles', 'a handle on each short side', sides.has(-1) && sides.has(1), `${handles.length} handle parts, sides: ${[...sides].join(' ') || '-'}`));
			return out;
		}
	}
];

/** every node type used in any graph, from whatever shape the app keeps its nodes in */
function nodeTypesOf(flow) {
	const types = [];
	const seen = new Set(), ids = new Set();
	const walk = (v) => {
		if (!v || typeof v !== 'object' || seen.has(v)) return;
		seen.add(v);
		if (typeof v.type === 'string' && (v.id != null || v.data != null || v.position != null)) {
			// the same node can sit in two stores (the open graph and the list of all graphs): count it once
			const key = v.id != null ? String(v.id) : null;
			if (!key || !ids.has(key)) types.push(v.type.toLowerCase());
			if (key) ids.add(key);
		}
		for (const k of Object.keys(v)) walk(v[k]);
	};
	walk(flow && flow.nodes);
	walk(flow && flow.graphs);
	return types;
}
/** fills what the checks read from a raw dump: node types, and how many issues the app's own validate_scene named */
function prepare(dump) {
	dump.nodeTypes = nodeTypesOf(dump.flow);
	dump.lintErrors = dump.validate && Array.isArray(dump.validate.issues) ? dump.validate.issues.length : null;
	return dump;
}

module.exports = { SET_VERSION, BUILDS, prepare };
