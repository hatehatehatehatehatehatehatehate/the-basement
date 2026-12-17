/* THE BASEMENT: the board, the bots, the big moments. */
const E = Engine, $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PNAME = { 1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen', 6: 'king' };
DATA.FAIRY.forEach(f => PNAME[E.T[f.l]] = f.name);
const SCRIB = { steve: 'zzz', tyler: 'TYLER W', kevin: 'KEVIN #1', ra: 'WRITTEN UP', dj: 'DROPPED', sloane: 'gg', gotham: 'ROOK ROOK', alien: 'ABDUCTED', landlord: 'EVICTED' };
const boardEl = $('#board');
let G = null, SQ = {}, PCS = {}, curSq = 0x14, hov = -1, drag = null, moodT = 0;

// ---------- bot worker (falls back to the main thread if workers are blocked) ----------
let worker = null, jobs = {}, jid = 0;
const local = j => setTimeout(() => j.res(Object.assign({ id: j.msg.id }, AI.search(j.msg.st, j.msg.o))), 20);
function mkWorker() {
  try { worker = new Worker('worker.js'); } catch (e) { worker = null; return; }
  worker.onmessage = e => { const j = jobs[e.data.id]; if (j) { delete jobs[e.data.id]; j.res(e.data); } };
  worker.onerror = e => { e.preventDefault(); worker = null; const js = jobs; jobs = {}; for (const id in js) local(js[id]); };
}
function resetWorker() { if (worker) worker.terminate(); jobs = {}; mkWorker(); }
function ask(st, o) {
  const snap = Object.assign(E.dump(st), { b: st.b.slice(), reps: st.reps.slice(), ksq: st.ksq.slice() });
  return new Promise(res => { const j = { res, msg: { id: ++jid, st: snap, o } }; if (worker) { jobs[j.msg.id] = j; worker.postMessage(j.msg); } else local(j); });
}
mkWorker();

// ---------- board ----------
const xy = s => G.me < 0 ? [7 - (s & 7), s >> 4] : [s & 7, 7 - (s >> 4)];
const place = (el, s) => { const [c, r] = xy(s); el.style.transform = `translate(${c * 100}%,${r * 100}%)`; };
const legalTo = (s, t) => G.legal.some(m => (m & 127) === s && (m >> 7 & 127) === t);
const humanMoves = () => G.by.includes(G.me); // who moved each ply: a skip card breaks parity
const canMove = () => G && !G.over && !G.busy && G.st.side === G.me && !document.querySelector('.modal.on');
const announce = t => { $('#live').textContent = t; };
const describe = s => { const p = G.st.b[s]; return E.sq(s) + (p ? ` ${p > 0 ? 'white' : 'black'} ${PNAME[Math.abs(p)]}` : ' empty'); };
const restart = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); };

function buildBoard() {
  let h = '';
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const f = G.me < 0 ? 7 - col : col, r = G.me < 0 ? row : 7 - row;
    h += `<div class="sq${(f + r) % 2 ? ' l' : ''}" data-s="${r * 16 + f}">${row === 7 ? `<span class="cf">${'abcdefgh'[f]}</span>` : ''}${col === 0 ? `<span class="cr">${r + 1}</span>` : ''}</div>`;
  }
  boardEl.innerHTML = `<div class="sqs">${h}</div><svg class="trail" viewBox="0 0 8 8"><line/></svg><div class="pcs"></div><svg class="scrib" viewBox="0 0 100 100"></svg>`;
  SQ = {}; boardEl.querySelectorAll('.sq').forEach(el => { SQ[el.dataset.s] = el; });
  renderPieces();
}
function renderPieces() {
  const box = boardEl.querySelector('.pcs'); box.innerHTML = ''; PCS = {};
  for (let s = 0; s < 120; s++) {
    if (s & 8) { s += 7; continue; }
    const p = G.st.b[s]; if (!p) continue;
    const el = document.createElement('div');
    el.className = 'p ' + (p > 0 ? 'w' : 'k'); el.innerHTML = DATA.piece(Math.abs(p), p); el.style.transition = 'none';
    place(el, s); box.appendChild(el); PCS[s] = el;
  }
  requestAnimationFrame(() => Object.values(PCS).forEach(el => { el.style.transition = ''; }));
}
function mark(cls, sqs) {
  boardEl.querySelectorAll('.sq.' + cls).forEach(e => e.classList.remove(cls));
  (sqs || []).forEach(s => SQ[s] && SQ[s].classList.add(cls));
}
function select(s) {
  G.sel = s; mark('sel', s >= 0 ? [s] : []);
  const ts = s >= 0 ? G.legal.filter(m => (m & 127) === s).map(m => m >> 7 & 127) : [];
  const cap = t => G.st.b[t] || (t === G.st.ep && Math.abs(G.st.b[s]) === E.P);
  mark('mv', ts.filter(t => !cap(t))); mark('cp', ts.filter(cap));
}
function hover(s) { // move-pattern overlay for any piece under the mouse
  if (s === hov) return; hov = s;
  mark('hv', s >= 0 && G.sel < 0 && G.st.b[s] ? E.targets(G.st, s) : []);
}
function lastMove(s, t) {
  mark('lm', [s, t]);
  const ln = boardEl.querySelector('.trail line'), [x1, y1] = xy(s), [x2, y2] = xy(t);
  ln.setAttribute('x1', x1 + .5); ln.setAttribute('y1', y1 + .5); ln.setAttribute('x2', x2 + .5); ln.setAttribute('y2', y2 + .5);
  restart(ln, 'go');
}
function snapBack(s) { const el = PCS[s]; if (!el) return; el.style.transition = 'none'; place(el, s); requestAnimationFrame(() => { el.style.transition = ''; }); }

// ---------- input: drag, tap, keyboard ----------
function sqAt(x, y) {
  const r = boardEl.getBoundingClientRect(), c = Math.floor((x - r.left) / r.width * 8), w = Math.floor((y - r.top) / r.height * 8);
  if (c < 0 || c > 7 || w < 0 || w > 7) return -1;
  return G.me < 0 ? w * 16 + 7 - c : (7 - w) * 16 + c;
}
boardEl.addEventListener('pointerdown', e => {
  if (!G || G.over) return;
  Snd.init();
  const s = sqAt(e.clientX, e.clientY); if (s < 0) return;
  curSq = s; mark('cur');
  if (G.sel >= 0 && s !== G.sel && legalTo(G.sel, s)) { tryMove(G.sel, s); return; }
  const p = G.st.b[s];
  if (canMove() && p && Math.sign(p) === G.me) {
    const was = G.sel === s; select(s); hover(-1);
    drag = { s, el: PCS[s], x: e.clientX, y: e.clientY, on: false, was };
    boardEl.setPointerCapture(e.pointerId); e.preventDefault();
  } else select(-1);
});
boardEl.addEventListener('pointermove', e => {
  if (!G) return;
  if (!drag) { if (e.pointerType === 'mouse') hover(sqAt(e.clientX, e.clientY)); return; }
  if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) { drag.on = true; drag.el.classList.add('drag'); }
  if (drag.on) { const r = boardEl.getBoundingClientRect(), z = r.width / 8; drag.el.style.transform = `translate(${e.clientX - r.left - z / 2}px,${e.clientY - r.top - z / 2}px)`; }
});
boardEl.addEventListener('pointerup', e => {
  if (!drag) return; const d = drag; drag = null;
  if (!d.on) { if (d.was) select(-1); return; }
  d.el.classList.remove('drag');
  const t = sqAt(e.clientX, e.clientY);
  if (t >= 0 && t !== d.s && legalTo(d.s, t)) tryMove(d.s, t, true); else snapBack(d.s);
});
boardEl.addEventListener('pointercancel', () => { if (drag) { drag.el.classList.remove('drag'); snapBack(drag.s); drag = null; } });
boardEl.addEventListener('pointerleave', () => G && !drag && hover(-1));
boardEl.addEventListener('keydown', e => {
  if (!G || G.revAt != null) return;
  let [c, r] = xy(curSq);
  const k = e.key;
  if (k === 'Enter' || k === ' ') { e.preventDefault(); return keyAct(); }
  if (k === 'Escape') return select(-1);
  if (k === 'ArrowLeft') c--; else if (k === 'ArrowRight') c++; else if (k === 'ArrowUp') r--; else if (k === 'ArrowDown') r++; else return;
  e.preventDefault();
  c = Math.max(0, Math.min(7, c)); r = Math.max(0, Math.min(7, r));
  curSq = G.me < 0 ? r * 16 + 7 - c : (7 - r) * 16 + c;
  mark('cur', [curSq]); announce(describe(curSq));
});
boardEl.addEventListener('focus', () => G && mark('cur', [curSq]));
boardEl.addEventListener('blur', () => mark('cur'));
function keyAct() {
  const s = curSq, p = G.st.b[s];
  if (G.sel >= 0 && legalTo(G.sel, s)) tryMove(G.sel, s);
  else if (canMove() && p && Math.sign(p) === G.me) { select(s); announce('Selected ' + describe(s)); }
  else select(-1);
}
function tryMove(s, t, dropped) {
  if (!canMove()) return;
  const ms = G.legal.filter(m => (m & 127) === s && (m >> 7 & 127) === t);
  if (!ms.length) return;
  if (ms.length === 1) { select(-1); return doMove(ms[0], dropped); }
  const pal = $('#promoPal'); // promotion, fairy pieces included
  pal.innerHTML = ms.map(m => { const ty = m >> 14 & 31; return `<button data-m="${m}">${DATA.piece(ty, G.me)}<span>${PNAME[ty]}</span></button>`; }).join('');
  openModal('promo');
  pal.onclick = e => { const b = e.target.closest('button'); if (!b) return; closeModal('promo'); select(-1); doMove(+b.dataset.m, dropped); };
}

// ---------- playing a move ----------
function doMove(m, dropped) {
  const g = G, st = g.st, s = m & 127, t = m >> 7 & 127, pr = m >> 14 & 31, fl = m >> 19, side = st.side;
  const moved = st.b[s], cs = fl === 2 ? t - 16 * side : t, cap = st.b[cs];
  const san = E.san(st, m, g.legal);
  E.make(st, m); g.moves.push(m); g.by.push(side); g.sans.push(san);
  const el = PCS[s]; delete PCS[s];
  const land = dropped ? 0 : 280;
  if (PCS[cs]) { const ce = PCS[cs]; delete PCS[cs]; setTimeout(() => { ce.classList.add('dead'); setTimeout(() => ce.remove(), 420); }, land * 0.7); }
  PCS[t] = el;
  if (dropped) snapBack(t); else place(el, t); // a dropped piece is already under the finger: no slide
  if (fl === 3) { const rf = t > s ? t + 1 : t - 2, rt = t > s ? t - 1 : t + 1, re = PCS[rf]; delete PCS[rf]; PCS[rt] = re; setTimeout(() => place(re, rt), 120); }
  setTimeout(() => {
    if (g !== G) return;
    restart(el, 'thud');
    if (cap) { Snd.cap(Math.abs(cap)); shake(E.VAL[Math.abs(cap)] >= 500 ? 8 : 4); } else if (fl === 3) Snd.castle(); else { Snd.thud(); Snd.clack(); }
    if (pr) { el.innerHTML = DATA.piece(pr, side); burst(t); burst(t, 'ring'); Snd.promote(); pop(`${PNAME[pr]}!`, true); }
  }, land);
  if (cap) g.caps[side].push(Math.abs(cap));
  lastMove(s, t);
  let res = E.status(st);
  const chk = E.inCheck(st), run = score(g, side, cap, chk);
  if (side === g.me) { g.maxCombo = Math.max(g.maxCombo, run); if (run >= 2) comboPop(run); }
  if (g.skip[side] && !res.over && !chk) { // skip card: the other side passes. a checked king can't pass, so it waits for a quiet move
    g.skip[side] = false; useEntry(g, { ply: g.moves.length, pass: 1 }); res = E.status(st); Snd.scratch();
    pop(side === g.me ? 'SKIPPED' : 'YOU GOT SKIPPED', true); setMood(side === g.me ? 'rage' : 'smirk');
  }
  if (g.moves.length > g.top) { g.top = g.moves.length; if (g.top % 12 === 0) deal(); } // new plies only, so undo can't farm items
  g.legal = res.moves || [];
  mark('chk', chk ? [st.ksq[st.side > 0 ? 0 : 1]] : []);
  if (chk) { restart(boardEl, 'check'); setTimeout(Snd.check, land); }
  renderSide(); intensity();
  announce(`${side === g.me ? 'You' : g.bot.short} played ${san}`);
  if (side !== g.me) {
    if (cap && E.VAL[Math.abs(cap)] >= 500) react('bigcap', 'smirk');
    else if (chk && !res.over) react('check', 'smirk');
  }
  if (res.over) { g.over = true; setTimeout(() => endGame(res, pr || Math.abs(moved)), land + 300); return; }
  analyse(m, side, cap, moved);
}

// points: capture = piece value, check +2, combo xN (captures on back-to-back own moves) +N
function score(g, side, cap, chk) {
  const run = g.run[side] = cap ? g.run[side] + 1 : 0;
  g.pts[side] += (cap ? E.PTS[Math.abs(cap)] : 0) + (chk ? 2 : 0) + (run >= 2 ? run : 0);
  return run;
}
// a draw goes to whoever scored more; a board loss flips if the loser has double the points and 10+ more. resigning is final
function onPoints(res, pts) {
  if (res.why === 'resignation') return res;
  const w = pts[1], b = pts[-1];
  if (!res.win) return w === b ? res : { over: 1, win: w > b ? 1 : -1, why: 'points', board: res.why };
  const lo = res.win > 0 ? b : w, hi = res.win > 0 ? w : b;
  return lo >= 2 * hi && lo - hi >= 10 ? { over: 1, win: -res.win, why: 'points', board: res.why } : res;
}
const PTS_RULE = 'Points: capture = piece value, check +2, combo xN +N. A draw goes to whoever has more. Lose on the board with double their points (and 10+ more) and you still win.';

// ---------- items: one-use pieces from other games. a log entry replays a lasting effect, so undo and resume rebuild it ----------
function applyItem(g, e) { if (e.pts) g.pts[e.c ?? g.me] += e.pts; else editBoard(g.st, e); }
function useEntry(g, e) { g.log.push(e); applyItem(g, e); }
const randItem = c => { const k = Object.keys(DATA.ITEMS).filter(id => c === G.me || id !== 'glass'); return k[Math.random() * k.length | 0]; }; // bots see threats already
function deal() {
  for (const c of [G.me, -G.me]) if ((c === G.me || G.bot.items) && G.items[c].length < 4) {
    const id = randItem(c); G.items[c].push(id);
    if (c === G.me) { Snd.blip(); pop(`+ ${DATA.ITEMS[id].name.toUpperCase()}`, true); }
  }
  renderItems();
}
function renderItems() {
  const it = id => DATA.ITEMS[id], svg = id => `<svg viewBox="0 0 100 100" aria-hidden="true">${it(id).art}</svg>`;
  $('#items').innerHTML = G.items[G.me].map((id, k) => `<button data-k="${k}" title="${it(id).name} (from ${it(id).from}): ${it(id).text}" aria-label="Use ${it(id).name}: ${it(id).text}">${svg(id)}</button>`).join('');
  $('#bItems').innerHTML = G.items[-G.me].map(id => `<span role="img" title="${it(id).name}: ${it(id).text}" aria-label="${it(id).name}">${svg(id)}</span>`).join('');
}
function useItem(c, k) { // c = side using it. returns true if the item was spent
  const g = G, id = g.items[c][k], st = g.st, ply = g.moves.length, theirK = st.ksq[c > 0 ? 1 : 0], mine = c === g.me;
  if (!id || g.over || st.side !== c) return false;
  const safe = (s, v) => { const o = st.b[s]; st.b[s] = v; const ok = !E.attacked(st.b, theirK, c); st.b[s] = o; return ok; }; // their king can't be in check on your turn
  const say = t => pop(mine ? t : `${g.bot.short}: ${t}`, true);
  let sq = -1;
  if (id === 'domino' || id === 'checker') {
    const want = (id === 'domino' ? -c : c) * E.P, v = id === 'domino' ? 0 : c * E.N, sqs = []; // knight, not queen: a free queen won 95% of test games
    for (let s = 0; s < 120; s++) if (!(s & 0x88) && st.b[s] === want && safe(s, v)) sqs.push(s);
    if (!sqs.length) { if (mine) say(id === 'domino' ? 'NO PAWN TO TOPPLE' : 'NO PAWN TO CROWN'); return false; }
    sq = id === 'domino' ? sqs[Math.random() * sqs.length | 0] : sqs.sort((a, b) => c * ((b >> 4) - (a >> 4)))[0];
    useEntry(g, { ply, s: sq, v });
  } else if (id === 'glass') {
    if (E.inCheck(st)) { say('YOU ARE THE THREAT. YOU\'RE IN CHECK'); return false; }
    threat();
  } else if (id === 'die') {
    const r = 1 + (Math.random() * 6 | 0); useEntry(g, { ply, pts: 2 * r, c }); say(`ROLLED ${r} · +${2 * r} PTS`); Snd.clack();
  } else if (id === 'skip') { g.skip[c] = true; say('SKIP ARMED'); Snd.blip(); }
  g.items[c].splice(k, 1); renderItems();
  announce(`${mine ? 'You' : g.bot.short} used ${DATA.ITEMS[id].name}`);
  if (!mine) { setMood('smirk'); react('item', 'smirk'); }
  if (sq >= 0) {
    renderPieces(); burst(sq); shake(6);
    if (id === 'domino') { Snd.cap(E.P); say('TOPPLED'); if (mine) react('captured', 'sweat'); } else { Snd.promote(); burst(sq, 'ring'); say('KING ME!'); }
    const res = E.status(st); g.legal = res.moves || [];
    mark('chk', E.inCheck(st) ? [st.ksq[c > 0 ? 0 : 1]] : []); // a toppled pawn can open a line onto your own king
    if (res.over) { g.over = true; endGame(res, 0); return true; }
  }
  renderSide(); return true;
}
function botItem(g) { // bots from The RA up spend one item a turn
  for (const id of ['checker', 'domino', 'die', 'skip']) { const k = g.items[-g.me].indexOf(id); if (k >= 0 && useItem(-g.me, k)) return true; }
  return false;
}
async function threat() { // the move the bot would play if it were its turn now
  const g = G, gen = g.gen, ply = g.moves.length, t = E.load(E.dump(g.st));
  t.side = -t.side; t.ep = -1; t.hash = E.hashOf(t);
  const r = await ask(t, { depth: 5, time: 500, q: 8 });
  if (G !== g || gen !== g.gen || ply !== g.moves.length || g.over || !r.move) return;
  mark('hint', [r.move & 127, r.move >> 7 & 127]); setTimeout(() => G === g && mark('hint'), 3400);
  announce('Threat: ' + E.san(t, r.move, E.legal(t)));
}
$('#items').onclick = e => { const b = e.target.closest('button'); if (b && canMove()) useItem(G.me, +b.dataset.k); };

async function analyse(m, side, cap, moved) {
  const g = G, gen = g.gen, ply = g.moves.length, stm = g.st.side; // side to move when asked: a slow answer can land after the next move
  if (side === g.me) g.busy = true;
  const r = await ask(g.st, { depth: 5, time: 220, q: 8 });
  if (g !== G || gen !== g.gen || g.over) return;
  const mate = Math.abs(r.score) > AI.MATE - 200 ? Math.ceil((AI.MATE - Math.abs(r.score)) / 2) : 0;
  const ev = Math.max(-2000, Math.min(2000, r.score * stm)), prev = g.ev;
  g.ev = ev; g.evs[ply] = ev; g.best[ply] = r.move; evalBar(ev, mate);
  if (side === g.me) judge(prev, ev, m, cap, moved);
  if (ply !== g.moves.length) return; // a newer move already took the turn
  if (g.st.side !== g.me) botTurn(); else if (side === g.me) { g.busy = false; renderSide(); }
}
function judge(prev, ev, m, cap, moved) {
  const g = G, me = g.me, i = g.sans.length - 1, drop = wp(me * prev) - wp(me * ev);
  let said = true;
  if (drop >= 0.18) { g.blunders++; g.marks[i] = '??'; Snd.scratch(); Snd.crowd('ooh'); react('blunder', 'smirk'); }
  else if (drop <= 0.03 && wp(me * prev) > 0.2 && isSac(m, cap, G.st, me)) { g.brill++; g.marks[i] = '!!'; brilliant(m >> 7 & 127); react('good', 'sweat'); } // no '!!' once the game is already gone
  else if (drop <= 0.02 && g.moves.length > 8 && Math.random() < 0.22) { g.marks[i] = '!'; react('good', 'sweat'); }
  else said = false;
  if (!said && g.bot.lines.queen && !g.saidQ && Math.abs(moved) === E.Q && g.moves.length <= 10) { g.saidQ = 1; react('queen', 'rage'); said = true; }
  if (!said && (m >> 19) === 3 && g.bot.lines.castle) { react('castle', 'smirk'); said = true; }
  if (!said && Math.abs(moved) === E.R && g.bot.lines.rook && Math.random() < 0.4) { react('rook', 'rage'); said = true; }
  if (!said && cap && E.VAL[Math.abs(cap)] >= 300) react('captured', 'rage');
  renderSide();
}
function book(g) { // opening bias: '*' = any move
  const lines = g.bot.book?.[g.me > 0 ? 'b' : 'w']; // beginner bots have no book
  if (!lines || g.moves.length > 10) return 0;
  const hist = g.moves.map(m => E.sq(m & 127) + E.sq(m >> 7 & 127)), opts = [];
  for (const L of lines) { const tk = L.split(' '); if (tk.length > hist.length && hist.every((h, i) => tk[i] === '*' || tk[i] === h)) opts.push(tk[hist.length]); }
  const pick = opts[Math.random() * opts.length | 0];
  return pick && pick !== '*' ? g.legal.find(m => E.sq(m & 127) + E.sq(m >> 7 & 127) === pick && !(m >> 14 & 31)) || 0 : 0;
}
async function botTurn() {
  const g = G, gen = g.gen, bot = g.bot, fresh = () => G === g && gen === g.gen && !g.over;
  g.busy = true; renderSide();
  const bev = -g.me * g.ev;
  g.low = bev < -1400 ? (g.low || 0) + 1 : 0;
  if (bot.resign && g.low >= 2 && g.moves.length > 20) return endGame({ over: 1, win: g.me, why: 'resignation' });
  if (bot.items && botItem(g)) { await sleep(900); if (!fresh()) return; }
  const long = g.moves.length > 6 && Math.random() < 0.14, t0 = performance.now();
  const tt = setTimeout(() => fresh() && react('think', 'idle'), long ? 350 : 2400);
  const r = await ask(g.st, Object.assign({}, bot.ai, { seed: Math.random() * 2147483647 | 0, bias: book(g), biasV: 60 + bot.ai.noise }));
  const wait = (long ? 2800 : bot.delay + Math.random() * 500) - (performance.now() - t0);
  if (fresh() && wait > 0) await sleep(wait);
  clearTimeout(tt);
  if (!fresh() || !r.move) return;
  if (r.score > AI.MATE - 200 && !g.saidMate) { g.saidMate = 1; react('mate', 'smirk'); }
  g.busy = false;
  doMove(r.move);
}

// ---------- side panel ----------
function renderSide() {
  const g = G, last = g.revAt != null ? g.revAt - 1 : g.sans.length - 1, cell = i => g.sans[i] ? `<span data-i="${i}"${i === last ? ' class="cur"' : ''}>${g.sans[i]}${g.marks[i] || ''}</span>` : '<span></span>';
  let h = '';
  for (let i = 0; i < g.sans.length; i += 2) h += `<li><span class="n">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</li>`;
  const ml = $('#moves'); ml.innerHTML = h;
  if (g.revAt != null) ml.querySelector('.cur')?.scrollIntoView({ block: 'nearest' }); else ml.scrollTop = ml.scrollHeight;
  const pts = c => g.caps[c].reduce((a, t) => a + E.PTS[t], 0), diff = pts(g.me) - pts(-g.me);
  const tag = c => `<b class="pts" title="${PTS_RULE}">${g.pts[c]} PTS</b>`;
  const row = c => g.caps[c].slice().sort((a, b) => E.VAL[b] - E.VAL[a]).map(t => DATA.piece(t, -c)).join('');
  $('#capTop').innerHTML = row(-g.me) + (diff < 0 ? `<span class="adv">+${-diff}</span>` : '') + tag(-g.me);
  $('#capBot').innerHTML = row(g.me) + (diff > 0 ? `<span class="adv">+${diff}</span>` : '') + tag(g.me);
  $('#turn').textContent = g.over ? 'Game over' : g.st.side === g.me ? `Your move · ${g.mode}${g.skip[g.me] ? ' · skip armed' : ''}${g.skip[-g.me] ? ' · their skip is armed' : ''}` : `${g.bot.short} is thinking…`;
  $('#bUndo').disabled = g.mode !== 'casual' || g.over || !humanMoves();
  $('#bUndo').title = g.mode === 'casual' ? 'Take back your last move' : 'No undo in ranked';
  $('#bHint').disabled = $('#bDraw').disabled = $('#bResign').disabled = g.over;
}
function evalBar(ev, mate) {
  const bar = $('.evalbar');
  bar.classList.toggle('flip', G.me < 0);
  bar.style.setProperty('--ev', (100 * wp(ev)).toFixed(1) + '%');
  $('#evalTxt').textContent = mate ? (ev > 0 ? '#' : '-#') + mate : (ev > 0 ? '+' : '') + (ev / 100).toFixed(1);
}
function intensity() { // music creeps up as the board empties
  let npm = 0;
  for (let s = 0; s < 120; s++) { if (s & 8) { s += 7; continue; } const p = Math.abs(G.st.b[s]); if (p > 1 && p !== 6) npm += E.VAL[p]; }
  Snd.level(Math.max(0, 1 - npm / G.npm0) * 1.15 + (E.inCheck(G.st) ? 0.25 : 0));
}

// ---------- the bot's face and mouth ----------
function type(el, text, done) {
  clearInterval(el._t); let i = 0; el.textContent = ''; el.parentElement.classList.add('typing');
  el._t = setInterval(() => {
    el.textContent = text.slice(0, ++i); if (i % 2) Snd.blip();
    if (i >= text.length) { clearInterval(el._t); el._t = 0; el.parentElement.classList.remove('typing'); done && done(); }
  }, 24);
}
function setMood(m) {
  const a = $('#gAva'); a.innerHTML = DATA.face(G.bot.id, m);
  if (m !== 'idle') restart(a, 'jolt');
  clearTimeout(moodT); moodT = setTimeout(() => G && (a.innerHTML = DATA.face(G.bot.id, 'idle')), 2800);
}
function react(ev, mood) {
  const L = G && G.bot.lines[ev]; if (!L) return;
  setMood(mood);
  const b = $('#bub'); b.classList.add('on'); b.classList.remove('old');
  type($('#bubT'), Array.isArray(L) ? L[Math.random() * L.length | 0] : L);
  clearTimeout(react.t); react.t = setTimeout(() => b.classList.add('old'), 7000);
}

// ---------- effects ----------
function shake(a) { if (save.rfx) return; const app = $('#app'); app.style.setProperty('--a', a); restart(app, 'shake'); }
function flash() { if (!save.rfx) restart($('#flash'), 'go'); }
function burst(s, cls = '') {
  const d = document.createElement('div'), [c, r] = xy(s);
  d.className = 'burst ' + cls; d.style.setProperty('--at', `translate(${c * 100}%,${r * 100}%)`);
  boardEl.querySelector('.pcs').appendChild(d); setTimeout(() => d.remove(), 800);
}
function pop(txt, sm) { const d = document.createElement('div'); d.className = 'pop' + (sm ? ' sm' : ''); d.textContent = txt; $('#pop').appendChild(d); setTimeout(() => d.remove(), 1600); }
function comboPop(n) { const c = $('#combo'); c.textContent = `COMBO x${n}`; restart(c, 'on'); Snd.crowd('cheer'); }
function brilliant(t) { pop('BRILLIANT!!'); burst(t, 'ring'); burst(t); Snd.brilliant(); flash(); }
function slam(txt, sm) { const el = $('#slam'); el.textContent = txt; el.className = sm ? 'sm' : ''; restart(el, 'go'); }
function confetti(n, dur) {
  const cv = $('#conf'), x = cv.getContext('2d'), W = cv.width = innerWidth, H = cv.height = innerHeight, t0 = performance.now();
  const ps = Array.from({ length: n }, () => ({ x: Math.random() * W, y: -Math.random() * H * 0.7 - 20, w: 6 + Math.random() * 9, h: 3 + Math.random() * 5,
    vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3.5, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3, o: 0.55 + Math.random() * 0.45 }));
  (function f(t) {
    x.clearRect(0, 0, W, H);
    const fade = Math.min(1, (dur - (t - t0)) / 700);
    for (const p of ps) {
      p.x += p.vx + Math.sin((t + p.a * 300) / 400) * 0.6; p.y += p.vy; p.a += p.va;
      x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.globalAlpha = p.o * fade; x.fillStyle = '#fff';
      x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.a)) + 1); x.restore();
    }
    if (t - t0 < dur) requestAnimationFrame(f); else x.clearRect(0, 0, W, H);
  })(t0);
}
function scribble() {
  const R = (a, b) => (a + Math.random() * (b - a)).toFixed(1);
  let h = '';
  for (let i = 0; i < 7; i++) {
    let d = `M${R(8, 92)} ${R(8, 92)}`;
    for (let k = 0; k < 5; k++) d += ` Q${R(0, 100)} ${R(0, 100)} ${R(5, 95)} ${R(5, 95)}`;
    h += `<path d="${d}" style="animation-delay:${i * 0.15}s"/>`;
  }
  h += `<path d="M30 30L70 70M70 30L30 70" style="stroke-width:3;animation-delay:1.1s"/><text x="50" y="92" text-anchor="middle" style="animation-delay:1.4s">${SCRIB[G.bot.id]}</text>`;
  boardEl.querySelector('.scrib').innerHTML = h;
}

// ---------- game over ----------
function endGame(res, mover) {
  const g = G; if (g.done) return;
  if (mover !== undefined) g.evs[g.moves.length] = res.win * 2000; // ended by a move: mate or a dead draw, no search needed
  res = onPoints(res, g.pts);
  g.over = g.done = true;
  try { g.rev = review(g); g.marks = {}; g.rev.rank.forEach((r, i) => { if (MARK[r]) g.marks[i] = MARK[r]; }); } catch (e) { g.rev = null; console.error(e); } // a review bug must not block the result screen g.busy = false; select(-1); renderSide(); resetWorker();
  const win = res.win === g.me, loss = res.win === -g.me, mate = res.why === 'checkmate', newU = [];
  const un = l => { if (!save.unl.includes(l)) { save.unl.push(l); newU.push(l); } };
  if (win) {
    save.wins++; save.streak++; un('G');
    if (save.streak >= 3) un('Z');
    if (mate && mover >= 7) un('U');
    if (g.story != null) { un(g.bot.unlock); save.beat[g.bot.id] = 1; save.story = Math.max(save.story, g.story + 1); }
  } else if (loss) save.streak = 0;
  persist();
  g.result = { win, loss, why: res.why, board: res.board, newU };
  const done = () => G === g && showResult();
  if (win && mate) {
    const kel = PCS[g.st.ksq[g.st.side > 0 ? 0 : 1]];
    Snd.stop(0.01); // the music cuts
    setTimeout(() => kel && kel.classList.add('topple'), 250);
    setTimeout(() => { flash(); Snd.slam(); Snd.crowd('roar'); slam('CHECKMATE'); shake(16); confetti(save.rfx ? 60 : 240, 5200); react('lose', 'rage'); }, 1900);
    setTimeout(done, 4800);
  } else if (win) {
    Snd.crowd('cheer'); slam(res.why === 'resignation' ? 'THEY FOLDED' : res.why === 'points' ? 'WON ON POINTS' : 'W', true); confetti(save.rfx ? 30 : 100, 3600); react('lose', 'sweat');
    setTimeout(done, 3400);
  } else if (loss) {
    Snd.stop(0.3); Snd.lightsOut(); $('#dark').classList.add('on');
    setTimeout(() => {
      const bf = $('#bigface'), L = g.bot.lines.win;
      bf.querySelector('.bf-ava').innerHTML = `<div class="ava">${DATA.face(g.bot.id, 'smirk')}</div>`;
      bf.classList.add('on'); type(bf.querySelector('.bf-line'), L[Math.random() * L.length | 0]); Snd.crowd('ooh');
    }, 900);
    setTimeout(() => { $('#bigface').classList.remove('on'); $('#dark').classList.remove('on'); scribble(); }, 4600);
    setTimeout(done, 6600);
  } else {
    Snd.stutter(); restart($('#shrug'), 'go'); react('draw', 'idle');
    setTimeout(done, 2900);
  }
}
function showResult() {
  const g = G, r = g.result, me = g.me, secs = (Date.now() - g.t0) / 1000 | 0;
  $('#rTitle').textContent = r.win ? (r.why === 'checkmate' ? 'Checkmate' : 'You win') : r.loss ? (r.why === 'checkmate' ? 'Checkmated' : 'You lose') : r.why === 'stalemate' ? 'Stalemate' : 'Draw';
  $('#rWhy').textContent = `${r.win ? 'You beat' : r.loss ? 'You lost to' : 'You drew with'} ${g.bot.name} ${r.why === 'points' ? `on points, ${g.pts[me]}–${g.pts[-me]} (${r.board} on the board)` : `by ${r.why}`}.`;
  $('#rFlaw').classList.toggle('on', r.win && !g.blunders);
  const stats = [['Moves', Math.ceil(g.moves.length / 2)], ['Captures', g.caps[me].length], ['Points', `${g.pts[me]}–${g.pts[-me]}`],
    ['Best combo', 'x' + g.maxCombo], ['Hints', g.hints], ['Time', `${secs / 60 | 0}:${String(secs % 60).padStart(2, '0')}`]];
  $('#rStats').innerHTML = stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('#rRev').innerHTML = g.rev ? reviewCard(g) : ''; $('#rReview').hidden = !g.rev;
  $('#rNext').hidden = g.story == null;
  $('#rNext').textContent = r.win ? (g.story >= DATA.STORY.length - 1 ? 'The ending' : 'Next room') : 'Retry';
  $('#rAgain').hidden = g.story != null;
  openModal('result');
  r.newU.forEach((l, i) => setTimeout(() => unlockToast(l), 600 + i * 1000));
}

// ---------- game review: rank every move from the evals kept during the game, chess.com style ----------
function reviewCard(g) {
  const rv = g.rev, me = g.me, n = g.moves.length, cnt = (r, c) => rv.rank.filter((x, i) => x === r && g.by[i] === c).length;
  const acc = c => rv.acc[c].length ? Math.round(rv.acc[c].reduce((a, b) => a + b) / rv.acc[c].length) + '%' : '–'; // shortcut: plain mean; lichess also weights by volatility
  const pts = []; for (let i = 0; i <= n; i++) if (g.evs[i] != null) pts.push([n ? i / n * 100 : 0, 20 - 18 * (2 * wp(me * g.evs[i]) - 1)]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L');
  const svg = pts.length < 2 ? '' : `<svg class="egraph" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Who was winning, move by move. Above the line, you were ahead."><path class="ar" d="M${pts[0][0]},20L${line}L${pts[pts.length - 1][0].toFixed(1)},20Z"/><path class="mid" d="M0 20H100"/><path class="ln" d="M${line}"/></svg>`;
  return svg + `<table class="rtab"><tr><th></th><th>You</th><th>${g.bot.short}</th></tr><tr><td>Accuracy</td><td>${acc(me)}</td><td>${acc(-me)}</td></tr>`
    + RANKS.filter(([r]) => cnt(r, me) + cnt(r, -me)).map(([r, s]) => `<tr><td>${r} <b>${s}</b></td><td>${cnt(r, me)}</td><td>${cnt(r, -me)}</td></tr>`).join('') + '</table>';
}
function reviewAt(k) { // show the board after move k-1, its rank and the better move
  const g = G, rv = g.rev, i = Math.max(0, Math.min(g.moves.length, k)) - 1, m = g.moves[i];
  g.revAt = i + 1; g.st = E.load(E.dump(rv.pos[i + 1])); renderPieces(); select(-1);
  if (m != null) lastMove(m & 127, m >> 7 & 127); else mark('lm');
  mark('chk', E.inCheck(g.st) ? [g.st.ksq[g.st.side > 0 ? 0 : 1]] : []);
  mark('best', rv.best[i] ? [rv.best[i] & 127, rv.best[i] >> 7 & 127] : []);
  if (g.evs[i + 1] != null) evalBar(g.evs[i + 1]);
  const t = m == null ? 'Start position' : `${(i >> 1) + 1}${i % 2 ? '...' : '.'} ${g.sans[i]} · ${rv.rank[i] || (g.log.some(e => e.ply === i && e.s != null) ? 'not ranked (item used)' : 'not ranked')}${rv.bestSan[i] ? ` · best was ${rv.bestSan[i]}` : ''}`;
  $('#rvTxt').textContent = t; announce(t); renderSide();
}
$('#rReview').onclick = () => { closeModal('result'); $('.side').classList.add('rv'); boardEl.querySelector('.scrib').innerHTML = ''; reviewAt(G.moves.length); }; // the loss scribble would hide the board
$('#rvPrev').onclick = () => reviewAt(G.revAt - 1);
$('#rvNext').onclick = () => reviewAt(G.revAt + 1);
$('#rvDone').onclick = () => openModal('result');
$('#moves').addEventListener('click', e => { const s = e.target.closest('[data-i]'); if (s && G && G.revAt != null) reviewAt(+s.dataset.i + 1); });
addEventListener('keydown', e => {
  if (!G || G.revAt == null || document.querySelector('.modal.on') || !/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault(); reviewAt(G.revAt + (e.key === 'ArrowLeft' ? -1 : 1));
});

// ---------- start, undo, hint, draw, resign ----------
function startGame(o) { // o: {bot, me 1|-1, mode, setup:{w,b} letters, story index|null, moves?}
  resetWorker();
  const T = l => E.T[l], botL = o.setup[o.me > 0 ? 'b' : 'w'];
  const pm = [E.Q, E.R, E.B, E.N].concat(save.unl.map(T)), pb = [E.Q, E.R, E.B, E.N].concat([...new Set(botL.map(T).filter(t => t > 6))]);
  const setup = { w: o.setup.w.map(T), b: o.setup.b.map(T), pw: o.me > 0 ? pm : pb, pb: o.me > 0 ? pb : pm };
  G = { bot: o.bot, me: o.me, mode: o.mode, story: o.story ?? null, setup, setupL: o.setup, st: E.create(setup), moves: [], sans: [], marks: {},
    caps: { 1: [], '-1': [] }, ev: 0, evs: o.evs ? o.evs.slice() : [0], best: o.best ? o.best.slice() : [], pts: { 1: 0, '-1': 0 }, run: { 1: 0, '-1': 0 }, items: { 1: [], '-1': [] }, log: o.log || [], top: o.top || 0, skip: { 1: false, '-1': false }, by: [], maxCombo: 0, blunders: 0, brill: 0, hints: 0, gen: 1, sel: -1, busy: false, over: false, t0: Date.now() };
  G.npm0 = setup.w.concat(setup.b).reduce((a, t) => a + E.VAL[t], 0);
  $('#gAva').innerHTML = DATA.face(o.bot.id); $('#gName').textContent = o.bot.name; $('#gElo').textContent = `${o.bot.elo} · ${o.bot.tag}`;
  $('#bub').classList.remove('on'); $('#dark').classList.remove('on'); $('#bigface').classList.remove('on'); boardEl.classList.remove('check');
  curSq = o.me > 0 ? 0x14 : 0x64;
  if (Array.isArray(o.items)) G.items[o.me] = o.items.slice(); // older saves kept only your items
  else if (o.items) G.items = { 1: o.items[1].slice(), '-1': o.items[-1].slice() };
  else { G.items[o.me] = [randItem(o.me), randItem(o.me)]; if (o.bot.items) G.items[-o.me] = [randItem(-o.me), randItem(-o.me)]; }
  if (o.skip) G.skip = typeof o.skip === 'object' ? { ...o.skip } : { [o.me]: true, [-o.me]: false };
  $('.side').classList.remove('rv');
  buildBoard(); renderItems();
  if (o.moves && o.moves.length) { G.moves = o.moves.slice(); rebuild(); } else { G.legal = E.legal(G.st); renderSide(); evalBar(0); }
  show('game'); Snd.start(); intensity();
  setTimeout(() => G && !G.moves.length && react('start', 'smirk'), 500);
  if (G.st.side !== G.me) setTimeout(() => G && !G.over && botTurn(), 1000);
}
function rebuild() { // replay the move list from the setup (undo and resume use this)
  const g = G; g.st = E.create(g.setup); g.caps = { 1: [], '-1': [] }; g.sans = []; g.by = []; g.pts = { 1: 0, '-1': 0 }; g.run = { 1: 0, '-1': 0 };
  g.log = g.log.filter(e => e.ply <= g.moves.length); // effects past the new end go; the items stay spent
  const at = i => g.log.forEach(e => e.ply === i && applyItem(g, e));
  g.moves.forEach((m, i) => {
    at(i);
    const t = m >> 7 & 127, side = g.st.side, cap = g.st.b[(m >> 19) === 2 ? t - 16 * side : t];
    if (cap) g.caps[side].push(Math.abs(cap));
    g.by.push(side); g.sans.push(E.san(g.st, m, E.legal(g.st))); E.make(g.st, m); score(g, side, cap, E.inCheck(g.st));
  });
  at(g.moves.length);
  for (const k in g.marks) if (k >= g.sans.length) delete g.marks[k];
  g.legal = E.status(g.st).moves || [];
  g.evs.length = g.best.length = g.moves.length + 1; g.ev = g.evs[g.moves.length] ?? 0;
  renderPieces(); select(-1);
  const lm = g.moves[g.moves.length - 1];
  if (lm) lastMove(lm & 127, lm >> 7 & 127); else mark('lm');
  mark('chk', E.inCheck(g.st) ? [g.st.ksq[g.st.side > 0 ? 0 : 1]] : []);
  renderSide(); evalBar(g.ev);
}
function undoMove() {
  const g = G; if (!g || g.over || g.mode !== 'casual' || !humanMoves() || document.querySelector('.modal.on')) return;
  resetWorker(); g.gen++; g.busy = false;
  do { g.moves.length--; rebuild(); } while (g.st.side !== g.me); // a skip card breaks move parity, so pop until it's your move
  Snd.ui();
}
async function hint() {
  const g = G; if (!canMove()) return;
  g.hints++; $('#bHint').disabled = true;
  const gen = g.gen, ply = g.moves.length, r = await ask(g.st, { depth: 6, time: 700, q: 8 });
  if (G !== g || gen !== g.gen || ply !== g.moves.length || g.over || !r.move) return;
  $('#bHint').disabled = false;
  mark('hint', [r.move & 127, r.move >> 7 & 127]); setTimeout(() => G === g && mark('hint'), 3400);
  announce('Hint: ' + E.san(g.st, r.move, g.legal));
}
function offerDraw() {
  const g = G; if (!canMove()) return;
  if (g.drawAt != null && g.moves.length - g.drawAt < 10) return react('decline', 'idle');
  g.drawAt = g.moves.length;
  const bev = -g.me * g.ev, lead = g.pts[-g.me] - g.pts[g.me]; // a draw hands the win to whoever leads on points
  if (lead > 0 || (!lead && (bev <= -150 || (Math.abs(bev) <= 40 && g.moves.length >= 40)))) endGame({ over: 1, win: 0, why: 'agreement' });
  else react('decline', 'smirk');
}
$('#bUndo').onclick = undoMove;
$('#bHint').onclick = hint;
$('#bDraw').onclick = offerDraw;
$('#bResign').onclick = () => G && !G.over && confirmBox('Resign this game?', () => endGame({ over: 1, win: -G.me, why: 'resignation' }));
