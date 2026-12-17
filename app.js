/* THE BASEMENT: menus, progress, story, locker, the fridge. */
const KEY = 'basement.v1', BUDGET = 34;
const STD_L = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'], ALL_FAIRY = DATA.FAIRY.map(f => f.l);
const defaults = () => ({ unl: ['X'], story: 0, streak: 0, wins: 0, beat: {}, vol: 0.7, mute: false, rfx: matchMedia('(prefers-reduced-motion: reduce)').matches,
  warned: false, cheat: false, found: {}, noBudget: false, botEdit: false, load: STD_L.slice(), botLoad: STD_L.slice(), side: 'w', mode: 'casual' });
let save = defaults(), screen = 'title';
try { save = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* private mode: play without saving */ }
if (save.rook) save.found.gotham = 1; // older saves found him as save.rook
function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* storage full or blocked */ } }
const palette = () => ['N', 'B', 'R', 'Q'].concat(ALL_FAIRY.filter(l => save.unl.includes(l)));
const fixRank = L => STD_L.map((d, i) => i === 4 ? 'K' : palette().includes(L[i]) ? L[i] : d); // never keep a piece you no longer own

// ---------- settings ----------
function applyFx() { document.documentElement.classList.toggle('rfx', !!save.rfx); $('#rfx').setAttribute('aria-pressed', !!save.rfx); }
function syncSnd() { $('#mute').setAttribute('aria-pressed', !!save.mute); $('#mute').textContent = save.mute ? 'Sound off' : 'Sound on'; $('#vol').value = save.vol; }
$('#rfx').onclick = () => { save.rfx = !save.rfx; applyFx(); persist(); };
$('#mute').onclick = () => { Snd.init(); save.mute = !save.mute; Snd.setMute(save.mute); syncSnd(); persist(); };
$('#vol').oninput = e => { Snd.init(); save.vol = +e.target.value; Snd.setVol(save.vol); persist(); };

// ---------- screens + modals ----------
function show(id) {
  document.querySelectorAll('.scr').forEach(s => s.classList.toggle('on', s.id === id));
  screen = id; $('#app').classList.toggle('ingame', id === 'game');
  if (id === 'select') renderCards();
  if (id === 'story') renderRooms();
  if (id === 'locker') renderLocker();
  if (id !== 'game') { Snd.start(); Snd.level(0.12); }
}
let lastFocus = null;
function openModal(id) {
  lastFocus = document.activeElement; const m = $('#' + id); m.classList.add('on');
  setTimeout(() => { const b = m.querySelector('button:not([hidden]):not([disabled])'); b && b.focus(); }, 30);
}
function closeModal(id) { $('#' + id).classList.remove('on'); if (lastFocus && lastFocus.focus) lastFocus.focus(); }
function confirmBox(text, yes) {
  $('#cfText').textContent = text; openModal('confirm');
  $('#cfYes').onclick = () => { closeModal('confirm'); yes(); };
  $('#cfNo').onclick = () => closeModal('confirm');
}
function toast(html) { const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = html; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 4100); }
function unlockToast(l) { const f = DATA.FAIRY.find(x => x.l === l); Snd.unlock(); toast(`${DATA.piece(E.T[l], 1)}<div>UNLOCKED: ${f.name.toUpperCase()}<small>${f.move}</small></div>`); }
function leave() { if (G) { G.over = true; G.gen++; } resetWorker(); ['result', 'confirm', 'promo'].forEach(id => $('#' + id).classList.remove('on')); show('title'); }
$('#home').onclick = () => { Snd.ui(); if (screen === 'game' && G && !G.over) confirmBox('Leave this game? It will not count.', leave); else leave(); };

// ---------- title ----------
document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { Snd.ui(); if (b.dataset.go === 'quick') quick(); else show(b.dataset.go); }; });
function quick() { const pool = DATA.BOTS.filter(b => !locked(b) && !hidden(b)); begin(pool[Math.random() * pool.length | 0], null, Math.random() < 0.5 ? 1 : -1, 'casual', true); }
const hidden = b => b.secret && !save.found[b.id] && !save.cheat; // typing one of b.secret on the title screen finds him
const nextRoom = i => { while (DATA.STORY[i] && hidden(DATA.bot(DATA.STORY[i].bot))) i++; return i; }; // story skips his boiler room while he's hidden
const locked = b => b.id === 'landlord' && !save.cheat && nextRoom(save.story) < 5;
const botRank = () => save.cheat && save.botEdit ? save.botLoad.slice() : STD_L.slice();
function begin(bot, story, me, mode, skipLoadout) {
  const go = () => { const mine = fixRank(save.load); startGame({ bot, me, mode, story, setup: me > 0 ? { w: mine, b: botRank() } : { w: botRank(), b: mine } }); };
  if (skipLoadout) go(); else loadout(go);
}

// ---------- pick opponent ----------
function syncSeg() {
  document.querySelectorAll('[data-side]').forEach(b => b.setAttribute('aria-checked', b.dataset.side === save.side));
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-checked', b.dataset.mode === save.mode));
}
document.querySelectorAll('[data-side],[data-mode]').forEach(b => {
  b.onclick = () => { if (b.dataset.side) save.side = b.dataset.side; else save.mode = b.dataset.mode; persist(); syncSeg(); Snd.ui(); };
});
function renderCards() {
  $('#cards').innerHTML = DATA.BOTS.filter(b => !hidden(b)).map(b => {
    const lock = locked(b);
    return `<button class="bc${lock ? ' locked' : ''}" data-bot="${b.id}"><span class="tt">${lock ? 'Reach his office in Story Mode first.' : ''}</span><div class="ava">${DATA.face(b.id)}</div><b>${lock ? '???' : b.name}</b><span class="elo">${b.elo} Elo</span><span class="tg">${lock ? 'owner of the house' : b.tag}</span></button>`;
  }).join('');
  syncSeg();
}
let hovCard = null;
const taunt = e => {
  const c = e.target.closest('.bc'); if (!c || c === hovCard) return; hovCard = c;
  const b = DATA.bot(c.dataset.bot); if (locked(b)) return;
  type(c.querySelector('.tt'), b.lines.taunt[Math.random() * b.lines.taunt.length | 0]); c.querySelector('.ava').innerHTML = DATA.face(b.id, 'smirk');
};
$('#cards').addEventListener('pointerover', taunt);
$('#cards').addEventListener('focusin', taunt);
$('#cards').addEventListener('pointerleave', () => { hovCard = null; });
$('#cards').addEventListener('click', e => {
  const c = e.target.closest('.bc'); if (!c) return;
  const b = DATA.bot(c.dataset.bot); if (locked(b)) return Snd.scratch();
  Snd.ui(); begin(b, null, save.side === 'r' ? (Math.random() < 0.5 ? 1 : -1) : save.side === 'w' ? 1 : -1, save.mode);
});

// ---------- loadout ----------
let ldSel = null, ldGo = null;
const cost = L => L.reduce((a, l) => a + E.PTS[E.T[l]], 0);
function renderLoad() {
  const rank = (L, who) => L.map((l, i) => `<button data-who="${who}" data-i="${i}" class="${ldSel && ldSel.who === who && ldSel.i === i ? 'on' : ''}${l !== STD_L[i] ? ' fx' : ''}" ${l === 'K' ? 'disabled' : ''} aria-label="${'abcdefgh'[i]} file, ${PNAME[E.T[l]]}">${DATA.piece(E.T[l], who === 'me' ? 1 : -1)}</button>`).join('');
  save.load = fixRank(save.load); save.botLoad = fixRank(save.botLoad);
  $('#myRank').innerHTML = rank(save.load, 'me');
  $('#botWrap').hidden = !(save.cheat && save.botEdit);
  $('#botRank').innerHTML = rank(save.botLoad, 'bot');
  const c = cost(save.load), over = !save.noBudget && c > BUDGET;
  $('#budget').textContent = save.noBudget ? `${c} pts · no budget` : `${c} / ${BUDGET} pts`;
  $('#budget').classList.toggle('over', over);
  $('#lPlay').disabled = over;
  $('#palette').innerHTML = ldSel
    ? palette().map(l => `<button data-l="${l}">${DATA.piece(E.T[l], ldSel.who === 'me' ? 1 : -1)}<span>${PNAME[E.T[l]]} · ${E.PTS[E.T[l]]}</span></button>`).join('')
    : '<p class="sub">Tap a slot, then pick what goes there. The king stays put.</p>';
}
$('#loadout').addEventListener('click', e => {
  const s = e.target.closest('[data-i]'), p = e.target.closest('[data-l]');
  if (s) { ldSel = { who: s.dataset.who, i: +s.dataset.i }; Snd.ui(); renderLoad(); }
  else if (p && ldSel) { (ldSel.who === 'me' ? save.load : save.botLoad)[ldSel.i] = p.dataset.l; Snd.clack(); persist(); renderLoad(); }
});
$('#lReset').onclick = () => { save.load = STD_L.slice(); save.botLoad = STD_L.slice(); ldSel = null; persist(); renderLoad(); };
$('#lCancel').onclick = () => closeModal('loadout');
$('#lPlay').onclick = () => { closeModal('loadout'); if (ldGo) ldGo(); };
function loadout(go) {
  ldGo = go; ldSel = null;
  $('#lPlay').textContent = go ? 'Play' : 'Save';
  $('#lHint').textContent = save.noBudget ? 'Cheats on: no budget. Go wild.' : `Swap fairy pieces into your back rank. Standard set is 31 pts, house budget is ${BUDGET}.`;
  renderLoad(); openModal('loadout');
}

// ---------- story ----------
function renderRooms() {
  const at = nextRoom(save.story), vis = DATA.STORY.map((r, i) => [r, i]).filter(([r]) => !hidden(DATA.bot(r.bot))), n = vis.length;
  $('#rooms').innerHTML = vis.map(([r, i], k) => {
    const b = DATA.bot(r.bot), f = DATA.FAIRY.find(x => x.l === b.unlock), own = save.unl.includes(b.unlock), lock = i > at, cur = i === at;
    return `<li class="room${lock ? ' locked' : ''}${cur ? ' cur' : ''}"><div class="ava">${lock ? '' : DATA.face(b.id)}</div>
      <div><span class="t">${b.time} · room ${k + 1} of ${n}</span><h3>${b.room}</h3><span>${lock ? '???' : `${b.name} · ${b.elo}`}</span>
      <div class="rw">${DATA.piece(E.T[b.unlock], 1, own ? '' : 'z')} Reward: ${own ? f.name : 'a locked piece'}</div></div>
      ${lock ? '<span class="st">Locked</span>' : `<button class="go${cur ? ' big' : ''}" data-room="${i}">${save.beat[b.id] ? 'Replay' : 'Enter'}</button>`}</li>`;
  }).join('') + (at >= DATA.STORY.length ? '<li class="room cur"><div></div><div><span class="t">4:12 AM</span><h3>Lights on</h3><span>You cleared the basement.</span></div><button class="go" data-end="1">Watch the ending</button></li>' : '');
}
$('#rooms').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  Snd.ui(); if (b.dataset.end) ending(); else playRoom(+b.dataset.room);
});
function playRoom(i) { const r = DATA.STORY[i], b = DATA.bot(r.bot); cutscene([['', r.scene], [b.id, b.lines.intro]], () => begin(b, i, 1, save.mode)); }
function ending() {
  cutscene(DATA.ENDING.map(t => ['', t]), () => {
    show('title'); confetti(save.rfx ? 60 : 220, 5200); Snd.crowd('roar');
    toast('<div>ONE NIGHT: CLEARED<small>six rooms, zero sleep. legend behavior.</small></div>');
  });
}
let cutQ = [], cutDone = null;
function cutscene(lines, done) { cutQ = lines.slice(); cutDone = done; openModal('cut'); Snd.crowd('murmur'); nextCut(); }
function nextCut() {
  const t = $('#cutText');
  if (t._t) { clearInterval(t._t); t._t = 0; t.textContent = t._full; t.parentElement.classList.remove('typing'); return; } // first click finishes the line
  const l = cutQ.shift();
  if (!l) { closeModal('cut'); if (cutDone) cutDone(); return; }
  const b = l[0] && DATA.bot(l[0]);
  $('#cutAva').innerHTML = b ? `<div class="ava">${DATA.face(b.id, 'smirk')}</div>` : '';
  $('#cutName').textContent = b ? b.name : '';
  $('.cutbox').classList.toggle('narr', !b);
  t._full = l[1]; type(t, l[1]);
}
$('#cut').addEventListener('click', nextCut);

// ---------- result buttons ----------
$('#rMenu').onclick = () => { closeModal('result'); show(G && G.story != null ? 'story' : 'title'); };
$('#rAgain').onclick = () => { closeModal('result'); startGame({ bot: G.bot, me: G.me, mode: G.mode, story: null, setup: G.setupL }); };
$('#rNext').onclick = () => {
  closeModal('result'); const g = G, i = g.story;
  if (!g.result.win) return cutscene([[g.bot.id, g.bot.lines.retry]], () => startGame({ bot: g.bot, me: 1, mode: g.mode, story: i, setup: g.setupL }));
  const j = nextRoom(i + 1); if (j < DATA.STORY.length) playRoom(j); else ending();
};

// ---------- piece locker ----------
function mini(t) { // move pattern from d4 on an empty board; the grasshopper gets hurdles
  const st = E.create(), hurdles = t === E.T.G ? [0x53, 0x55, 0x31] : [];
  st.b.fill(0); st.castle = 0; st.b[0x33] = t; hurdles.forEach(s => { st.b[s] = -1; });
  const ts = new Set(E.gen(st, false, []).filter(m => (m & 127) === 0x33).map(m => m >> 7 & 127));
  let h = '';
  for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) {
    const s = r * 16 + f;
    h += `<i class="${(f + r) % 2 ? 'l' : ''}${ts.has(s) ? ' t' : ''}${hurdles.includes(s) ? ' h' : ''}">${s === 0x33 ? DATA.piece(t, 1) : ''}</i>`;
  }
  return `<div class="mini" role="img" aria-label="Move pattern">${h}</div>`;
}
function renderLocker() {
  const n = DATA.FAIRY.filter(f => save.unl.includes(f.l)).length;
  $('#lockSum').textContent = `${n} of 10 unlocked. Win games, clear story rooms and pull off stunts to earn the rest.`;
  $('#lockGrid').innerHTML = DATA.FAIRY.map(f => {
    const t = E.T[f.l], on = save.unl.includes(f.l);
    return `<article class="lc${on ? '' : ' locked'}">${DATA.piece(t, 1, on ? '' : 'z')}<div><h3>${on ? f.name : '???'}</h3>
      <span class="pts">${on ? `${E.PTS[t]} pts · letter ${f.l}` : 'Locked'}</span><p class="${on ? 'lore' : ''}">${on ? f.lore : 'How to unlock: ' + f.how}</p></div>
      ${on ? `<p class="mv">${f.move}</p>${mini(t)}` : ''}</article>`;
  }).join('');
}

// ---------- the fridge ----------
function openCheat() { $('#cBudget').checked = !!save.noBudget; $('#cBot').checked = !!save.botEdit; Snd.door(); openModal('cheat'); }
$('#fridge').onclick = () => { Snd.init(); openCheat(); };
$('#cUnlock').onclick = () => {
  const add = ALL_FAIRY.filter(l => !save.unl.includes(l));
  save.unl = ALL_FAIRY.slice(); save.cheat = true; persist(); show(screen);
  add.forEach((l, i) => setTimeout(() => unlockToast(l), i * 350));
  if (!add.length) toast('<div>ALREADY OPEN<small>every piece is yours. the landlord takes visitors now.</small></div>');
};
$('#cBudget').onchange = e => { save.noBudget = e.target.checked; save.cheat = true; persist(); };
$('#cBot').onchange = e => { save.botEdit = e.target.checked; save.cheat = true; persist(); };
$('#cLoad').onclick = () => { closeModal('cheat'); loadout(null); };
$('#cClose').onclick = () => closeModal('cheat');
$('#cReset').onclick = () => confirmBox('Wipe all progress and unlocks?', () => {
  save = Object.assign(defaults(), { vol: save.vol, mute: save.mute, rfx: save.rfx, warned: true }); persist(); show(screen);
  toast('<div>PROGRESS WIPED<small>new night, who dis</small></div>');
});

// ---------- keys: KEG, konami, secret bot codes, escape, cutscenes ----------
const KONAMI = 'ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a';
let keys = [];
addEventListener('keydown', e => {
  if (e.target.matches && e.target.matches('input')) return;
  keys = keys.concat(e.key.length === 1 ? e.key.toLowerCase() : e.key).slice(-12);
  const s = keys.join(' ');
  if (s.endsWith('k e g') || s.endsWith(KONAMI)) { keys = []; Snd.init(); if (!$('#door').classList.contains('on')) openCheat(); }
  if (screen === 'title') for (const b of DATA.BOTS) if (b.secret && b.secret.some(c => s.endsWith([...c].join(' ')))) {
    keys = []; save.found[b.id] = 1; persist(); Snd.init(); Snd.slam();
    toast(`<div class="ava" style="width:46px">${DATA.face(b.id, 'smirk')}</div><div>${b.reveal || b.short}<small>${b.name} joined the roster.</small></div>`);
  }
  if (e.key === 'Escape') for (const id of ['confirm', 'cheat', 'loadout']) if ($('#' + id).classList.contains('on')) { closeModal(id); break; }
  if ($('#cut').classList.contains('on') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); nextCut(); }
});

// ---------- the room itself ----------
function makeRoom() {
  const path = document.querySelector('#scene path[d^="M40 104"]'), L = path.getTotalLength();
  let h = '';
  for (let i = 1; i < 30; i++) {
    const p = path.getPointAtLength(L * i / 30), y = p.y + 6;
    h += `<circle class="tw" style="animation-delay:${(-(i * 0.37) % 3).toFixed(2)}s" cx="${p.x}" cy="${y}" r="${14 + (i * 7) % 12}" fill="url(#bok)" opacity=".55"/><circle cx="${p.x}" cy="${y}" r="3.2" fill="#fff"/>`;
  }
  $('#lights').innerHTML = h;
  const cup = (x, y) => `<path d="M${x - 9} ${y - 20}h18l-3 20h-12z"/><ellipse cx="${x}" cy="${y - 20}" rx="9" ry="2.5"/>`;
  const tri = [[0, 658], [0, 668], [0, 678], [1, 663], [1, 673], [2, 668]];
  $('#cups').innerHTML = tri.map(([c, y]) => cup(1035 + c * 23, y) + cup(1535 - c * 23, y)).join('') + '<circle cx="1285" cy="636" r="5" fill="#fff"/>';
  $('#disco').innerHTML = Array.from({ length: 26 }, (_, i) => `<i style="--r:${12 + (i * 37) % 70}vmax;--s:${3 + (i * 5) % 6}px;--d:${-i * 1.7}s;--t:${18 + (i % 5) * 4}s"></i>`).join('');
  const cv = document.createElement('canvas'); cv.width = cv.height = 160;
  const x = cv.getContext('2d'), im = x.createImageData(160, 160);
  for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.random() * 255 | 0; im.data[i + 3] = 255; }
  x.putImageData(im, 0, 0); $('#grain').style.backgroundImage = `url(${cv.toDataURL()})`;
}

// ---------- boot: the door ----------
function boot(data) {
  applyFx(); syncSnd(); Snd.setVol(save.vol); Snd.setMute(save.mute);
  save.load = fixRank(save.load); save.botLoad = fixRank(save.botLoad);
  makeRoom(); show('title');
  $('#warn').hidden = $('#enterRfx').hidden = !!save.warned;
  const enter = rfx => {
    Snd.init(); if (rfx) { save.rfx = true; applyFx(); }
    save.warned = true; persist(); Snd.door();
    $('#door').classList.add('open');
    setTimeout(() => { Snd.start(); Snd.level(0.12); }, 600);
    setTimeout(() => $('#door').classList.add('gone'), 1500);
    setTimeout(() => { $('#door').classList.remove('on', 'open', 'gone'); const b = data && data.g && DATA.bot(data.g.bot); if (b) startGame(Object.assign({}, data.g, { bot: b })); else $('.menu button').focus(); }, 2100);
  };
  $('#enter').onclick = () => enter(false);
  $('#enterRfx').onclick = () => enter(true);
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => G && !G.over ? { g: { bot: G.bot.id, me: G.me, mode: G.mode, story: G.story, setup: G.setupL, moves: G.moves.slice(), items: { 1: G.items[1].slice(), '-1': G.items[-1].slice() }, log: G.log.slice(), top: G.top, skip: { ...G.skip }, evs: G.evs.slice(), best: G.best.slice() } } : {});
if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
