// The share cards: posters of the players, the trophies, the leaderboards and the stories, drawn from scratch rather than photographed.
const W = 1080, H = 1350, EDGE = 60, WIDE = W - 2 * EDGE;
const FONT = '"Sofia Sans Extra Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const NAVY = "#0a1a44", ROYAL = "#1d428a", GOLD = "#fbbb24", PAPER = "#f6f1e4", NIGHT = "#050a1c", RED = "#d3261a";

// bg and alt: the two background tones. ink: the text. hot: whatever belongs to this card. on: text on top of hot.
const THEMES = {
  royal: { bg: ROYAL, alt: "#3a62b4", ink: PAPER, hot: GOLD, on: NAVY },
  gold: { bg: GOLD, alt: "#d99a0b", ink: NAVY, hot: NAVY, on: GOLD },
  paper: { bg: PAPER, alt: "#d3cab2", ink: NAVY, hot: ROYAL, on: PAPER },
  night: { bg: NIGHT, alt: "#22376f", ink: PAPER, hot: GOLD, on: NAVY },
  red: { bg: RED, alt: "#a5160c", ink: PAPER, hot: PAPER, on: RED }
};
const PLAYERS = ["royal", "gold", "night", "paper"], PRIZES = ["red", "royal", "night", "paper", "gold"], BOARDS = ["royal", "red", "gold"];

const seconds = (time) => time.split(":").reduce((a, b) => a * 60 + Number(b), 0);
const font = (g, size, weight = 900, style = "") => (g.font = `${style} ${weight} ${size}px ${FONT}`);

// Sets the largest size up to `max` at which the text still fits the width.
function fitFont(g, text, max, width, weight, style) {
  font(g, max, weight, style);
  const k = width / g.measureText(text).width;
  const size = k < 1 ? max * k : max;
  font(g, size, weight, style);
  return size;
}
// Text with a rim in the background colour, so it stays clear of whatever lies beneath.
function write(g, text, x, y, color, rim, width = 0) {
  if (rim) { g.strokeStyle = rim; g.lineWidth = width; g.lineJoin = "round"; g.strokeText(text, x, y); }
  g.fillStyle = color;
  g.fillText(text, x, y);
}
// How far a text hangs below its line: a J or an Ę does, most names do not.
const tail = (g, text) => g.measureText(text).actualBoundingBoxDescent;
// One or two lines of about the same length.
function wrap(g, text, width) {
  if (g.measureText(text).width <= width) return [text];
  const words = text.split(" ");
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const longest = Math.max(...pair.map((s) => g.measureText(s).width));
    if (!best || longest < best.longest) best = { pair, longest };
  }
  return best?.pair ?? [text];
}
// The italic line under a name. Returns where it ends.
function sentence(g, text, y, c) {
  g.textAlign = "left";
  let size = 66;
  font(g, size, 600, "italic");
  let lines = wrap(g, text, WIDE);
  const longest = Math.max(...lines.map((s) => g.measureText(s).width));
  if (longest > WIDE) { size *= WIDE / longest; font(g, size, 600, "italic"); }
  lines.forEach((s, i) => write(g, s, EDGE, y + i * size * 1.04, c.ink, c.bg, 14));
  return y + (lines.length - 1) * size * 1.04;
}
function brand(g, c, { name, year }) {
  const r = 25, x = EDGE + r, y = 72;
  g.save();
  g.translate(x, y);
  for (let i = 0; i < 8; i++) {
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, (i * Math.PI) / 4, ((i + 1) * Math.PI) / 4); g.closePath();
    g.fillStyle = i % 2 ? c.hot : c.ink; g.globalAlpha = i % 2 || c.hot !== c.ink ? 1 : 0.45; g.fill();
  }
  g.restore();
  g.textAlign = "left"; font(g, 44, 900);
  write(g, name.toUpperCase(), x + r + 16, y + 15, c.ink, c.bg, 12);
  g.textAlign = "right";
  write(g, String(year), W - EDGE, y + 15, c.ink, c.bg, 12);
}

// The season as a wheel: a ray for every daily, January at the top, as long as the daily was. This player's rays are lit.
function season(g, c, rows, name, x, y) {
  const inner = 196, most = Math.max(...rows.map((r) => r.sec));
  const ray = (r, i, width, color) => {
    const a = (i / rows.length) * Math.PI * 2 - Math.PI / 2, to = inner + 36 + 280 * Math.pow(r.sec / most, 0.8);
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = "round";
    g.beginPath(); g.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner); g.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to); g.stroke();
  };
  if (!name) return rows.forEach((r, i) => ray(r, i, 4, c.hot)); // the whole season
  rows.forEach((r, i) => r.name !== name && ray(r, i, 3.4, c.alt));
  rows.forEach((r, i) => r.name === name && ray(r, i, 9, c.hot));
}

function player(g, p, ctx) {
  const c = THEMES[p.theme ?? (p.last ? "red" : PLAYERS[p.index % PLAYERS.length])];
  g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
  const x = W / 2, y = 452;
  season(g, c, ctx.rows, p.all ? null : p.name, x, y);
  g.fillStyle = c.hot; g.beginPath(); g.arc(x, y, 172, 0, Math.PI * 2); g.fill();
  g.textAlign = "center";
  fitFont(g, String(p.count), 264, 290, 900);
  write(g, String(p.count), x, y + 64, c.on);
  fitFont(g, p.unit, 54, 230, 800);
  write(g, p.unit, x, y + 116, c.on);
  brand(g, c, ctx);
  g.textAlign = "left"; font(g, 36, 600, "italic");
  write(g, ctx.T("share.rays"), EDGE + 66, 130, c.ink, c.bg, 12);

  const times = p.count ? [p.avg, p.best, p.worst].map(ctx.formatTime) : (p.could ?? []);
  const stats = times.every(Boolean) ? times.map((time, i) => [ctx.T(["share.average", "share.best", "share.worst"][i]), time]) : [];
  const name = p.name.toUpperCase(), base = stats.length ? 1000 : 1110;
  g.textAlign = "left";
  fitFont(g, name, 330, WIDE + 8, 900);
  const below = base + Math.max(22, tail(g, name)) + 58;
  write(g, name, EDGE - 8, base, c.ink, c.bg, 26);
  sentence(g, p.line, below, c);
  stats.forEach(([label, time], i) => {
    const wide = (WIDE - 60) / 3, left = EDGE + i * (wide + 30);
    g.fillStyle = c.hot;
    if (p.count) g.fillRect(left, 1196, wide, 6);
    else for (let d = 0; d < 10; d++) g.fillRect(left + (d * wide) / 10, 1196, wide / 10 - 12, 6); // a dotted line: these times are imagined
    font(g, 40, 800); write(g, label, left, 1242, c.ink);
    font(g, 92); write(g, time, left, 1318, c.hot);
  });
}

function trophy(g, x, y, s, fill, dark) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.strokeStyle = g.fillStyle = fill; g.lineCap = "butt";
  // Pointer, rim and pegs, spokes, hub
  g.beginPath(); g.moveTo(-26, -232); g.lineTo(26, -232); g.lineTo(0, -176); g.closePath(); g.fill();
  g.lineWidth = 30; g.beginPath(); g.arc(0, 0, 150, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 13;
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2 - Math.PI / 2, cx = Math.cos(a), sy = Math.sin(a);
    g.beginPath(); g.moveTo(cx * 30, sy * 30); g.lineTo(cx * 140, sy * 140); g.stroke();
    g.beginPath(); g.arc(cx * 173, sy * 173, 11, 0, Math.PI * 2); g.fill();
  }
  g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.fill();
  g.fillStyle = dark; g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.fill();
  // Stem and foot
  g.fillStyle = fill;
  g.beginPath(); g.moveTo(-34, 158); g.bezierCurveTo(-14, 210, -22, 250, -86, 300); g.lineTo(86, 300); g.bezierCurveTo(22, 250, 14, 210, 34, 158); g.closePath(); g.fill();
  g.fillStyle = dark; g.fillRect(-112, 300, 224, 62);
  g.restore();
}

function prize(g, p, ctx) {
  const c = THEMES[PRIZES[p.index % PRIZES.length]];
  g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
  const x = W / 2, y = 400, n = 20;
  g.save(); g.beginPath(); g.rect(0, 0, W, 820); g.clip();
  g.fillStyle = c.alt;
  for (let i = 0; i < n; i++) {
    const a = ((i * 2 + 0.5) / (n * 2)) * Math.PI * 2 + p.index * 0.1;
    g.beginPath(); g.moveTo(x, y); g.arc(x, y, 1200, a, a + Math.PI / n); g.closePath(); g.fill();
  }
  g.restore();
  const gold = c.bg === GOLD ? NAVY : GOLD;
  trophy(g, x, y, 1.1, gold, c.bg === NIGHT ? PAPER : c.bg === GOLD ? PAPER : NAVY);
  g.fillStyle = c.bg; g.fillRect(0, 798, W, H - 798);
  brand(g, c, ctx);
  g.textAlign = "left";
  const over = p.over.toUpperCase(), tone = c.bg === PAPER ? ROYAL : c.bg === GOLD ? NAVY : GOLD;
  fitFont(g, over, 92, WIDE, 900); write(g, over, EDGE, 900, tone);
  const name = p.main.toUpperCase(), size = fitFont(g, name, 330, WIDE + 8, 900);
  const base = 934 + size * 0.72;
  const below = base + Math.max(22, tail(g, name)) + 62;
  write(g, name, EDGE - 8, base, c.ink);
  sentence(g, p.sub, below, c);
}

function board(g, p, ctx) {
  const c = THEMES[BOARDS[p.index % BOARDS.length]];
  g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
  brand(g, c, ctx);
  g.textAlign = "left";
  const title = p.title.toUpperCase(), size = fitFont(g, title, 260, WIDE + 6, 900);
  const base = 126 + size * 0.76;
  write(g, title, EDGE - 6, base, c.ink);
  const rows = p.rows.map((row) => Object.fromEntries(row.map(([text, kind]) => [kind, text.trim()])));
  const top = base + 44, bottom = p.note ? 1262 : 1296, step = (bottom - top) / rows.length, h = step - Math.min(12, step * 0.14);
  const most = Math.max(...rows.map((r) => seconds(r.time)));
  rows.forEach((r, i) => {
    const y = top + i * step, text = h * 0.82, line = y + h / 2 + text * 0.36;
    const words = (ink) => {
      g.textAlign = "right"; font(g, text * 0.8, 800); write(g, r.rank, EDGE + 46, line, ink);
      g.textAlign = "left"; font(g, text); write(g, r.name, EDGE + 76, line, ink);
      g.textAlign = "right"; write(g, r.time, W - EDGE, line, ink);
      const room = g.measureText(r.time).width + text * 0.3;
      if (r.date) { font(g, text * 0.5, 700); g.globalAlpha = 0.8; write(g, r.date, W - EDGE - room, line, ink); g.globalAlpha = 1; }
    };
    words(c.ink);
    // The bar is as long as the time, and the words change colour where it covers them.
    g.save();
    g.beginPath(); g.rect(0, y, (W * seconds(r.time)) / most, h); g.clip();
    g.fillStyle = i ? c.alt : c.hot; g.fillRect(0, y, W, h);
    words(i ? c.ink : c.on);
    g.restore();
  });
  if (p.note) { g.textAlign = "left"; font(g, 42, 600, "italic"); write(g, p.note, EDGE, 1316, c.ink); }
}

// ---- The stories ----

// The largest size at which the text, broken into lines, fits a box. Returns the y below the last line.
function block(g, text, x, y, width, height, { max = 200, weight = 900, style = "", lead = 0.94, color } = {}) {
  let size = max, lines = [];
  for (; size > 20; size -= 4) {
    font(g, size, weight, style);
    lines = [];
    for (const word of text.split(" ")) {
      const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && g.measureText(longer).width <= width) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    if (lines.length === 2) lines = wrap(g, text, width); // no single word left over
    if (lines.length * size * lead <= height && lines.every((s) => g.measureText(s).width <= width)) break;
  }
  lines.forEach((s, i) => write(g, s, x, y + size * 0.76 + i * size * lead, color));
  return y + lines.length * size * lead;
}
const fill = (g, color) => { g.fillStyle = color; g.fillRect(0, 0, W, H); };
const label = (g, text, x, y, size, color, width = WIDE, weight = 700) => { fitFont(g, text, size, width, weight); write(g, text, x, y, color); };
const dot = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };

// A digit of a scoreboard clock, w wide and twice as tall.
const SEGMENTS = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
function digit(g, ch, x, y, w, on, off) {
  const t = w * 0.2, h = w * 2, gap = t * 0.14;
  const bar = (cx, cy, len, up) => {
    const l = len / 2 - gap, k = t / 2;
    g.beginPath();
    [[-l, 0], [-l + k, -k], [l - k, -k], [l, 0], [l - k, k], [-l + k, k]].forEach(([a, b], i) => g[i ? "lineTo" : "moveTo"](cx + (up ? b : a), cy + (up ? a : b)));
    g.closePath(); g.fill();
  };
  const L = w - t, V = (h - t) / 2, at = { a: [w / 2, t / 2], g: [w / 2, h / 2], d: [w / 2, h - t / 2], f: [t / 2, t / 2 + V / 2, 1], b: [w - t / 2, t / 2 + V / 2, 1], e: [t / 2, h / 2 + V / 2, 1], c: [w - t / 2, h / 2 + V / 2, 1] };
  for (const [s, [cx, cy, up]] of Object.entries(at)) { g.fillStyle = SEGMENTS[ch].includes(s) ? on : off; bar(x + cx, y + cy, up ? V : L, up); }
}

function longest(g, p, ctx) {
  const hot = "#ff3b2f", c = { ink: PAPER, hot, bg: "#14040a" };
  fill(g, c.bg);
  brand(g, c, ctx);
  g.fillStyle = "#2a0810"; g.fillRect(0, 140, W, 500);
  g.fillStyle = hot; g.fillRect(0, 140, W, 10); g.fillRect(0, 630, W, 10);
  const time = p.time.padStart(5, "0"), w = 190;
  [[0, 92], [1, 310], [3, 580], [4, 798]].forEach(([i, x]) => digit(g, time[i], x, 200, w, hot, "#3c0d15"));
  dot(g, W / 2, 320, 20, hot); dot(g, W / 2, 460, 20, hot);
  g.textAlign = "left";
  label(g, p.over.toUpperCase(), EDGE, 742, 92, hot, WIDE, 900);
  const name = p.name.toUpperCase(), size = fitFont(g, name, 270, WIDE, 900), base = 768 + size * 0.74;
  write(g, name, EDGE - 6, base, PAPER);
  // Both bars share one scale, so the overtime is as long as it was.
  const full = p.sec;
  [[p.game, p.gameSec, "#6d7fae"], [p.bar, p.sec, hot]].forEach(([text, sec, color], i) => {
    const y = 1090 + i * 124;
    g.textAlign = "left"; label(g, text, EDGE, y, 46, PAPER, 600);
    g.textAlign = "right"; label(g, ctx.formatTime(sec), W - EDGE, y, 56, PAPER, 300, 900);
    g.fillStyle = color; g.fillRect(EDGE, y + 14, (WIDE * Math.min(sec, p.gameSec)) / full, 44);
    if (sec > p.gameSec) { g.fillStyle = GOLD; g.fillRect(EDGE + (WIDE * p.gameSec) / full, y + 14, (WIDE * (sec - p.gameSec)) / full, 44); }
  });
}

function final(g, p, ctx) {
  const c = THEMES.royal;
  fill(g, c.bg);
  brand(g, c, ctx);
  g.textAlign = "center";
  label(g, p.over, W / 2, 190, 54, PAPER);
  label(g, p.title.toUpperCase(), W / 2, 326, 170, PAPER, WIDE, 900);
  // Seven draws, one circle each, gold for the one name.
  const r = 60, step = WIDE / p.games.length;
  p.games.forEach((name, i) => {
    const x = EDGE + step * (i + 0.5), up = i % 2 === 0, y = up ? 452 : 556;
    dot(g, x, y, r, up ? GOLD : "#0c2256");
    font(g, 78); write(g, String(i + 1), x, y + 28, up ? NAVY : PAPER);
    fitFont(g, name, 38, step - 8, 800); write(g, name, x, up ? y - 74 : y + 104, up ? GOLD : PAPER);
  });
  font(g, 480); write(g, p.score[0], W / 2 - 240, 1056, GOLD); write(g, p.score[1], W / 2 + 240, 1056, PAPER);
  dot(g, W / 2, 826, 34, PAPER); dot(g, W / 2, 966, 34, PAPER);
  label(g, p.one.toUpperCase(), EDGE + WIDE / 4, 1168, 104, GOLD, WIDE / 2 - 20, 900);
  label(g, p.rest.toUpperCase(), W - EDGE - WIDE / 4, 1168, 104, PAPER, WIDE / 2 - 20, 900);
  fitFont(g, p.line, 62, WIDE, 600, "italic"); write(g, p.line, W / 2, 1272, PAPER);
}

function omen(g, p, ctx) {
  fill(g, GOLD);
  const stripes = (y, h) => {
    g.save(); g.beginPath(); g.rect(0, y, W, h); g.clip(); g.fillStyle = NAVY;
    for (let x = -h; x < W + h; x += 104) { g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + h, y); g.lineTo(x + h + 52, y); g.lineTo(x + 52, y + h); g.closePath(); g.fill(); }
    g.restore();
  };
  brand(g, THEMES.gold, ctx);
  stripes(126, 54); stripes(H - 54, 54);
  // The warning sign
  g.fillStyle = g.strokeStyle = NAVY; g.lineJoin = "round"; g.lineWidth = 44;
  g.beginPath(); g.moveTo(W / 2, 252); g.lineTo(W / 2 + 178, 552); g.lineTo(W / 2 - 178, 552); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = GOLD; g.beginPath(); g.moveTo(W / 2 - 26, 318); g.lineTo(W / 2 + 26, 318); g.lineTo(W / 2 + 15, 470); g.lineTo(W / 2 - 15, 470); g.closePath(); g.fill();
  dot(g, W / 2, 516, 24, GOLD);
  p.pairs.forEach(([first, then], i) => {
    const y = 640 + i * 186;
    g.fillStyle = NAVY; g.fillRect(EDGE, y, WIDE, 168);
    g.textAlign = "left"; label(g, first.who, EDGE + 30, y + 52, 40, GOLD, 360); font(g, 116); write(g, first.time, EDGE + 28, y + 146, PAPER);
    g.fillStyle = GOLD; g.fillRect(EDGE + 330, y + 96, 190, 14);
    g.beginPath(); g.moveTo(EDGE + 506, y + 66); g.lineTo(EDGE + 562, y + 103); g.lineTo(EDGE + 506, y + 140); g.closePath(); g.fill();
    g.textAlign = "center"; label(g, p.next, EDGE + 438, y + 52, 40, GOLD, 220);
    g.textAlign = "right"; label(g, then.who, W - EDGE - 30, y + 52, 40, GOLD, 260); font(g, 116); write(g, then.time, W - EDGE - 28, y + 146, "#ff6a5c");
  });
  g.textAlign = "left";
  block(g, p.advice, EDGE, 1032, WIDE, 250, { max: 150, color: NAVY });
}

// A biplane seen from the side, nose to the right.
function plane(g, x, y, s, color) {
  g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = g.fillStyle = color; g.lineCap = "round"; g.lineWidth = 9;
  for (const [a, b, d, e] of [[-62, -36, 62, -36], [-62, 22, 62, 22], [-44, -36, -44, 22], [0, -36, 0, 22], [44, -36, 44, 22], [-62, -4, -136, -14], [62, 0, 108, -10], [108, -28, 108, 12], [-136, -38, -136, 12]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }
  g.lineWidth = 4; for (const [a, b] of [[-44, 0], [0, 44]]) { g.beginPath(); g.moveTo(a, -36); g.lineTo(b, 22); g.moveTo(b, -36); g.lineTo(a, 22); g.stroke(); }
  g.beginPath(); g.ellipse(6, 8, 26, 9, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}
function flight(g, p, ctx) {
  const c = { ...THEMES.paper, bg: "#f3e3bd" };
  fill(g, c.bg);
  brand(g, c, ctx);
  g.textAlign = "left";
  label(g, p.title.toUpperCase(), EDGE - 4, 280, 250, NAVY, WIDE, 900);
  const most = Math.max(...p.flights.map((f) => f.sec));
  p.flights.forEach(({ who, when, sec }, i) => {
    const y = 560 + i * 330, color = i ? RED : "#7c6a44", to = EDGE + ((WIDE - 130) * sec) / most;
    g.strokeStyle = color; g.lineWidth = i ? 12 : 8; g.lineCap = "butt"; g.setLineDash(i ? [] : [24, 18]);
    g.beginPath(); g.moveTo(EDGE, y + 60); g.bezierCurveTo(EDGE + 220, y - 70, to - 300, y - 46, to, y - 30); g.stroke(); g.setLineDash([]);
    plane(g, to - 20, y - 36, 1.08, color);
    g.textAlign = "left"; label(g, who, EDGE, y + 124, 62, NAVY, 600, 900); label(g, when, EDGE, y + 176, 44, NAVY, 600, 500);
    g.textAlign = "right"; font(g, 190); write(g, ctx.formatTime(sec), W - EDGE, y + 178, i ? RED : NAVY);
  });
  g.fillStyle = NAVY; g.fillRect(0, 1130, W, 220);
  g.textAlign = "left";
  block(g, p.line, EDGE, 1162, WIDE, 160, { max: 92, weight: 600, style: "italic", lead: 1, color: PAPER });
}

function quarters(g, p, ctx) {
  const c = THEMES.night;
  g.fillStyle = "#0b1a45"; g.fillRect(0, 0, W, H);
  const n = p.shown, secs = p.secs, low = Math.max(...secs), high = Math.min(...secs);
  const at = secs.map((s, i) => [EDGE + 90 + (i * (WIDE - 180)) / 3, 560 + ((s - high) / (low - high)) * 440]);
  for (let i = 0; i < 46; i++) dot(g, (i * 397) % W, 130 + ((i * 251) % 560), 1.5 + (i % 3), i % 5 ? "#5f7cc4" : PAPER); // stars, above the clouds
  brand(g, { ...c, bg: "#0b1a45" }, ctx);
  g.textAlign = "left";
  label(g, p.title.toUpperCase(), EDGE - 4, 296, 200, PAPER, WIDE, 900);
  label(g, p.line, EDGE, 372, 56, GOLD, WIDE, 600);
  g.fillStyle = "#1c3778"; g.fillRect(0, 1106, W, H - 1106);
  // The climb, and, once it has happened, the fall
  const path = (pts, color, bend) => {
    g.strokeStyle = color; g.lineWidth = 16; g.lineCap = "round"; g.beginPath(); g.moveTo(...pts[0]);
    for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], m = (a[0] + b[0]) / 2; g.bezierCurveTo(m, a[1], bend ? b[0] : m, bend ? a[1] : b[1], ...b); }
    g.stroke();
  };
  path(at.slice(0, 3), GOLD);
  if (n > 3) path(at.slice(2, 4), "#ff3b2f", true);
  // Rocket at the top
  g.save(); g.translate(at[2][0], at[2][1] - 34); g.rotate(0.6); g.fillStyle = PAPER;
  g.beginPath(); g.moveTo(0, -92); g.bezierCurveTo(44, -44, 36, 10, 26, 44); g.lineTo(-26, 44); g.bezierCurveTo(-36, 10, -44, -44, 0, -92); g.fill();
  g.fillStyle = RED; g.beginPath(); g.moveTo(-28, 12); g.lineTo(-56, 60); g.lineTo(-24, 44); g.moveTo(28, 12); g.lineTo(56, 60); g.lineTo(24, 44); g.fill();
  g.fillStyle = GOLD; g.beginPath(); g.moveTo(-18, 48); g.lineTo(0, 100); g.lineTo(18, 48); g.fill(); dot(g, 0, -22, 14, ROYAL); g.restore();
  if (n > 3) { // and the crash
    g.fillStyle = "#ff3b2f"; g.beginPath();
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, r = i % 2 ? 36 : 78; g[i ? "lineTo" : "moveTo"](at[3][0] + Math.cos(a) * r, at[3][1] + Math.sin(a) * r); }
    g.fill(); dot(g, ...at[3], 22, GOLD);
  }
  g.textAlign = "center";
  secs.slice(0, n).forEach((s, i) => {
    if (i < 2) dot(g, ...at[i], 20, PAPER);
    const tone = i === 2 ? GOLD : i === 3 ? "#ff7a6e" : PAPER;
    label(g, p.names[i], at[i][0], 1186, 52, PAPER, 230); label(g, ctx.formatTime(s), at[i][0], 1288, 102, tone, 230, 900);
  });
}

function voyage(g, p, ctx) {
  const ink = "#3a2410", c = { bg: "#ecd6a4", ink, hot: RED, alt: "#d8bd83" };
  fill(g, c.bg);
  g.strokeStyle = c.alt; g.lineWidth = 3; // the grid of an old sea chart
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo((i * W) / 8, 0); g.lineTo((i * W) / 8, H); g.moveTo(0, (i * H) / 10); g.lineTo(W, (i * H) / 10); g.moveTo(0, ((i + 1) * H) / 10); g.lineTo(W, ((i + 1) * H) / 10); g.stroke(); }
  brand(g, c, ctx);
  g.textAlign = "left"; font(g, 36, 600, "italic"); write(g, p.dot, EDGE + 66, 130, ink, c.bg, 12);
  // A dot a day, all the same distance apart: one crossing is as long as Columbus needed.
  const left = EDGE + 16, right = W - EDGE - 16, gap = (right - left) / (p.trips[0].days - 1), turn = 64, bend = Math.PI * turn;
  const route = (d, y) => {
    const row = right - left, lap = row + bend, k = Math.floor(d / lap), r = d - k * lap, back = k % 2;
    const top = y + k * turn * 2;
    if (r <= row) return [back ? left + r : right - r, top + Math.sin(r / 46) * 12];
    const a = (r - row) / turn;
    return [back ? right + Math.sin(a) * turn * 0.2 : left - Math.sin(a) * turn * 0.2, top + turn - Math.cos(a) * turn];
  };
  p.trips.forEach(({ who, days, text }, i) => {
    const y = i ? 830 : 440, color = i ? RED : ink;
    g.textAlign = "left"; label(g, who.toUpperCase(), EDGE, y - 70, 130, color, 520, 900);
    g.textAlign = "right"; label(g, text.toUpperCase(), W - EDGE, y - 70, 190, color, 420, 900);
    for (let d = 0; d < days; d++) dot(g, ...route(d * gap, y), 5.2, color);
    const [x, at] = route((days - 1) * gap, y);
    g.strokeStyle = color; g.lineWidth = 13; g.lineCap = "round"; g.beginPath(); g.moveTo(x - 24, at - 24); g.lineTo(x + 24, at + 24); g.moveTo(x + 24, at - 24); g.lineTo(x - 24, at + 24); g.stroke();
  });
  g.textAlign = "left";
  block(g, p.line.toUpperCase(), EDGE, 1096, WIDE, 210, { max: 200, color: ink });
}

function investigation(g, p, ctx) {
  const c = { bg: "#a8682f", ink: PAPER, hot: "#e02618" };
  fill(g, c.bg);
  g.fillStyle = "#b87a3f"; for (let i = 0; i < 260; i++) g.fillRect((i * 193) % W, (i * 347) % H, 10 + (i % 4) * 5, 5); // cork
  const paper = (x, y, w, h, turn, draw) => { g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = "rgba(40, 18, 4, 0.35)"; g.fillRect(-w / 2 + 12, -h / 2 + 14, w, h); g.fillStyle = "#f4e6c4"; g.fillRect(-w / 2, -h / 2, w, h); draw(w, h); g.restore(); };
  brand(g, c, ctx);
  g.textAlign = "left"; label(g, p.title.toUpperCase(), EDGE - 4, 290, 210, PAPER, WIDE, 900);
  const slips = [[210, 420, -0.06], [864, 406, 0.07], [214, 1230, 0.05], [866, 1226, -0.06]], pin = [540, 528];
  const strings = (some) => { g.strokeStyle = c.hot; g.lineWidth = 8; g.beginPath(); for (const [x, y] of some) { g.moveTo(...pin); g.lineTo(x, y - 58); } g.stroke(); };
  g.textAlign = "center";
  p.slips.forEach((text, i) => paper(...slips[i].slice(0, 2), 290, 170, slips[i][2], (w) => label(g, text, 0, 44, 88, NAVY, w - 40, 900)));
  strings(slips.slice(2, p.slips.length)); // the lower two run underneath the big sheet
  paper(W / 2, 716, 740, 440, -0.02, (w) => {
    label(g, p.count.toUpperCase(), 0, 40, 280, "#b01a10", w - 80, 900);
    fitFont(g, p.twice, 58, w - 70, 700); write(g, p.twice, 0, 118, NAVY);
    fitFont(g, p.chance, 58, w - 70, 600, "italic"); write(g, p.chance, 0, 184, NAVY);
  });
  strings(slips.slice(0, Math.min(2, p.slips.length)));
  for (const [x, y] of [...slips.slice(0, p.slips.length).map(([x, y]) => [x, y - 58]), pin]) { dot(g, x, y, 20, "#8d0f06"); dot(g, x - 3, y - 4, 15, "#ff4a3a"); }
  if (p.closed) {
    g.save(); g.translate(W / 2, 1082); g.rotate(-0.07); g.strokeStyle = g.fillStyle = c.hot;
    const text = p.closed.toUpperCase(), size = fitFont(g, text, 200, 800, 900), w = g.measureText(text).width + 70;
    g.fillStyle = "#f4e6c4"; g.fillRect(-w / 2, -size * 0.52, w, size * 1.04); g.lineWidth = 16; g.strokeRect(-w / 2, -size * 0.52, w, size * 1.04);
    write(g, text, 0, size * 0.35, c.hot); g.restore();
  }
}

function cinema(g, p, ctx) {
  const c = { bg: "#8f130c", ink: PAPER, hot: GOLD };
  fill(g, c.bg);
  g.fillStyle = "#a81a11"; for (let x = 0; x < W; x += 120) g.fillRect(x, 0, 60, H); // curtain
  brand(g, c, ctx);
  // The ticket, with a bite out of both sides and a torn-off line
  const top = 150, bottom = H - 60, tear = 560, r = 44;
  g.fillStyle = GOLD; g.beginPath(); g.rect(EDGE, top, WIDE, bottom - top); g.fill();
  dot(g, EDGE, tear, r, c.bg); dot(g, W - EDGE, tear, r, "#a81a11");
  g.strokeStyle = NAVY; g.lineWidth = 7; g.setLineDash([22, 18]); g.beginPath(); g.moveTo(EDGE + r + 16, tear); g.lineTo(W - EDGE - r - 10, tear); g.stroke(); g.setLineDash([]);
  const x = EDGE + 50, wide = WIDE - 100;
  g.textAlign = "left";
  label(g, p.title.toUpperCase(), x, 264, 92, NAVY, wide, 900);
  label(g, p.total.toUpperCase(), x - 4, 486, 260, "#a5160c", wide, 900);
  const step = 148;
  p.films.forEach(({ name, min }, i) => {
    const y = 680 + i * step;
    label(g, name.toUpperCase(), x, y, 84, NAVY, wide - 250, 900);
    g.textAlign = "right"; label(g, `${Math.floor(min / 60)} h ${min % 60} min`, x + wide, y, 62, NAVY, 240, 800); g.textAlign = "left";
    g.fillStyle = "#dc9d10"; g.fillRect(x, y + 20, wide, 34); g.fillStyle = NAVY; g.fillRect(x, y + 20, (wide * min) / p.minutes, 34);
  });
  block(g, p.note, x, 680 + p.films.length * step - 40, wide, bottom - (680 + p.films.length * step) + 10, { max: 74, weight: 600, style: "italic", lead: 1, color: "#a5160c" });
}

const DRAW = { player, season: player, prize, board, longest, final, omen, flight, quarters, voyage, investigation, cinema };

/** Draws a card onto a canvas of its own. `card` comes from script.cardAt(). */
export async function drawCard(card, ctx) {
  await Promise.all(["900", "800", "italic 600"].map((w) => document.fonts.load(`${w} 100px "Sofia Sans Extra Condensed"`, "AĄaą0"))).catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  DRAW[card.kind](canvas.getContext("2d"), card, ctx);
  return canvas;
}
