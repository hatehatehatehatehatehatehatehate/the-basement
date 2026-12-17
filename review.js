/* THE BASEMENT: game review. Ranks every move from the evals kept during the game, chess.com style.
   Pure: shared by the page and the tests. */
(function (root) {
'use strict';
const E = root.Engine;
const wp = x => 1 / (1 + Math.pow(10, -x / 400)); // eval -> win chance
function editBoard(st, e) {
  if (e.pass) st.side = -st.side; else st.b[e.s] = e.v;
  st.ep = -1; st.hash = E.hashOf(st); st.reps.push(st.hash);
}
function isSac(m, cap, st, c) { // left a piece en prise on purpose (to something cheaper, or undefended) and the eval held
  const t = m >> 7 & 127, v = E.VAL[Math.abs(st.b[t])];
  if (v < 300 || E.VAL[Math.abs(cap)] + 50 >= v) return false;
  let any = false, minA = 1e9;
  for (const x of E.gen(st, true, [])) if ((x >> 7 & 127) === t) { any = true; const a = Math.abs(st.b[x & 127]); if (a !== E.K) minA = Math.min(minA, E.VAL[a]); }
  return any && (!E.attacked(st.b, t, c) || minA + 50 < v);
}
const RANKS = [['Brilliant', '!!'], ['Great', '!'], ['Best', '★'], ['Excellent', ''], ['Good', ''], ['Inaccuracy', '?!'], ['Mistake', '?'], ['Miss', '×'], ['Blunder', '??']], MARK = Object.fromEntries(RANKS);
const moveAcc = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-4.354 * loss) - 3.1669)); // lichess's per-move accuracy; loss = win chance given up, 0..1
function review(g) {
  const st = E.create(g.setup), n = g.moves.length, rv = { pos: [], rank: [], best: [], bestSan: [], acc: { 1: [], '-1': [] } };
  const win = (c, i) => g.evs[i] == null ? null : wp(c * g.evs[i]);
  const lost = i => { const c = g.by[i], a = win(c, i), b = win(c, i + 1); return a == null || b == null ? null : Math.max(0, a - b); };
  for (let i = 0; i <= n; i++) {
    rv.pos[i] = E.load(E.dump(st)); // the board right after move i-1
    let edited = false;
    for (const e of g.log) if (e.ply === i && !e.pts) { editBoard(st, e); edited ||= e.s != null; } // a crown or topple makes the stored eval stale
    if (i === n) break;
    const m = g.moves[i], c = g.by[i], best = g.best[i], legal = E.legal(st), l = edited ? null : lost(i);
    if (!edited && best && best !== m && legal.includes(best)) { rv.best[i] = best; rv.bestSan[i] = E.san(st, best, legal); }
    const t = m >> 7 & 127, cap = st.b[(m >> 19) === 2 ? t - 16 * c : t];
    E.make(st, m);
    if (l == null) continue; // no eval for one side of it: left unranked
    const pl = i && g.by[i - 1] !== c ? lost(i - 1) : null, after = win(c, i + 1), top = m === best || l < 0.005;
    // shortcut: no second-best line, so Great = the best move right after their mistake and Miss = handing that gift back; upgrade with a multi-line search
    rv.rank[i] = l <= 0.02 && win(c, i) < 0.9 && after > 0.45 && isSac(m, cap, st, c) ? 'Brilliant'
      : top && pl >= 0.1 ? 'Great'
      : pl >= 0.1 && l >= 0.1 && win(c, i - 1) != null && after >= win(c, i - 1) - 0.05 ? 'Miss'
      : top ? 'Best' : l <= 0.02 ? 'Excellent' : l <= 0.05 ? 'Good' : l <= 0.1 ? 'Inaccuracy' : l <= 0.2 ? 'Mistake' : 'Blunder';
    rv.acc[c].push(moveAcc(l));
  }
  return rv;
}
root.wp = wp; Object.assign(root, { editBoard, isSac, RANKS, MARK, moveAcc, review });
})(typeof self !== 'undefined' ? self : globalThis);
