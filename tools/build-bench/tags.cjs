// tags.cjs: difficulty of every task (easy / medium / hard) and which tasks are HELD OUT (heldout.cjs: never used to
// tune prompts or examples). Set by what the task needs, fixed before wave 2 runs: one tool call (easy), a few calls
// that must find things by name or read a result (medium), many parts, nesting or a graph (hard).
const LEVEL = {
	build: { prop: 'medium', logic: 'medium', game: 'hard' },
	edit: { move: 'easy', rename: 'easy', recolor: 'easy', swap: 'hard', logic: 'hard' },
	commands: { play: 'easy', list: 'easy', photo: 'easy', undo: 'medium', select: 'medium' },
	village: { 'move-house': 'medium', roofs: 'medium', 'rename-door': 'medium', wheels: 'hard', 'logic-cart': 'hard', count: 'easy', 'select-doors': 'medium' },
	heldout: { hide: 'easy', delete: 'easy', widen: 'medium', copy: 'medium', stack: 'hard' }
};
const levelOf = (set, id) => (LEVEL[set] && LEVEL[set][id]) || 'medium';
const heldOut = (set) => set === 'heldout';
module.exports = { LEVEL, levelOf, heldOut };
