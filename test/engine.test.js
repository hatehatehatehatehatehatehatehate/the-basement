// node test/engine.test.js : perft against known standard-chess counts + fairy move counts + AI sanity
const assert = require('assert');
require('../engine.js'); require('../ai.js');
const E = globalThis.Engine, AI = globalThis.AI;

function fen(f) {
  const [pl, side, cas, ep] = f.split(' '), st = E.create();
  st.b.fill(0);
  let r = 7, fi = 0;
  for (const ch of pl) {
    if (ch === '/') { r--; fi = 0; } else if (/\d/.test(ch)) fi += +ch;
    else { const up = ch === ch.toUpperCase(), t = E.T[ch.toUpperCase()]; st.b[r * 16 + fi] = up ? t : -t; if (t === E.K) st.ksq[up ? 0 : 1] = r * 16 + fi; fi++; }
  }
  st.side = side === 'w' ? 1 : -1;
  st.castle = (cas.includes('K') ? 1 : 0) | (cas.includes('Q') ? 2 : 0) | (cas.includes('k') ? 4 : 0) | (cas.includes('q') ? 8 : 0);
  st.ep = ep && ep !== '-' ? ep.charCodeAt(0) - 97 + (+ep[1] - 1) * 16 : -1;
  st.hash = E.hashOf(st); st.reps = [st.hash];
  return st;
}
function perft(st, d) {
  if (!d) return 1;
  let n = 0;
  for (const m of E.legal(st)) { E.make(st, m); n += perft(st, d - 1); E.undo(st); }
  return n;
}
const cases = [
  [null, 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -', 3, 97862], // kiwipete: castling, ep, pins
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -', 4, 43238],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -', 3, 9467], // promotions
];
for (const [f, d, want] of cases) {
  const st = f ? fen(f) : E.create(), h = st.hash;
  assert.strictEqual(perft(st, d), want, `perft ${f || 'start'} d${d}`);
  assert.strictEqual(st.hash, h, 'hash restored after make/undo');
  assert.strictEqual(E.hashOf(st), h, 'incremental hash matches full hash');
}

// fairy pieces from d4 on an otherwise empty board (kings on b8 / h2, off every line from d4)
const one = ch => fen(`1K6/8/8/8/3${ch}4/8/7k/8 w - -`);
const count = st => E.legal(st).filter(m => (m & 127) === 0x33).length;
const want = { A: 27 + 8, H: 13 + 8, C: 14 + 8, U: 8 + 8, L: 8, Z: 8, J: 16, X: 13 + 4 };
for (const [ch, n] of Object.entries(want)) assert.strictEqual(count(one(ch)), n, `fairy ${ch}`);
// nightrider on a1 rides knight lines: b3 c5 d7 / c2 e3 g4
let st = fen('7k/8/8/8/8/8/8/D3K3 w - -');
assert.strictEqual(E.legal(st).filter(m => (m & 127) === 0).length, 6, 'nightrider rides');
// grasshopper needs a hurdle: alone it is stuck, with a pawn on d6 it lands on d7
assert.strictEqual(count(one('G')), 0, 'grasshopper alone');
st = fen('7k/8/3p4/8/3G4/8/8/K7 w - -');
assert.deepStrictEqual(E.legal(st).filter(m => (m & 127) === 0x33).map(m => E.sq(m >> 7 & 127)), ['d7'], 'grasshopper hop');
// grasshopper gives check by hopping a hurdle next to the king
st = fen('3k4/3P4/8/8/3G4/8/8/K7 b - -');
assert.ok(E.inCheck(st), 'grasshopper attacks over adjacent hurdle');
// zebra mate pattern: zebra checks from 3,2 away
st = fen('k7/8/1Z6/8/8/8/8/7K b - -');
assert.ok(!E.inCheck(st)); st = fen('k7/8/8/2Z5/8/8/8/7K b - -'); assert.ok(E.inCheck(st), 'zebra check');

// AI finds mate in one (Qh5xf7#-style back-rank)
st = fen('6k1/5ppp/8/8/8/8/8/R5K1 w - -');
const r = AI.search(E.dump(st), { depth: 3, time: 2000 });
assert.strictEqual(E.san(st, r.move, E.legal(st)), 'Ra8#', 'ai mate in 1');
// AI returns a legal move from the start with a fairy loadout
st = E.create({ w: [E.T.C, E.N, E.B, E.T.A, E.K, E.B, E.T.D, E.T.G] });
const r2 = AI.search(E.dump(st), { depth: 4, time: 800 });
assert.ok(E.legal(st).includes(r2.move), 'ai legal move');
console.log('engine ok · start position searched to depth', r2.depth, 'in', r2.nodes, 'nodes');
