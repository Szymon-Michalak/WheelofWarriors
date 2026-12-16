// The soundtrack. Everything is synthesized, so there are no audio files to license or load.
// It is made of notes, hits and their echo only: when the film waits, the room goes quiet.
// Works with a live AudioContext and with OfflineAudioContext (used for level checks).
import { BEAT } from "./script.js";
import { clamp, rng } from "./util.js";
import { wheelRotation, PLUCKS } from "./stage.js";

export const VOLUME = 0.6;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export function createScore(ctx, script, music = null) {
  const { open, lineup, lineupStart, lineupEnd, marks: M } = script;
  const rand = rng(23);

  const master = ctx.createGain();
  master.gain.value = VOLUME;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2;
  master.connect(limiter).connect(ctx.destination);

  // One bus per playthrough: seeking swaps it, which silences anything already scheduled.
  let dry, wet, soft;
  const hall = ctx.createConvolver();
  const ir = ctx.createBuffer(2, ctx.sampleRate * 3.2, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (rand() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
  }
  hall.buffer = ir;
  const hallGain = ctx.createGain();
  hallGain.gain.value = 0.5;
  hall.connect(hallGain).connect(master);
  function newBus() {
    if (dry) { dry.disconnect(); wet.disconnect(); }
    dry = ctx.createGain(); dry.connect(master);
    wet = ctx.createGain(); wet.connect(hall);
    newSoft();
  }
  // Held chords have a volume of their own, so they can bow out when the film stops to wait.
  function newSoft() {
    soft = { dry: ctx.createGain(), wet: ctx.createGain() };
    soft.dry.connect(dry); soft.wet.connect(wet);
  }
  function hush(on) {
    if (!on) return newSoft();
    for (const g of [soft.dry, soft.wet]) g.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
  }
  newBus();

  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1; }

  // ---- instruments ----
  function env(at, peak, attack, decay, send = 0.3) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(dry);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(wet); }
    return g;
  }
  function tone(type, f0, at, dur, out, f1 = f0, detune = 0) {
    const o = ctx.createOscillator();
    o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + dur * 0.5);
    o.connect(out); o.start(at); o.stop(at + dur + 0.05);
  }
  function hiss(at, dur, type, freq, q, out) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(out); s.start(at, rand() * 3); s.stop(at + dur + 0.05);
  }
  const kick = (at, v = 0.8) => { const g = env(at, v, 0.004, 0.42, 0.15); tone("sine", 130, at, 0.45, g, 42); hiss(at, 0.03, "lowpass", 1800, 0.5, env(at, v * 0.3, 0.001, 0.03, 0)); };
  const boom = (at, v = 1) => { const g = env(at, v, 0.006, 2.4, 0.5); tone("sine", 92, at, 2.4, g, 29); hiss(at, 0.7, "lowpass", 480, 0.4, env(at, v * 0.6, 0.003, 0.7, 0.6)); };
  const clap = (at, v = 0.3) => [0, 0.012, 0.027].forEach((d) => hiss(at + d, 0.16, "bandpass", 1500, 0.9, env(at + d, v, 0.002, 0.15, 0.6)));
  // A crowd made of single pairs of hands.
  const cheer = (at, dur, v = 0.2) => { for (let d = 0; d < dur; d += 0.045 + rand() * 0.05) clap(at + d, v * (1 - d / dur) * (0.5 + rand() * 0.5)); };
  const hat = (at, v = 0.05) => hiss(at, 0.05, "highpass", 8000, 0.5, env(at, v, 0.001, 0.045, 0.05));
  const tick = (at, v = 0.2, f = 2100) => { const g = env(at, v, 0.001, 0.045, 0.35); tone("square", f, at, 0.04, g); };
  const pluck = (at, n, v = 0.16) => { const g = env(at, v, 0.003, 1.9, 0.9); tone("triangle", midi(n), at, 1.9, g); tone("sine", midi(n + 12), at, 1.2, env(at, v * 0.35, 0.002, 0.8, 0.9)); };
  const piano = (at, n, v = 0.3) => { for (const [h, a] of [[1, 1], [2, 0.45], [3, 0.18], [4.02, 0.08]]) tone("sine", midi(n) * h, at, 3.6, env(at, v * a, 0.004, 3.4 / h, 0.9)); };
  const heart = (at, v = 0.6) => { for (const d of [0, 0.22]) tone("sine", 66, at + d, 0.2, env(at + d, v * (d ? 0.65 : 1), 0.008, 0.2, 0.1), 38); };
  function brass(at, notes, dur, v = 0.12) {
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 1.2;
    f.frequency.setValueAtTime(260, at);
    f.frequency.exponentialRampToValueAtTime(3000, at + 0.07);
    f.frequency.exponentialRampToValueAtTime(650, at + dur);
    const g = env(at, v, 0.025, dur, 0.7);
    f.connect(g);
    for (const n of notes) for (const d of [-9, 8]) tone("sawtooth", midi(n), at, dur, f, midi(n), d);
  }
  // Low and dark, and it arrives instead of hitting.
  const swell = (at, notes, dur, v = 0.1) => {
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(180, at); f.frequency.linearRampToValueAtTime(760, at + dur * 0.3); f.frequency.linearRampToValueAtTime(220, at + dur);
    f.connect(env(at, v, dur * 0.25, dur * 0.75, 0.7));
    for (const n of notes) for (const d of [-7, 7]) tone("sawtooth", midi(n), at, dur, f, midi(n), d);
  };
  // A string section: every note is four players, a touch out of tune with each other, with vibrato that arrives after the bow does.
  function strings(at, notes, dur, v = 0.05, bright = 1) {
    const rise = Math.min(0.22, dur * 0.35), end = at + dur + 0.4;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.3;
    f.frequency.setValueAtTime(500 * bright, at); f.frequency.linearRampToValueAtTime(1700 * bright, at + rise + dur * 0.3); f.frequency.linearRampToValueAtTime(900 * bright, end);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v * 0.85, at + rise); g.gain.linearRampToValueAtTime(v, at + dur * 0.6); g.gain.setValueAtTime(v, at + Math.max(rise, dur - 0.05)); g.gain.linearRampToValueAtTime(0, end);
    f.connect(g).connect(soft.dry);
    const s = ctx.createGain(); s.gain.value = 0.75; g.connect(s); s.connect(soft.wet);
    const bows = [5.1, 5.9].map((hz) => {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = hz; depth.gain.setValueAtTime(0, at); depth.gain.linearRampToValueAtTime(11, at + Math.min(0.9, dur * 0.7));
      lfo.connect(depth); lfo.start(at); lfo.stop(end);
      return depth;
    });
    for (const n of notes) [-11, -4, 5, 12].forEach((cents, i) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = midi(n); o.detune.value = cents;
      bows[i % 2].connect(o.detune); o.connect(f); o.start(at); o.stop(end);
    });
  }
  const pizz = (at, n, v = 0.25) => { tone("sine", midi(n), at, 0.6, env(at, v, 0.004, 0.55, 0.5)); tone("triangle", midi(n + 12), at, 0.2, env(at, v * 0.25, 0.002, 0.16, 0.4)); };
  const timpani = (at, n, v = 0.3) => { tone("sine", midi(n) * 1.06, at, 1.5, env(at, v, 0.006, 1.3, 0.6), midi(n)); tone("sine", midi(n) * 1.5, at, 0.7, env(at, v * 0.35, 0.004, 0.5, 0.6)); hiss(at, 0.05, "lowpass", 600, 0.5, env(at, v * 0.4, 0.002, 0.05, 0.3)); };
  const clunk = (at) => { hiss(at, 0.12, "bandpass", 900, 2, env(at, 0.9, 0.001, 0.1, 1)); tone("square", 88, at, 0.1, env(at, 0.35, 0.001, 0.12, 1), 60); };

  // ---- cue sheet ----
  const cues = [];
  const cue = (t, fn) => cues.push({ t, fn });

  const harp = [50, 53, 57, 60, 62, 65, 69, 72, 74, 77, 81, 84];
  [...PLUCKS].sort((a, b) => a - b).forEach((s, i) => cue(open.draw + s, (at) => pluck(at, harp[i % harp.length])));
  for (const [t] of script.captions.slice(0, 3)) cue(t, (at) => kick(at, 0.35));
  cue(open.ignite, (at) => { boom(at, 1); brass(at, [38, 50, 57, 62], 2.6, 0.11); });
  {
    const step = (Math.PI * 2) / script.wheel.length;
    let last = 0, lastT = 0;
    for (let t = open.ignite; t < open.title; t += 1 / 240) {
      const n = Math.floor(-wheelRotation(t, open) / step);
      if (n !== last && t - lastT > 0.045) { const tt = t; cue(tt, (at) => tick(at, 0.12, 1900 + (n % 3) * 160)); lastT = t; }
      last = n;
    }
  }
  cue(open.title, (at) => { boom(at, 1); brass(at, [38, 45, 50, 57, 62, 66, 69], 4.2, 0.1); clap(at, 0.4); cheer(at + 0.3, 3); });
  cue(open.title + 1.2, (at) => kick(at, 0.6));
  cue(open.title + 1.5, (at) => kick(at, 0.7));

  cue(lineupStart - 5.4, (at) => { piano(at, 50, 0.22); piano(at + 0.12, 57, 0.16); });
  cue(lineupStart - 3, (at) => { piano(at, 53, 0.2); piano(at + 0.12, 62, 0.15); });
  const CHORDS = [[38, 50, 57, 62, 65], [34, 46, 53, 58, 62], [41, 48, 53, 57, 65], [36, 48, 55, 60, 64]];
  lineup.forEach((p, i) => {
    cue(p.start, (at) => {
      kick(at, 0.95);
      brass(at, p.last ? [38, 50, 57, 62, 66, 69] : CHORDS[i % 4], p.last ? 3.6 : BEAT * 1.5, p.last ? 0.11 : 0.085);
      clap(at, 0.12);
    });
    if (p.last) { for (let b = 2; b < 7; b++) cue(p.start + b * BEAT, (at) => heart(at, 0.55)); return; }
    for (let b = 0; b < p.beats; b++) {
      const t = p.start + b * BEAT;
      if (b) cue(t, (at) => (b === p.beats - 1 ? clap(at, 0.34) : kick(at, 0.6)));
      if (b === p.beats - 2) cue(t + BEAT / 2, (at) => kick(at, 0.5));
      for (let s = 0; s < 4; s++) cue(t + (s * BEAT) / 4, (at) => hat(at, s === 2 ? 0.07 : 0.035));
    }
  });

  cue(M.card + 0.3, (at) => { boom(at, 0.7); piano(at, 38, 0.3); });
  // The run to 48:00, played as the last minutes of a great final: a lone cello, then the whole string section.
  // The bass climbs under a tune that never repeats, and everything lands on 48:00.
  {
    const from = M.arena + 0.6, beat = (M.regulation - from) / 32; // eight bars of four
    const tune = [ // [beat, note, beats]
      [0, 50, 3], [3, 52, 1], [4, 55, 2], [6, 52, 2], [8, 53, 3], [11, 55, 1], [12, 58, 2], [14, 57, 1], [15, 55, 1],
      [16, 69, 3], [19, 74, 1], [20, 77, 2], [22, 74, 2], [24, 76, 2], [26, 79, 2], [28, 81, 2], [30, 79, 2]
    ];
    const harmony = [[38], [40, 60], [41, 57, 60], [43, 58, 62], [45, 57, 62, 65], [46, 58, 62, 65], [48, 60, 64, 67], [45, 57, 61, 64, 67]];
    for (const [b, n, d] of tune) {
      const k = b / 32;
      cue(from + b * beat, (at) => strings(at, b < 16 ? [n] : [n, n - 12], d * beat, b < 16 ? 0.085 + k * 0.05 : 0.05 + k * 0.035, 0.8 + k * 0.9));
    }
    harmony.forEach((notes, i) => {
      const k = i / 8, at0 = from + i * 4 * beat;
      cue(at0, (at) => { strings(at, notes, 4 * beat - 0.12, 0.028 + k * 0.022, 0.55 + k * 0.6); if (i) pizz(at, notes[0], 0.2 + k * 0.12); });
      // Soft timpani join for the second half and walk into the last bar.
      if (i >= 4) for (const b of i === 7 ? [0, 1, 2, 3] : [0, 2]) cue(at0 + b * beat, (at) => timpani(at, notes[0], 0.16 + (i - 4) * 0.05 + (i === 7 ? b * 0.03 : 0)));
    });
  }
  cue(M.regulation, (at) => {
    const hold = M.oops - M.regulation;
    timpani(at, 38, 0.4);
    strings(at, [38, 50, 57, 62, 66, 69, 78], hold - 0.7, 0.04, 1.5);
    [50, 57, 62, 66, 74].forEach((n, i) => piano(at + i * 0.07, n, 0.15));
    cheer(at + 0.3, hold - 0.5, 0.13);
  });

  // 48:01. One dry tick in an otherwise silent arena, then one for every second that follows.
  let prev = 2880;
  for (let t = M.oops; t <= M.stop + 0.1; t += 1 / 60) {
    const s = script.clockAt(t);
    if (s !== prev) { const first = prev === 2880; cue(t, (at) => tick(at, first ? 0.4 : 0.2, first ? 900 : 1150)); prev = s; }
  }
  for (let i = 0; i < 4; i++) cue(M.lightsOut + i * 0.9, clunk);
  cue(M.stop + 0.5, (at) => piano(at, 45, 0.25));
  cue(M.verdict, (at) => { boom(at, 0.5); piano(at, 50, 0.4); piano(at, 57, 0.28); });
  cue(M.verdict + 2.6, (at) => { piano(at, 53, 0.28); piano(at, 62, 0.22); });
  cue(M.tomorrow, (at) => piano(at, 46, 0.35));
  cue(M.tomorrow + 1.6, (at) => piano(at, 57, 0.22));
  if (script.copy.next) cue(M.next + 1.3, (at) => { boom(at, 1); brass(at, [26, 38, 39, 45], 4, 0.14); });

  // ---- The acts ----
  function pad(at, notes, dur, v = 0.05, attack = 0.9) {
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; f.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + attack); g.gain.setValueAtTime(v, at + Math.max(attack, dur - 1.2)); g.gain.linearRampToValueAtTime(0, at + dur);
    f.connect(g).connect(soft.dry);
    const s = ctx.createGain(); s.gain.value = 0.8; g.connect(s); s.connect(soft.wet);
    for (const n of notes) for (const d of [-7, 6]) tone("triangle", midi(n), at, dur, f, midi(n), d);
  }
  const ping = (at, v = 0.2) => { for (const [f, a] of [[1318, 1], [1976, 0.25]]) tone("sine", f, at, 2.6, env(at, v * a, 0.004, 2.4, 1)); };
  const bass = (at, n, v = 0.34) => { tone("triangle", midi(n), at, 0.5, env(at, v, 0.005, 0.4, 0.15)); tone("sine", midi(n), at, 0.5, env(at, v * 0.6, 0.005, 0.45, 0.1)); };
  const stampHit = (at) => { hiss(at, 0.15, "lowpass", 700, 0.8, env(at, 1, 0.001, 0.14, 0.5)); kick(at, 1); };
  const act = (id, write) => { const a = script.act(id); if (a) write((u, fn) => cue(a.start + u, fn), a); };

  act("silence", (on) => {
    for (const u of [4.4, 7.6, 10.8, 14]) on(u, (at) => ping(at, u > 13 ? 0.1 : 0.2));
    on(0.4, (at) => piano(at, 38, 0.22));
  });
  act("wright", (on) => {
    [[0.5, 62], [0.9, 66], [1.3, 69], [1.7, 74], [2.5, 73], [2.9, 69], [3.3, 66], [4, 67], [4.4, 71], [4.8, 74], [5.2, 79], [6, 78], [6.4, 74], [6.8, 69]].forEach(([u, n]) => on(u, (at) => pluck(at, n, 0.15)));
    on(4, (at) => pad(at, [50, 57, 62, 66], 6.6, 0.035));
    for (let i = 0; i < 14; i++) on(2.7 + i * Math.max(0.06, 0.2 - i * 0.012), (at) => hiss(at, 0.05, "lowpass", 500, 1, env(at, 0.35, 0.002, 0.05, 0.1)));
    on(7.1, (at) => { kick(at, 0.5); brass(at, [50, 57, 62], 1.6, 0.06); });
    on(11.1, (at) => { boom(at, 0.8); brass(at, [38, 50, 57, 62, 66, 69], 3.2, 0.1); clap(at, 0.35); });
    on(15.3, (at) => { pluck(at, 74, 0.16); });
    on(15.8, (at) => { pluck(at, 78, 0.16); });
    on(16.3, (at) => { pluck(at, 81, 0.16); pad(at, [50, 57, 62, 66], 2.8, 0.03); });
  });
  act("rocket", (on, a) => {
    on(0.2, (at) => { boom(at, 0.6); brass(at, [38, 45, 50], 2, 0.08); });
    for (let i = 3; i > 0; i--) on(a.liftoff - i * 0.6, (at) => tick(at, 0.3, i === 1 ? 1400 : 1000));
    on(a.liftoff, (at) => { boom(at, 1); hiss(at, 5, "lowpass", 260, 0.5, env(at, 0.9, 0.02, 5, 0.5)); });
    [[38, 50, 57, 62], [41, 53, 57, 60], [43, 55, 59, 62], [45, 57, 61, 64]].forEach((c, i) => on(4.8 + i * 1.8, (at) => { brass(at, c, 1.9, 0.08); kick(at, 0.8); }));
    for (let u = 4.8; u < 12; u += 0.45) on(u, (at) => { hat(at, 0.05); });
    on(12, (at) => { boom(at, 1); brass(at, [38, 50, 57, 62, 66, 69, 74], 5, 0.1); clap(at, 0.4); });
    on(14, (at) => pad(at, [50, 57, 62, 66, 69], 6.6, 0.04));
    on(18.5, (at) => { pluck(at, 86, 0.12); });
  });
  act("voyage", (on) => {
    on(0.3, (at) => pad(at, [45, 52, 57, 60], 7, 0.045, 1.4));
    [[0.6, 69], [1.5, 72], [2.1, 71], [3, 64], [3.9, 69], [4.8, 74], [5.4, 72], [6.2, 71]].forEach(([u, n]) => on(u, (at) => pluck(at, n, 0.14)));
    on(7.8, (at) => piano(at, 45, 0.3));
    for (let i = 0; i < 22; i++) on(7.9 + i * 0.19, (at) => tick(at, 0.07, 1500));
    on(12.1, (at) => piano(at, 57, 0.25));
    on(14.5, (at) => { boom(at, 1); brass(at, [41, 53, 57, 60, 65, 69], 3.8, 0.1); clap(at, 0.45); cheer(at + 0.2, 2.6); });
  });
  act("gravity", (on, a) => {
    if (a.falls) { on(0.4, (at) => tone("triangle", 880, at, 5.6, env(at, 0.1, 1.4, 1.5, 0.6), 70)); on(a.impact, (at) => { boom(at, 1.2); hiss(at, 1.8, "lowpass", 260, 0.4, env(at, 1, 0.004, 1.7, 0.7)); }); on(a.impact + 0.35, (at) => swell(at, [26, 38, 44, 45], 4, 0.11)); }
    else on(a.impact, (at) => { boom(at, 0.8); brass(at, [38, 50, 57, 62, 66], 4, 0.1); });
  });
  act("gravity", (on) => on(5.6, (at) => { piano(at, 45, 0.26); piano(at + 0.12, 52, 0.16); }));
  act("case", (on, a) => {
    on(0.2, (at) => { boom(at, 0.7); brass(at, [38, 41, 44, 48], 2.6, 0.08); });
    const walk = [38, 41, 43, 44, 45, 44, 43, 41];
    for (let i = 0; i < 38; i++) { const u = 3.6 + i * 0.5; on(u, (at) => bass(at, walk[i % 8])); if (i % 2) on(u, (at) => hat(at, 0.05)); if (i % 2) on(u + 0.33, (at) => hat(at, 0.025)); }
    a.pairs.forEach((_, i) => on(3.65 + i * Math.min(0.2, 3.6 / a.pairs.length), (at) => hiss(at, 0.04, "bandpass", 1300, 2, env(at, 0.35, 0.001, 0.05, 0.3))));
    for (const u of [11.4, 15.9]) on(u, (at) => brass(at, [50, 53, 56, 60], 1.6, 0.07));
    on(17.25, (at) => { tick(at, 0.35, 420); pluck(at + 0.1, 45, 0.3); pluck(at + 0.1, 46, 0.2); });
    on(23.25, stampHit);
  });
  act("gala", (on, a) => {
    on(0.2, (at) => { brass(at, [50, 57, 62, 66], 0.35, 0.09); brass(at + 0.35, [50, 57, 62, 66], 0.35, 0.09); brass(at + 0.7, [55, 59, 62, 67, 71], 2.2, 0.1); });
    const keys = [[38, 50, 57, 62, 66], [43, 50, 55, 59, 67], [35, 47, 54, 59, 66], [45, 52, 57, 61, 69], [38, 50, 57, 62, 66, 74]]; // the last one is for the last trophy
    for (let i = 0; i < a.count; i++) {
      const u = a.first + i * a.every;
      for (let d = 6; d > 0; d--) on(u - d * 0.07, (at) => hiss(at, 0.05, "bandpass", 420, 1, env(at, 0.12 + (6 - d) * 0.05, 0.001, 0.07, 0.3)));
      on(u, (at) => { kick(at, 0.9); brass(at, keys[i === a.count - 1 ? 4 : i % 4], 2.4, 0.1); });
      for (let c = 0; c < 16; c++) on(u + 0.25 + c * 0.13 + rand() * 0.06, (at) => clap(at, 0.14 * (1 - c / 18)));
    }
  });
  act("table", (on, a) => {
    on(0.2, (at) => { boom(at, 0.7); brass(at, [38, 45, 50, 57], 2.4, 0.08); });
    a.pages.forEach((p, i) => {
      // A few hundred flaps, thinning out until the leader drops into place.
      for (let u = 0.1; u < 3.3; u += 0.028 + 0.05 * (u / 3.3) * rand()) on(p.start + u, (at) => hiss(at, 0.02, "bandpass", 1800 + rand() * 1600, 2.5, env(at, 0.2 * (1 - u / 4.2), 0.001, 0.022, 0.15)));
      on(p.start + 3.5, (at) => { kick(at, 0.8); brass(at, [[50, 57, 62, 66], [43, 50, 55, 58], [45, 52, 57, 61]][i], 2, 0.08); });
      on(p.start + 0.2, (at) => pad(at, [[50, 57, 62], [43, 50, 58], [45, 52, 61]][i], p.end - p.start - 0.6, 0.03));
    });
  });
  act("final", (on, a) => {
    on(0.2, (at) => { boom(at, 0.9); brass(at, [38, 45, 50, 57, 62], 2.6, 0.1); clap(at, 0.3); });
    // The two sides walk on: one player, then everybody else.
    const [one, rest] = a.versus.sides;
    on(one, (at) => { kick(at, 0.8); brass(at, [50, 57, 62], 0.6, 0.07); });
    on(rest, (at) => { kick(at, 1); boom(at, 0.5); brass(at, [38, 45, 50, 53, 57, 62], 2.4, 0.1); cheer(at + 0.1, 1.6, 0.14); });
    // Arena organ before the first point: a rising riff that never quite resolves.
    const b = a.beat; // the points, the drums and the held breath all keep to it
    for (let i = 0; i < 8; i++) on(a.at[0] - (8 - i) * b / 2, (at) => bass(at, [38, 38, 41, 38, 43, 41, 45, 45][i], 0.3));
    a.at.slice(0, 6).forEach((u, i) => {
      const hero = i % 2 === 0;
      on(u, (at) => { kick(at, 0.95); brass(at, hero ? [50, 57, 62, 66].map((n) => n + (i >> 1)) : [43, 50, 55, 58].map((n) => n + (i >> 1)), 1.1, 0.09); clap(at, 0.3); cheer(at + 0.12, 0.9, 0.16); });
      // The bar up to the next point: bass on every beat, hats in between, and two quick claps that lead into what comes next.
      const root = hero ? 38 : 43;
      for (let k = 1; k < 8; k++) on(u + (k * b) / 2, (at) => (k % 2 ? hat(at, 0.07) : bass(at, k === 6 ? root + 7 : root, 0.3)));
      on(u + 2 * b, (at) => clap(at, 0.16));
      for (const k of [3, 3.5]) on(u + k * b, (at) => clap(at, k === 3 ? 0.14 : 0.22));
    });
    for (const k of [0, 2]) on(a.decider + k * b, (at) => heart(at, 0.8));
    for (let k = 1; k < 4; k++) on(a.decider + k * b, (at) => tick(at, 0.28, k === 3 ? 1400 : 1000));
    on(a.won, (at) => { boom(at, 0.8); brass(at + 0.05, [38, 50, 57, 62, 66, 69, 74], 3.6, 0.1); clap(at, 0.5); cheer(at + 0.3, 3, 0.24); });
    for (let i = 1; i < 6; i++) on(a.won + i * 0.5, (at) => (i % 2 ? clap(at, 0.3) : kick(at, 0.7)));
    on(a.won + 3.1, (at) => { piano(at, 50, 0.3); piano(at, 57, 0.2); });
    on(a.won + 4.5, (at) => piano(at, 62, 0.2));
    on(a.won + 6.3, (at) => { piano(at, 45, 0.32); piano(at, 49, 0.2); });
  });
  act("omen", (on, a) => {
    on(0.2, (at) => { boom(at, 0.9); piano(at, 33, 0.4); piano(at, 39, 0.28); });
    a.panels.forEach((p, i) => {
      if (p.hot) { on(p.at, (at) => { boom(at, 1.2); swell(at, [26, 38, 39, 44, 45], 3, 0.12); hiss(at, 0.5, "lowpass", 600, 0.5, env(at, 0.7, 0.002, 0.5, 0.7)); }); return; }
      for (let k = 0; k <= 7; k++) on(p.at + (k * (p.stop - p.at)) / 7, (at) => tick(at, k === 7 ? 0.36 : 0.16, k === 7 ? 700 : 1500));
      on(p.stop, (at) => { piano(at, 62, 0.22); piano(at, i ? 68 : 63, 0.16); });
      // Three heartbeats, and the lights go.
      const next = a.panels[i + 1].at;
      for (const d of [1.3, 0.75, 0.3]) on(next - d, (at) => heart(at, i ? 0.8 : 0.55));
    });
    on(13.4, (at) => { piano(at, 38, 0.36); piano(at, 44, 0.24); });
    on(14.7, (at) => piano(at, 45, 0.2));
    on(a.black + 0.3, (at) => { piano(at, 50, 0.3); piano(at, 53, 0.2); });
    on(a.black + 2, (at) => piano(at, 49, 0.2));
  });
  act("cinema", (on, a) => {
    // Space-opera fanfare. The notes come from music.txt. The first one sounds on the very frame the first line appears:
    // silence at the beginning of the file is skipped. Until the yellow text arrives the tune is alone; then chords and drum join.
    if (music?.total) {
      const { melody, chords, total, tempo } = music;
      const room = a.crawlEnd - 0.6 - a.musicAt, lead = melody[0]?.[0] ?? 0;
      const Q = tempo ? 60 / tempo : room / (total * Math.max(1, Math.round(room / (total * 0.45))) - lead); // seconds per beat
      const play = (beat, fn, after = a.musicAt) => { const u = a.musicAt + (beat - lead) * Q; if (u >= after && u < a.musicAt + room) on(u, fn); };
      for (let from = 0; (from - lead) * Q < room; from += total) {
        for (const [b, n, d] of melody) play(from + b, (at) => brass(at, [n, n + 12], d * Q + 0.35, 0.1));
        for (const [b, c, d] of chords) play(from + b, (at) => { brass(at, c, Math.max(1.7, d * Q), 0.07); kick(at, 0.7); }, a.far);
      }
    } else {
      on(a.musicAt, (at) => piano(at, 62, 0.14));
      on(a.far, (at) => { boom(at, 1); clap(at, 0.4); });
    }
    a.segments.forEach((_, i) => { on(a.barsAt + 0.5 + i * 2.2, (at) => pad(at, [[50, 57, 62], [52, 57, 64], [54, 62, 69]][i % 3], 2.3, 0.05, 0.3)); on(a.barsAt + 2.5 + i * 2.2, (at) => { kick(at, 0.8); pluck(at, 74 + i * 3, 0.14); }); });
    on(a.barsAt + a.restAt + 0.2, (at) => { tick(at, 0.35, 900); });
    on(a.barsAt + a.restAt + 1, (at) => piano(at, 50, 0.25));
  });
  act("rafters", (on) => {
    const chords = [[38, 50, 57, 62, 66], [34, 46, 53, 58, 62], [41, 48, 53, 57, 65], [36, 48, 55, 60, 64], [38, 50, 57, 62, 66, 69]];
    on(0.1, (at) => pad(at, [50, 57, 62, 66], 5, 0.05, 1.6));
    chords.forEach((c, i) => on(4.2 + i * 2.4, (at) => { brass(at, c, 2.6, 0.1); boom(at, 0.6); }));
    for (let u = 4.2; u < 16.4; u += 0.6) { const b = Math.round((u - 4.2) / 0.6); on(u, (at) => (b % 2 ? clap(at, 0.28) : kick(at, 0.75))); }
  });
  act("goal", (on, a) => {
    on(0.4, (at) => piano(at, 50, 0.3));
    a.reveal.forEach((u, i) => on(u, (at) => { clunk(at); piano(at, [53, 57, 62][Math.min(i, 2)], 0.4); }));
    on((a.reveal[a.reveal.length - 1] ?? 3.2) + 0.1, (at) => { boom(at, 0.6); piano(at, 38, 0.45); piano(at, 66, 0.3); });
    on(9, (at) => piano(at, 69, 0.2));
  });

  act("end", (on) => {
    on(0.4, (at) => { piano(at, 38, 0.35); piano(at, 57, 0.25); piano(at + 0.12, 62, 0.22); piano(at + 0.24, 66, 0.2); });
  });

  cues.sort((a, b) => a.t - b.t);
  return { cues, hush, reset: newBus, master };
}
