/* THE BASEMENT: fairy chess rules. 0x88 board, shared by the page and the AI worker. */
(function (G) {
'use strict';
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
// fairy: A amazon, H archbishop, C chancellor, U centaur, D nightrider, G grasshopper, L camel, Z zebra, J bouncer, X plug
const LET = ' PNBRQKAHCUDGLZJX';
const T = {}; for (let i = 1; i < LET.length; i++) T[LET[i]] = i;
const PTS = [0, 1, 3, 3, 5, 9, 0, 12, 8, 9, 6, 7, 4, 3, 3, 5, 5];
const VAL = [0, 100, 305, 325, 500, 920, 0, 1200, 800, 900, 600, 700, 400, 300, 300, 500, 500];
const KN = [33, 18, 31, 14, -31, -14, -33, -18], KG = [1, -1, 16, -16, 15, 17, -15, -17];
const ORTH = [1, -1, 16, -16], DIAG = [15, 17, -15, -17];
const CAM = [49, 47, -47, -49, 19, 13, -13, -19], ZEB = [35, 50, 29, 46, -35, -50, -29, -46];
const TWO = [2, -2, 32, -32, 30, 34, -30, -34];
// l: leaps, s: slides (repeat offset until blocked), h: grasshopper hop lines
const DEF = [, , { l: KN }, { s: DIAG }, { s: ORTH }, { s: KG }, { l: KG },
  { s: KG, l: KN }, { s: DIAG, l: KN }, { s: ORTH, l: KN }, { l: KG.concat(KN) }, { s: KN },
  { h: KG }, { l: CAM }, { l: ZEB }, { l: KG.concat(TWO) }, { s: DIAG, l: ORTH }];
const STD = [R, N, B, Q, K, B, N, R];

// reverse attack tables: every offset set is symmetric, so "who could reach sq" = walk the same offsets from sq
const LO = [], LM = [], SD = KG.concat(KN), SM = SD.map(() => 0);
DEF.forEach((d, t) => {
  (d.l || []).forEach(o => { let i = LO.indexOf(o); if (i < 0) { i = LO.length; LO.push(o); LM.push(0); } LM[i] |= 1 << t; });
  (d.s || []).forEach(o => { SM[SD.indexOf(o)] |= 1 << t; });
});

let seed = 0x2545F491;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const ZP = new Int32Array(33 * 128).map(rnd), ZC = new Int32Array(16).map(rnd), ZE = new Int32Array(8).map(rnd), ZS = rnd();
const zp = (p, s) => ZP[(p + 16) * 128 + s];
const CR = new Int8Array(128).fill(15); CR[4] = 12; CR[0] = 13; CR[7] = 14; CR[116] = 3; CR[112] = 7; CR[119] = 11;

function hashOf(st) {
  let h = 0;
  for (let s = 0; s < 120; s++) { if (s & 8) { s += 7; continue; } if (st.b[s]) h ^= zp(st.b[s], s); }
  h ^= ZC[st.castle]; if (st.ep >= 0) h ^= ZE[st.ep & 7]; if (st.side < 0) h ^= ZS;
  return h;
}

// o: {w:[8 types a..h], b:[8 types], pw:[promo types], pb:[promo types]}. King stays on e.
function create(o = {}) {
  const w = o.w || STD, k = o.b || STD, b = new Int8Array(128);
  for (let f = 0; f < 8; f++) { b[f] = w[f]; b[16 + f] = P; b[96 + f] = -P; b[112 + f] = -k[f]; }
  const st = { b, side: 1, castle: (w[7] === R ? 1 : 0) | (w[0] === R ? 2 : 0) | (k[7] === R ? 4 : 0) | (k[0] === R ? 8 : 0),
    ep: -1, half: 0, full: 1, ksq: [4, 116], promo: [o.pw || [Q, R, B, N], o.pb || [Q, R, B, N]], hist: [], reps: [] };
  st.hash = hashOf(st); st.reps.push(st.hash);
  return st;
}
const dump = st => ({ b: st.b, side: st.side, castle: st.castle, ep: st.ep, half: st.half, full: st.full, ksq: st.ksq, promo: st.promo, reps: st.reps });
function load(d) {
  const st = { b: Int8Array.from(d.b), side: d.side, castle: d.castle, ep: d.ep, half: d.half, full: d.full,
    ksq: d.ksq.slice(), promo: d.promo, hist: [], reps: d.reps.slice() };
  st.hash = hashOf(st); return st;
}

function attacked(b, sq, c) { // is sq attacked by color c (1 white, -1 black)
  let s, p, i, d;
  if (c > 0) { if (b[sq - 15] === P || b[sq - 17] === P) return true; }
  else if (b[sq + 15] === -P || b[sq + 17] === -P) return true;
  for (i = 0; i < LO.length; i++) {
    s = sq + LO[i]; if (s & 0x88) continue; p = b[s];
    if (p && (p > 0) === (c > 0) && (LM[i] >> (p < 0 ? -p : p) & 1)) return true;
  }
  for (i = 0; i < SD.length; i++) {
    d = SD[i]; s = sq + d;
    while (!(s & 0x88) && !b[s]) s += d;
    if (s & 0x88) continue;
    p = b[s];
    if ((p > 0) === (c > 0) && (SM[i] >> (p < 0 ? -p : p) & 1)) return true;
    if (i < 8 && s === sq + d) { // grasshopper: hurdle right next to sq, hopper is the next piece behind it
      let t = s + d; while (!(t & 0x88) && !b[t]) t += d;
      if (!(t & 0x88) && b[t] === c * 12) return true;
    }
  }
  return false;
}

function castles(st, s, out) {
  const b = st.b, c = st.side, o = c > 0 ? 0 : 112, r = c > 0 ? R : -R, k = c > 0 ? 1 : 4;
  if (s !== o + 4 || attacked(b, s, -c)) return;
  if (st.castle & k && !b[o + 5] && !b[o + 6] && b[o + 7] === r && !attacked(b, o + 5, -c) && !attacked(b, o + 6, -c)) out.push(s | (o + 6) << 7 | 3 << 19);
  if (st.castle & k * 2 && !b[o + 3] && !b[o + 2] && !b[o + 1] && b[o] === r && !attacked(b, o + 3, -c) && !attacked(b, o + 2, -c)) out.push(s | (o + 2) << 7 | 3 << 19);
}

// move = from | to<<7 | promo<<14 | flag<<19 ; flag 1 double push, 2 en passant, 3 castle
function gen(st, caps, out) {
  const b = st.b, c = st.side, pr = st.promo[c > 0 ? 0 : 1], prs = caps ? [pr[0]] : pr;
  for (let s = 0; s < 120; s++) {
    if (s & 8) { s += 7; continue; }
    const p = b[s]; if (!p || (p > 0) !== (c > 0)) continue;
    const ty = p < 0 ? -p : p;
    if (ty === P) {
      const t = s + 16 * c, last = (t >> 4) === (c > 0 ? 7 : 0);
      if (!b[t]) {
        if (last) for (const q of prs) out.push(s | t << 7 | q << 14);
        else if (!caps) { out.push(s | t << 7); if ((s >> 4) === (c > 0 ? 1 : 6) && !b[t + 16 * c]) out.push(s | (t + 16 * c) << 7 | 1 << 19); }
      }
      for (let k = -1; k <= 1; k += 2) {
        const t2 = t + k; if (t2 & 0x88) continue; const q = b[t2];
        if (q && (q > 0) !== (c > 0)) { if (last) for (const x of prs) out.push(s | t2 << 7 | x << 14); else out.push(s | t2 << 7); }
        else if (t2 === st.ep) out.push(s | t2 << 7 | 2 << 19);
      }
      continue;
    }
    const d = DEF[ty];
    if (d.l) for (const o of d.l) { const t = s + o; if (t & 0x88) continue; const q = b[t]; if (q ? (q > 0) !== (c > 0) : !caps) out.push(s | t << 7); }
    if (d.s) for (const o of d.s) {
      for (let t = s + o; !(t & 0x88); t += o) { const q = b[t]; if (!q) { if (!caps) out.push(s | t << 7); } else { if ((q > 0) !== (c > 0)) out.push(s | t << 7); break; } }
    }
    if (d.h) for (const o of d.h) {
      let t = s + o; while (!(t & 0x88) && !b[t]) t += o;
      if (t & 0x88) continue; t += o; if (t & 0x88) continue;
      const q = b[t]; if (q ? (q > 0) !== (c > 0) : !caps) out.push(s | t << 7);
    }
    if (ty === K && !caps) castles(st, s, out);
  }
  return out;
}

function make(st, m) {
  const b = st.b, s = m & 127, t = m >> 7 & 127, pr = m >> 14 & 31, fl = m >> 19, p = b[s], c = st.side;
  let cs = t, cap = b[t], h = st.hash;
  if (fl === 2) { cs = t - 16 * c; cap = b[cs]; b[cs] = 0; }
  st.hist.push(m, cap, st.castle, st.ep, st.half, h);
  h ^= zp(p, s); if (cap) h ^= zp(cap, cs);
  const np = pr ? pr * c : p; b[t] = np; b[s] = 0; h ^= zp(np, t);
  if (fl === 3) { const rf = t > s ? t + 1 : t - 2, rt = t > s ? t - 1 : t + 1, rk = b[rf]; b[rt] = rk; b[rf] = 0; h ^= zp(rk, rf) ^ zp(rk, rt); }
  if (p === K * c) st.ksq[c > 0 ? 0 : 1] = t;
  h ^= ZC[st.castle]; st.castle &= CR[s] & CR[t]; h ^= ZC[st.castle];
  if (st.ep >= 0) h ^= ZE[st.ep & 7];
  st.ep = -1; // only kept when a pawn can actually take it, so repetition hashes stay exact
  if (fl === 1 && (b[t - 1] === -c * P || b[t + 1] === -c * P)) { st.ep = s + 16 * c; h ^= ZE[st.ep & 7]; }
  st.half = (p === P * c || cap) ? 0 : st.half + 1;
  if (c < 0) st.full++;
  st.side = -c; h ^= ZS; st.hash = h; st.reps.push(h);
}

function undo(st) {
  const H = st.hist, h = H.pop(), half = H.pop(), ep = H.pop(), cas = H.pop(), cap = H.pop(), m = H.pop();
  const b = st.b, s = m & 127, t = m >> 7 & 127, pr = m >> 14 & 31, fl = m >> 19, c = -st.side;
  st.side = c; st.reps.pop();
  b[s] = pr ? P * c : b[t]; b[t] = 0;
  if (fl === 2) b[t - 16 * c] = cap; else b[t] = cap;
  if (fl === 3) { const rf = t > s ? t + 1 : t - 2, rt = t > s ? t - 1 : t + 1; b[rf] = b[rt]; b[rt] = 0; }
  if (b[s] === K * c) st.ksq[c > 0 ? 0 : 1] = s;
  st.castle = cas; st.ep = ep; st.half = half; st.hash = h; if (c < 0) st.full--;
}

const inCheck = (st, c = st.side) => attacked(st.b, st.ksq[c > 0 ? 0 : 1], -c);
function legal(st, caps) {
  const out = [], c = st.side, ki = c > 0 ? 0 : 1;
  for (const m of gen(st, caps, [])) { make(st, m); if (!attacked(st.b, st.ksq[ki], -c)) out.push(m); undo(st); }
  return out;
}

// squares the piece on s can go to (legal for the side to move, pseudo-legal for the other side: used for hover overlays)
function targets(st, s) {
  const c = st.side, p = st.b[s]; if (!p) return [];
  st.side = p > 0 ? 1 : -1;
  const ms = st.side === c ? legal(st) : gen(st, false, []);
  st.side = c;
  return [...new Set(ms.filter(m => (m & 127) === s).map(m => m >> 7 & 127))];
}

function status(st) {
  const ms = legal(st);
  if (!ms.length) return inCheck(st) ? { over: 1, win: -st.side, why: 'checkmate' } : { over: 1, win: 0, why: 'stalemate' };
  if (st.half >= 100) return { over: 1, win: 0, why: '50-move rule' };
  let n = 0; for (const h of st.reps) if (h === st.hash) n++;
  if (n >= 3) return { over: 1, win: 0, why: 'threefold repetition' };
  const men = [];
  for (let s = 0; s < 120; s++) { if (s & 8) { s += 7; continue; } const p = st.b[s]; if (p && p !== K && p !== -K) men.push(p < 0 ? -p : p); }
  if (!men.length || (men.length === 1 && [N, B, T.L, T.Z].includes(men[0]))) return { over: 1, win: 0, why: 'insufficient material' };
  return { over: 0, moves: ms };
}

const sq = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
function san(st, m, ms) {
  const b = st.b, s = m & 127, t = m >> 7 & 127, pr = m >> 14 & 31, fl = m >> 19, p = b[s], ty = p < 0 ? -p : p;
  let o;
  if (fl === 3) o = t > s ? 'O-O' : 'O-O-O';
  else {
    const x = b[t] || fl === 2 ? 'x' : '';
    if (ty === P) o = (x ? sq(s)[0] + 'x' : '') + sq(t) + (pr ? '=' + LET[pr] : '');
    else {
      let amb = 0, sf = 0, sr = 0;
      for (const m2 of ms) { const s2 = m2 & 127; if (s2 !== s && (m2 >> 7 & 127) === t && b[s2] === p) { amb = 1; if ((s2 & 7) === (s & 7)) sf = 1; if ((s2 >> 4) === (s >> 4)) sr = 1; } }
      o = LET[ty] + (amb ? (!sf ? sq(s)[0] : !sr ? sq(s)[1] : sq(s)) : '') + x + sq(t);
    }
  }
  make(st, m); if (inCheck(st)) o += legal(st).length ? '+' : '#'; undo(st);
  return o;
}

G.Engine = { P, N, B, R, Q, K, T, LET, PTS, VAL, DEF, STD, create, dump, load, hashOf, gen, legal, make, undo, attacked, inCheck, targets, status, san, sq };
})(typeof self !== 'undefined' ? self : globalThis);
