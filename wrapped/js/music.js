// Reads music.txt: the tune under the yellow crawl. The instruments that play it are in score.js.
const STEP = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11, h: 11 };
const bend = (sign) => (sign === "#" ? 1 : sign === "b" ? -1 : 0);
const mod = (n) => ((n % 12) + 12) % 12;

// "1.5", "0,5" or "1/3"
function lengthOf(word) {
  const m = /^(\d+(?:[.,]\d+)?)(?:\/(\d+))?$/.exec(word);
  const beats = m ? Number(m[1].replace(",", ".")) / Number(m[2] ?? 1) : 0;
  return beats > 0 && Number.isFinite(beats) ? beats : null;
}

/** A chord spread wide over the low register: the root, then the third, the fifth and any seventh an octave up. */
function voicing(root, steps) {
  const low = 31 + mod(root - 31);
  return [low, ...steps.slice(1).map((s) => low + 12 + s)];
}

// For every bar, the plain major or minor chord that shares the most with the tune.
function harmonize(melody, beats, total) {
  const weight = (from, to) => {
    const w = Array(12).fill(0);
    for (const [at, n, d] of melody) w[mod(n)] += Math.max(0, Math.min(to, at + d) - Math.max(from, at)) * (at === from ? 1.4 : 1);
    return w;
  };
  const whole = weight(0, total);
  const chords = [];
  for (let at = 0; at < total - 1e-6; at += beats) {
    const bar = weight(at, at + beats);
    let best = null;
    for (let root = 0; root < 12; root++) for (const steps of [[0, 4, 7], [0, 3, 7]]) {
      const tones = steps.map((s) => mod(root + s));
      // Notes heard in this bar count most; then the root; then whether the chord belongs to the rest of the tune.
      const score = tones.reduce((a, t) => a + bar[t] + 0.12 * Math.min(whole[t], beats), 0) + 0.3 * bar[root] - tones.filter((t) => !whole[t]).length * 0.8;
      if (!best || score > best.score) best = { score, notes: voicing(root, steps) };
    }
    chords.push([at, best.notes, Math.min(beats, total - at)]);
  }
  return chords;
}

export function parseMusic(source) {
  const problems = [], melody = [], chords = [];
  let tempo = null, beats = 4, at = 0, chordAt = 0;
  source.replace(/^﻿/, "").split(/\r?\n/).forEach((raw, i) => {
    const row = raw.trim();
    if (!row || row.startsWith("#")) return;
    const wrong = (word) => problems.push({ line: i + 1, word });
    const m = /^(\w+)\s*[=:]\s*(.*)$/.exec(row);
    const key = m?.[1].toLowerCase(), value = m?.[2].trim() ?? "";
    if (key === "tempo" || key === "beats") {
      if (key === "tempo" && /^(auto)?$/i.test(value)) return;
      const n = Number(value);
      if (!(key === "tempo" ? n >= 20 && n <= 400 : Number.isInteger(n) && n >= 2 && n <= 12)) return wrong(value);
      if (key === "tempo") tempo = n; else beats = n;
      return;
    }
    if (key !== "melody" && key !== "chords") return wrong(row.slice(0, 24));
    if (key === "chords" && /^(auto)?$/i.test(value)) return;

    // A name, then its length. A name without one lasts a beat (a chord: a bar).
    const words = value.replace(/\|/g, " ").split(/\s+/).map((w) => w.replace(/[,;]$/, "")).filter(Boolean);
    for (let w = 0; w < words.length; w++) {
      const word = words[w], given = words[w + 1] === undefined ? null : lengthOf(words[w + 1]);
      const length = given ?? (key === "melody" ? 1 : beats);
      const rest = /^(-|r)$/i.test(word);
      const note = key === "melody" ? /^([a-h])([#b]?)([1-7])$/i.exec(word) : /^([a-h])([#b]?)(m|5)?(7?)$/i.exec(word);
      if (!note && !rest) { wrong(word); if (given !== null) w++; continue; }
      if (given !== null) w++;
      const root = note && STEP[note[1].toLowerCase()] + bend(note[2].toLowerCase());
      if (key === "melody") {
        if (note) melody.push([at, 12 * (Number(note[3]) + 1) + root, length]);
        at += length;
      } else {
        if (note) chords.push([chordAt, voicing(root, [0, note[3] === "5" ? 0 : note[3] ? 3 : 4, 7, ...(note[4] ? [10] : [])]), length]);
        chordAt += length;
      }
    }
  });
  const end = Math.max(at, chordAt), total = chords.length ? end : Math.ceil(end / beats - 1e-6) * beats;
  return { tempo, total, melody, chords: chords.length ? chords : harmonize(melody, beats, total), problems };
}

export async function loadMusic() {
  const response = await fetch("music.txt", { cache: "no-store" });
  if (!response.ok) throw new Error(`Cannot load music (${response.status})`);
  return parseMusic(await response.text());
}
