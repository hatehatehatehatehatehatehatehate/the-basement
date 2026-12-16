/* THE BASEMENT: every sound is synthesized with Web Audio. Nothing plays before the first click. */
const Snd = (() => {
let ac, master, music, wall, nb, timer, nextT = 0, step = 0, inten = 0, vol = 0.7, muted = false, playing = false;
const BASS = [55, 55, 43.65, 49]; // A F G-ish loop, one root per bar

function init() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC();
  const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
  master = ac.createGain(); master.gain.value = muted ? 0 : vol; master.connect(comp);
  wall = ac.createBiquadFilter(); wall.type = 'lowpass'; wall.frequency.value = 300; wall.Q.value = 0.8; wall.connect(master);
  music = ac.createGain(); music.gain.value = 0; music.connect(wall);
  nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
const now = () => ac.currentTime;
function env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(f, d, type = 'sine', v = 0.3, f2, t = now(), dest = master) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  env(g, t, 0.004, d, v); o.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.05);
}
function noise(d, fq, q = 1, v = 0.3, type = 'bandpass', t = now(), f2, dest = master, a = 0.004) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = nb; f.type = type; f.frequency.setValueAtTime(fq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + d); f.Q.value = q;
  env(g, t, a, d, v); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + a + d + 0.05);
}
const ok = () => ac && !muted;
const fx = fn => (...a) => { if (ok()) fn(...a); };

// muffled party next door: kick, offbeat bass, clap, hats, all through a lowpass "wall"
function sched() {
  while (nextT < now() + 0.15) {
    const t = nextT, s = step % 16, root = BASS[(step >> 4) % 4];
    if (s % 4 === 0) tone(150, 0.28, 'sine', 0.9, 42, t, music);
    if (s % 4 === 2) { tone(root * 2, 0.18, 'sawtooth', 0.35, 0, t, music); tone(root, 0.2, 'sine', 0.5, 0, t, music); }
    if (s === 4 || s === 12) noise(0.12, 1400, 0.7, 0.35, 'bandpass', t, 0, music);
    if (s % 2 === 1 && inten > 0.4) noise(0.03, 8000, 1, 0.12, 'highpass', t, 0, music);
    if (s === 14 && inten > 0.6) tone(root * 3, 0.1, 'square', 0.12, 0, t, music);
    nextT += 60 / 124 / 4; step++;
  }
}
function start() {
  if (!ac || playing) return; playing = true; nextT = now() + 0.05;
  timer = setInterval(sched, 25); level(inten, 1.5);
}
function stop(fade = 0.05) { if (!ac) return; music.gain.cancelScheduledValues(now()); music.gain.setTargetAtTime(0, now(), fade); playing = false; clearInterval(timer); }
// 0 = through two walls, 1 = you're at the speaker
function level(x, ramp = 0.8) {
  inten = Math.max(0, Math.min(1, x)); if (!ac || !playing) return;
  music.gain.setTargetAtTime(0.32 + inten * 0.38, now(), ramp / 3);
  wall.frequency.setTargetAtTime(280 + inten * inten * 1500, now(), ramp / 3);
}
function stutter() {
  if (!ac) return; const g = music.gain, t = now();
  g.cancelScheduledValues(t);
  for (let i = 0; i < 10; i++) { g.setValueAtTime(i % 2 ? 0 : 0.5, t + i * 0.09); }
  g.setValueAtTime(0, t + 0.9);
  setTimeout(() => stop(), 950);
}

const S = {
  clack: () => { noise(0.04, 2600, 3, 0.35); tone(900, 0.03, 'triangle', 0.12, 600); },
  thud: () => { tone(120, 0.14, 'sine', 0.55, 50); noise(0.07, 400, 1, 0.25, 'lowpass'); },
  castle: () => { S.clack(); setTimeout(() => ok() && S.clack(), 110); },
  check: () => { tone(1320, 0.12, 'square', 0.08); tone(990, 0.18, 'square', 0.08, 0, now() + 0.12); },
  blip: () => tone(1500 + Math.random() * 300, 0.012, 'square', 0.025),
  ui: () => { tone(660, 0.05, 'triangle', 0.12, 990); },
  scratch: () => { noise(0.42, 3000, 6, 0.55, 'bandpass', now(), 400); noise(0.25, 500, 6, 0.45, 'bandpass', now() + 0.2, 2600); },
  promote: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.16, 'triangle', 0.16, 0, now() + i * 0.06)),
  brilliant: () => [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, 0.3, 'sine', 0.12, 0, now() + i * 0.05)),
  unlock: () => [392, 523, 659, 784, 1047].forEach((f, i) => { tone(f, 0.22, 'sawtooth', 0.08, 0, now() + i * 0.08); tone(f / 2, 0.3, 'sine', 0.2, 0, now() + i * 0.08); }),
  slam: () => { tone(90, 0.7, 'sine', 0.9, 28); noise(0.6, 700, 0.6, 0.6, 'lowpass', now(), 80); },
  lightsOut: () => { tone(70, 0.5, 'square', 0.25, 30); noise(0.08, 3000, 2, 0.4); },
  door: () => { tone(70, 1.2, 'sawtooth', 0.12, 110); noise(1.2, 900, 9, 0.18, 'bandpass', now(), 1500); },
  // crowd: layered filtered noise swells
  crowd: (kind = 'cheer') => {
    const t = now(), big = kind === 'roar';
    if (kind === 'ooh') { noise(1.1, 420, 5, 0.35, 'bandpass', t, 700, master, 0.25); noise(1.1, 900, 5, 0.18, 'bandpass', t, 1300, master, 0.25); return; }
    if (kind === 'murmur') { noise(2.4, 600, 1.2, 0.12, 'bandpass', t, 500, master, 0.6); return; }
    noise(big ? 3.2 : 1.8, 1200, 0.8, big ? 0.7 : 0.4, 'bandpass', t, 900, master, 0.12);
    noise(big ? 3 : 1.6, 2600, 1.5, big ? 0.35 : 0.2, 'bandpass', t + 0.05, 1800, master, 0.15);
    for (let i = 0; i < (big ? 9 : 4); i++) tone(500 + Math.random() * 500, 0.35, 'triangle', 0.05, 900 + Math.random() * 600, t + Math.random() * 1.4);
  },
  // every piece dies differently
  cap: ty => {
    const t = now();
    noise(0.09, 1800, 1.4, 0.35);
    ({
      1: () => tone(420, 0.08, 'triangle', 0.15, 260),
      2: () => { tone(300, 0.12, 'square', 0.1, 150); },
      3: () => { tone(740, 0.25, 'sine', 0.14, 520); },
      4: () => { tone(160, 0.25, 'sawtooth', 0.14, 90); noise(0.2, 300, 1, 0.3, 'lowpass'); },
      5: () => { tone(880, 0.4, 'sawtooth', 0.12, 220); tone(660, 0.4, 'sawtooth', 0.1, 165); },
      7: () => [220, 277, 330, 440].forEach(f => tone(f, 0.55, 'sawtooth', 0.09, f / 2)), // amazon: power chord collapse
      8: () => [880, 1320, 1760].forEach((f, i) => tone(f, 0.8 - i * 0.2, 'sine', 0.12 / (i + 1))), // archbishop: bell
      9: () => { S.thud(); setTimeout(() => ok() && S.thud(), 120); }, // chancellor: gavel x2
      10: () => [0, 0.07, 0.14].forEach(d => noise(0.04, 1100, 4, 0.4, 'bandpass', t + d)), // centaur: gallop
      11: () => noise(0.7, 200, 2, 0.45, 'bandpass', t, 2400), // nightrider: whoosh
      12: () => [0, 0.06, 0.12].forEach(d => tone(4200, 0.035, 'square', 0.06, 5200, t + d)), // grasshopper: chirp
      13: () => { tone(95, 0.5, 'sawtooth', 0.18, 70); tone(101, 0.5, 'sawtooth', 0.12, 74); }, // camel: grunt
      14: () => { tone(700, 0.18, 'sawtooth', 0.08, 1250); tone(1250, 0.35, 'sawtooth', 0.07, 500, t + 0.18); }, // zebra: whinny
      15: () => { tone(65, 0.35, 'sine', 0.8, 35); noise(0.15, 250, 1, 0.5, 'lowpass'); }, // bouncer: body slam
      16: () => tone(2400, 0.28, 'square', 0.09, 90), // plug: zap
    }[ty] || (() => {}))();
  },
};
const out = { init, start, stop, level, stutter, get on() { return playing; } };
for (const k in S) out[k] = fx(S[k]);
out.setVol = v => { vol = v; if (master) master.gain.setTargetAtTime(muted ? 0 : vol, now(), 0.05); };
out.setMute = m => { muted = m; if (master) master.gain.setTargetAtTime(muted ? 0 : vol, now(), 0.05); };
return out;
})();
