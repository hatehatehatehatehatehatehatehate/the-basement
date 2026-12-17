// node test/review.test.js : move ranks on hand-made games whose evals and engine-best moves hit each rule
const assert = require('assert');
require('../engine.js'); require('../review.js');
const E = globalThis.Engine, { review, moveAcc } = globalThis;

function ranks(sans, evs, bestSans) {
  const setup = { w: E.STD, b: E.STD }, st = E.create(setup), moves = [], by = [], best = [];
  const find = san => { const L = E.legal(st); return L.find(m => E.san(st, m, L).replace(/[+#]/, '') === san); };
  sans.forEach((s, i) => { if (bestSans[i]) best[i] = find(bestSans[i]); const m = find(s); assert(m, 'bad move ' + s); by.push(st.side); moves.push(m); E.make(st, m); });
  const rv = review({ setup, moves, by, evs, best, log: [] });
  return sans.map((s, i) => s + ':' + (rv.rank[i] || '-'));
}

const mate = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7'], mateBest = ['e4', 'e5', 'Nf3', 'Nf6', 'Bc4', 'g6', 'Qxf7'];
assert.deepStrictEqual(ranks(mate, [0, 30, 30, 0, 10, 20, 2000, 2000], mateBest),
  ['e4:Best', 'e5:Best', 'Qh5:Good', 'Nc6:Excellent', 'Bc4:Best', 'Nf6:Blunder', 'Qxf7:Great']); // punishing a blunder is Great
assert.strictEqual(ranks(mate.slice(0, 6).concat('Qe2'), [0, 30, 30, 0, 10, 20, 2000, 20], mateBest)[6], 'Qe2:Miss'); // handing it back is a Miss
const sac = ['e4', 'e5', 'Bc4', 'Nc6', 'Bxf7'];
assert.strictEqual(ranks(sac, [0, 30, 30, 40, 30, 40], sac)[4], 'Bxf7:Brilliant'); // a piece given up and the eval holds
assert.strictEqual(ranks(sac, [0, 30, 30, 40, 30, -400], sac.slice(0, 4).concat('Nf3'))[4], 'Bxf7:Blunder'); // same sac, eval collapses
assert.strictEqual(ranks(['e4'], [0], ['e4'])[0], 'e4:-'); // no eval after the move: left unranked
assert(moveAcc(0) > 99.9 && Math.abs(moveAcc(0.1) - 63.6) < 0.1 && moveAcc(1) === 0);
console.log('review ok');
