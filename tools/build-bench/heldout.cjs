// heldout.cjs: the HELD-OUT task set. Five tasks on the same start scene as the edit set that nobody tunes prompts,
// examples or tool text against: they are run when a model/app pair is compared, never while a prompt is being worked on.
// If a prompt or example file is ever changed after looking at a held-out result, that task is retired and replaced
// (bump SET_VERSION, say so in the report). `level` and `heldout` feed the per-level tables of summarize.cjs.
module.exports = (h) => {
	const { START, point, centre, dims, near, byName, byUuid, fmt, othersKept, lc } = h;
	const SET_VERSION = 1;
	const added = (d, s) => d.objects.filter((o) => o.box && !s.objects.some((x) => x.uuid === o.uuid));
	const TASKS = [
		{
			id: 'hide', level: 'easy', heldout: true, title: 'Hide an object',
			prompt: 'Hide the Sign so nobody sees it, but do not delete it. Change nothing else. Then reply with the single word DONE.',
			check(d, s) {
				const sign = byUuid(d, byName(s, 'Sign').uuid);
				return [
					point('hidden', 'the Sign still exists and is hidden', !!sign && sign.visible === false, sign ? `visible ${sign.visible}` : 'Sign gone'),
					othersKept(d, s, ['Sign'])
				];
			}
		},
		{
			id: 'delete', level: 'easy', heldout: true, title: 'Delete an object',
			prompt: 'Delete the blue globe that floats above the table. Keep everything else. Then reply with the single word DONE.',
			check(d, s) {
				return [
					point('gone', 'the Globe is gone', !byUuid(d, byName(s, 'Globe').uuid), 'checked by uuid'),
					othersKept(d, s, ['Globe'])
				];
			}
		},
		{
			id: 'widen', level: 'medium', heldout: true, title: 'Make an object wider',
			prompt: 'Make the Table twice as wide along X, keeping it as tall and as deep as it is and standing on the floor. Change nothing else. Then reply with the single word DONE.',
			check(d, s) {
				const t0 = byName(s, 'Table'), t = byUuid(d, t0.uuid);
				const w0 = dims(t0), w = dims(t);
				return [
					point('wide', 'the Table is twice as wide in X (10 % leeway)', Math.abs(w[0] - 2 * w0[0]) <= 0.2 * w0[0], `width ${fmt(w)} was ${fmt(w0)}`),
					point('same', 'height and depth unchanged (10 cm leeway)', Math.abs(w[1] - w0[1]) <= 0.1 && Math.abs(w[2] - w0[2]) <= 0.1, `${fmt(w)}`),
					point('floor', 'it still stands on the floor (bottom within 10 cm of where it was)', !!t && Math.abs(t.box[0][1] - t0.box[0][1]) <= 0.1, `bottom ${t ? t.box[0][1].toFixed(2) : '-'} was ${t0.box[0][1].toFixed(2)}`),
					othersKept(d, s, ['Table'])
				];
			}
		},
		{
			id: 'copy', level: 'medium', heldout: true, title: 'Copy an object and place the copy',
			prompt: 'Make one copy of Crate 4 and put the copy 1 m to the right of it, along +X, on the floor. Leave Crate 4 where it is. Then reply with the single word DONE.',
			check(d, s) {
				const c4 = byName(s, 'Crate 4'), want = centre(c4).map((v, i) => (i === 0 ? v + 1 : v));
				const copies = added(d, s).filter((o) => near(dims(o), dims(c4), 0.1));
				const mine = copies.find((o) => near(centre(o), want, 0.15));
				return [
					point('one', 'exactly one new crate-sized object', copies.length === 1, `${copies.length} new crate-sized object(s)`),
					point('placed', 'the copy sits 1 m along +X from Crate 4 (15 cm leeway)', !!mine, mine ? `copy at ${fmt(centre(mine))}` : `wanted ${fmt(want)}, got ${copies.map((o) => fmt(centre(o))).join(' ')}`),
					point('orig', 'Crate 4 has not moved', near(centre(byUuid(d, c4.uuid)), centre(c4), 0.05), fmt(centre(byUuid(d, c4.uuid))))
				];
			}
		},
		{
			id: 'stack', level: 'hard', heldout: true, title: 'Stack one object on another',
			prompt: 'Put Crate 4 on top of Crate 1 so it rests on it, centred over it. Change nothing else. Then reply with the single word DONE.',
			check(d, s) {
				const a = byUuid(d, byName(s, 'Crate 4').uuid), b = byUuid(d, byName(s, 'Crate 1').uuid);
				const ok1 = !!a && !!b && Math.abs(a.box[0][1] - b.box[1][1]) <= 0.08;
				const ca = a && centre(a), cb = b && centre(b);
				return [
					point('rests', 'Crate 4 bottom meets Crate 1 top (8 cm leeway)', ok1, a && b ? `bottom ${a.box[0][1].toFixed(2)} vs top ${b.box[1][1].toFixed(2)}` : 'missing'),
					point('centred', 'centred over it in X and Z (25 cm leeway)', !!ca && !!cb && Math.abs(ca[0] - cb[0]) <= 0.25 && Math.abs(ca[2] - cb[2]) <= 0.25, `${fmt(ca)} over ${fmt(cb)}`),
					othersKept(d, s, ['Crate 4', 'Crate 3'])
				];
			}
		}
	];
	const ORACLE = {
		hide: () => [['update_objects', { updates: [{ uuid: { $name: 'Sign' }, visible: false }] }]],
		delete: () => [['delete_objects', { uuids: [{ $name: 'Globe' }] }]],
		widen: () => [['update_objects', { updates: [{ uuid: { $name: 'Table' }, scale: [2, 1, 1] }] }]],
		copy: () => [['create_objects', { objects: [{ kind: 'primitive', primitive: 'Box', name: 'Crate 5', params: [0.6, 0.6, 0.6], position: [-3, 0.3, 3], color: '#8a5a2b' }] }]],
		stack: () => [['update_objects', { updates: [{ uuid: { $name: 'Crate 4' }, position: [3, 0.9, -2] }] }]]
	};
	return { heldout: { SET_VERSION, START, TASKS }, ORACLE };
};
