const DAY = 86400000;
const FULL_SEASON = 40;

// People who left the team: their dailies still count in every total, average and record, but their names are not shown.
const LEFT_TEAM = ["Kamil", "Sebastian"];
// People on the team who never made it onto the wheel. They get a jersey with a 0.
const NOT_ON_WHEEL = ["Alicja"];

function parseRow(line) {
  const text = line.trim();
  if (!text || text.startsWith("#")) return null;
  const [name, time, date] = text.split(",").map((part) => part.trim());
  const clock = /^(\d+):(\d{2})$/.exec(time ?? "");
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  if (!name || !clock || !day) {
    console.warn("Wrapped: skipped unreadable row:", text);
    return null;
  }
  return { name, sec: Number(clock[1]) * 60 + Number(clock[2]), date: new Date(`${date}T12:00:00Z`) };
}

export function buildSeason(text) {
  const all = text.split(/\r?\n/).map(parseRow).filter(Boolean).sort((a, b) => a.date - b.date);
  if (!all.length) throw new Error("No valid rows in data/times.txt");

  // The newest year with enough dailies to tell a story, so January doesn't replace a finished season.
  const perYear = new Map();
  for (const row of all) { const y = row.date.getUTCFullYear(); perYear.set(y, (perYear.get(y) ?? 0) + 1); }
  const years = [...perYear.keys()].sort((a, b) => b - a);
  const year = years.find((y) => perYear.get(y) >= FULL_SEASON) ?? years.reduce((a, b) => (perYear.get(b) > perYear.get(a) ? b : a));
  const rows = all.filter((row) => row.date.getUTCFullYear() === year);

  const byName = new Map();
  for (const row of rows) {
    if (!byName.has(row.name)) byName.set(row.name, []);
    byName.get(row.name).push(row);
  }

  const players = [...byName.entries()].filter(([name]) => !LEFT_TEAM.includes(name)).map(([name, games]) => {
    const secs = games.map((g) => g.sec);
    const total = secs.reduce((a, b) => a + b, 0);
    let gapDays = 0;
    for (let i = 1; i < games.length; i++) gapDays = Math.max(gapDays, Math.round((games[i].date - games[i - 1].date) / DAY));
    return {
      name, games, total, gapDays,
      count: games.length,
      best: Math.min(...secs),
      worst: Math.max(...secs),
      avg: total / games.length
    };
  });

  const sorted = rows.map((r) => r.sec).sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const longest = rows.reduce((a, b) => (b.sec > a.sec ? b : a));

  return {
    year, rows, players, longest,
    namedRows: rows.filter((r) => !LEFT_TEAM.includes(r.name)),
    newcomers: NOT_ON_WHEEL.filter((name) => !byName.has(name)).map((name) => ({ name, games: [], total: 0, gapDays: 0, count: 0 })),
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    fastest: rows.reduce((a, b) => (b.sec < a.sec ? b : a)),
    afterLongest: rows[rows.indexOf(longest) + 1] ?? null
  };
}

export async function loadSeason() {
  const response = await fetch("../data/times.txt", { cache: "no-store" });
  if (!response.ok) throw new Error(`Cannot load times (${response.status})`);
  return buildSeason(await response.text());
}
