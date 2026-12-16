/* THE BASEMENT: bot brain. Iterative deepening alpha-beta + quiescence; eval = fairy-aware material,
   centralization, pawns, king safety, per-bot style weights and seeded per-position noise. */
(function (G) {
'use strict';
const E = G.Engine, { P, R, Q, K, VAL } = E;
const MATE = 30000, INF = 32000;
const CEN = new Int8Array(128);
for (let s = 0; s < 120; s++) { if (s & 8) { s += 7; continue; } CEN[s] = 7 - (Math.abs((s & 7) - 3.5) + Math.abs((s >> 4) - 3.5)); }
const PSW = [0, 0, 6, 3, 1, 1, 0, 3, 4, 2, 5, 3, 3, 4, 4, 4, 3]; // centralization weight per piece type
const PASS = [0, 6, 10, 18, 32, 55, 90, 0];
const DEF_STY = { mat: 1, agg: 0, trop: 0, dev: 0, qe: 0, eg: 1, pas: 1 };
let sty = DEF_STY, noise = 0, seed = 0;

function evaluate(st) {
  const b = st.b, wmin = [8, 8, 8, 8, 8, 8, 8, 8, 8, 8], bmax = [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1];
  let npm = 0;
  for (let s = 0; s < 120; s++) {
    if (s & 8) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    if (p === P) wmin[(s & 7) + 1] = Math.min(wmin[(s & 7) + 1], s >> 4);
    else if (p === -P) bmax[(s & 7) + 1] = Math.max(bmax[(s & 7) + 1], s >> 4);
    else if (p !== K && p !== -K) npm += VAL[p < 0 ? -p : p];
  }
  const ph = Math.min(1, npm / 5200), egw = 1 - ph, wk = st.ksq[0], bk = st.ksq[1];
  let sc = 0, kmg = 0, keg = 0;
  for (let s = 0; s < 120; s++) {
    if (s & 8) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const c = p > 0 ? 1 : -1, ty = p * c, f = s & 7, r = s >> 4, rr = c > 0 ? r : 7 - r;
    let v;
    if (ty === P) {
      v = 100 + rr * 5 + (f === 3 || f === 4 ? rr * 5 : 0);
      const passed = c > 0 ? bmax[f] <= r && bmax[f + 1] <= r && bmax[f + 2] <= r : wmin[f] >= r && wmin[f + 1] >= r && wmin[f + 2] >= r;
      if (passed) v += PASS[rr] * sty.pas * (0.4 + egw);
    } else if (ty === K) {
      kmg += c * (rr === 0 ? (f <= 2 || f >= 6 ? 24 : 0) : -rr * 14);
      keg += c * CEN[s] * 9;
      continue;
    } else {
      v = VAL[ty] * sty.mat + CEN[s] * PSW[ty];
      if (sty.agg) v += sty.agg * rr;
      if (sty.trop) { const ek = c > 0 ? bk : wk; v += sty.trop * (7 - Math.max(Math.abs((ek & 7) - f), Math.abs((ek >> 4) - r))); }
      if (sty.dev && st.full < 12 && rr === 0 && ty !== R) v -= sty.dev;
      if (sty.qe && ty === Q && st.full < 9 && rr > 0) v -= sty.qe;
    }
    sc += c * v;
  }
  sc = (sc + kmg * ph + keg * egw * sty.eg) * st.side + 12;
  // same position, same noise inside one search, so the tree stays consistent while the bot still misjudges
  if (noise) sc += (Math.imul(st.hash ^ seed, 0x9E3779B1) >>> 0) % (2 * noise + 1) - noise;
  return sc | 0;
}

const TTS = 1 << 18, TM = TTS - 1, ttK = new Int32Array(TTS), ttM = new Int32Array(TTS), ttS = new Int16Array(TTS), ttD = new Int8Array(TTS), ttF = new Int8Array(TTS);
let nodes = 0, stopAt = 0, stopped = false, qmax = 8, killers = [];
const toTT = (s, ply) => s > MATE - 500 ? s + ply : s < 500 - MATE ? s - ply : s;
const fromTT = (s, ply) => s > MATE - 500 ? s - ply : s < 500 - MATE ? s + ply : s;

function order(st, ms, ttm, ply) { // pack score and move into one float, sort once
  const b = st.b, k = killers[ply], a = new Float64Array(ms.length);
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i]; let s = 0;
    if (m === ttm) s = 9e6;
    else {
      const v = b[m >> 7 & 127], pr = m >> 14 & 31;
      if (v) { const at = b[m & 127]; s = 2e6 + VAL[v < 0 ? -v : v] * 8 - (VAL[at < 0 ? -at : at] >> 3); }
      else if (m >> 19 === 2) s = 2e6 + 800;
      else if (k && (m === k[0] || m === k[1])) s = 1e6;
      if (pr) s += 1.5e6 + VAL[pr];
    }
    a[i] = -(s * 8388608 + m);
  }
  a.sort();
  for (let i = 0; i < ms.length; i++) ms[i] = -a[i] % 8388608;
}

function rep(st) {
  const r = st.reps, h = st.hash, lim = Math.max(0, r.length - 1 - st.half);
  for (let i = r.length - 3; i >= lim; i -= 2) if (r[i] === h) return true;
  return false;
}

function quiesce(st, a, b, qd) {
  if ((++nodes & 1023) === 0 && Date.now() > stopAt) stopped = true;
  if (stopped) return 0;
  const sp = evaluate(st);
  if (qd >= qmax || sp >= b) return sp;
  if (sp > a) a = sp;
  const ms = E.gen(st, true, []); order(st, ms, 0, 99);
  const c = st.side, ki = c > 0 ? 0 : 1;
  for (const m of ms) {
    const v = st.b[m >> 7 & 127];
    if (v && sp + VAL[v < 0 ? -v : v] + 200 < a && !(m >> 14 & 31)) continue; // delta pruning
    E.make(st, m);
    if (E.attacked(st.b, st.ksq[ki], -c)) { E.undo(st); continue; }
    const s = -quiesce(st, -b, -a, qd + 1);
    E.undo(st);
    if (stopped) return 0;
    if (s >= b) return s;
    if (s > a) a = s;
  }
  return a;
}

function negamax(st, d, a, b, ply) {
  if ((++nodes & 1023) === 0 && Date.now() > stopAt) stopped = true;
  if (stopped) return 0;
  if (st.half >= 100 || rep(st)) return 0;
  const chk = E.inCheck(st);
  if (chk) d++;
  if (d <= 0 || ply >= 60) return quiesce(st, a, b, 0);
  const i = st.hash & TM; let ttm = 0;
  if (ttF[i] && ttK[i] === st.hash) {
    ttm = ttM[i];
    if (ttD[i] >= d) { const s = fromTT(ttS[i], ply), f = ttF[i]; if (f === 1 || (f === 2 && s >= b) || (f === 3 && s <= a)) return s; }
  }
  const ms = E.gen(st, false, []); order(st, ms, ttm, ply);
  const c = st.side, ki = c > 0 ? 0 : 1, a0 = a;
  let best = -INF, bm = 0, n = 0;
  for (const m of ms) {
    E.make(st, m);
    if (E.attacked(st.b, st.ksq[ki], -c)) { E.undo(st); continue; }
    n++;
    const s = -negamax(st, d - 1, -b, -a, ply + 1);
    E.undo(st);
    if (stopped) return 0;
    if (s > best) {
      best = s; bm = m;
      if (s > a) {
        a = s;
        if (a >= b) {
          if (!st.b[m >> 7 & 127]) { const k = killers[ply] || (killers[ply] = [0, 0]); if (k[0] !== m) { k[1] = k[0]; k[0] = m; } }
          break;
        }
      }
    }
  }
  if (!n) return chk ? ply - MATE : 0;
  ttK[i] = st.hash; ttM[i] = bm; ttS[i] = toTT(best, ply); ttD[i] = d; ttF[i] = best <= a0 ? 3 : best >= b ? 2 : 1;
  return best;
}

// o: {depth, time ms, q quiescence depth, noise cp, seed, sty style weights, bias move, biasV}
function search(d0, o = {}) {
  const st = E.load(d0);
  sty = Object.assign({}, DEF_STY, o.sty); noise = o.noise | 0; seed = o.seed | 0; qmax = o.q ?? 8;
  ttF.fill(0); killers = []; nodes = 0; stopped = false; stopAt = Date.now() + (o.time || 1000);
  const ms = E.legal(st);
  if (!ms.length) return { move: 0, score: E.inCheck(st) ? -MATE : 0, depth: 0, nodes: 0 };
  order(st, ms, 0, 99);
  const root = ms.map(m => ({ m, s: 0 }));
  let best = root[0].m, bestS = 0, depth = 0;
  for (let d = 1; d <= (o.depth || 4); d++) {
    let a = -INF, ib = 0, is = -INF;
    for (const it of root) {
      E.make(st, it.m);
      let s = -negamax(st, d - 1, -INF, -a, 1);
      E.undo(st);
      if (stopped) break;
      if (it.m === o.bias) s += o.biasV || 35;
      it.s = s;
      if (s > is) { is = s; ib = it.m; }
      if (s > a) a = s;
    }
    if (ib) { best = ib; bestS = is; depth = d; } // a cut-off iteration still counts: last best is searched first
    if (stopped || Math.abs(bestS) > MATE - 200) break;
    root.sort((x, y) => (x.m === ib ? -1 : y.m === ib ? 1 : y.s - x.s));
  }
  return { move: best, score: bestS, depth, nodes };
}

G.AI = { search, evaluate, MATE };
})(typeof self !== 'undefined' ? self : globalThis);
