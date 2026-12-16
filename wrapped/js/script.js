// The screenplay: what happens when. The words themselves are in texts.txt.
import { buildActs } from "./acts-script.js";
import { clamp, flowing, formatTime, keyed, plural } from "./util.js";

export const BEAT = 0.6;
export const REGULATION = 48 * 60; // an NBA game, in seconds

const longDate = (d) => d.toLocaleDateString("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" });
const weekday = (d) => d.toLocaleDateString("pl-PL", { weekday: "long", timeZone: "UTC" });
const MONTHS = ["styczniu", "lutym", "marcu", "kwietniu", "maju", "czerwcu", "lipcu", "sierpniu", "wrześniu", "październiku", "listopadzie", "grudniu"];
// What a person's line in texts.txt may use. A value that isn't true for them is null.
const about = (p, rows) => {
  if (!p.count) return { name: p.name, count: "0 występów" };
  const min = Math.floor(p.total / 60);
  const secs = p.games.map((g) => g.sec), times = secs.map(formatTime);
  const months = new Set(p.games.map((g) => g.date.getUTCMonth()));
  const late = Math.floor(p.avg) - 600; // seconds above a round ten minutes
  const fast = secs.filter((s) => s < 600).length, fridays = p.games.filter((g) => g.date.getUTCDay() === 5).length;
  const often = (n) => `${n} ${plural(n, "raz", "razy", "razy")}`;
  return {
    name: p.name,
    count: `${p.count} ${plural(p.count, "występ", "występy", "występów")}`,
    average: formatTime(p.avg), best: formatTime(p.best), worst: formatTime(p.worst), debut: formatTime(p.games[0].sec),
    total: `${min} ${plural(min, "minuta", "minuty", "minut")}`,
    gap: `${p.gapDays} ${plural(p.gapDays, "dzień", "dni", "dni")}`,
    early: rows.slice(0, 10).filter((r) => r.name === p.name).length,
    times: times.length > 1 && times.length < 5 ? `${times.slice(0, -1).join(", ")} i ${times.at(-1)}` : null,
    month: months.size === 1 ? MONTHS[[...months][0]] : null,
    seconds: late < 1 || late > 20 ? null : late === 1 ? "sekundy" : `${late} sekund`,
    limit: `${Math.ceil(p.worst / 300) * 5} minut`,
    under: often(fast), rest: often(secs.length - fast),
    fridays: `${fridays} ${plural(fridays, "piątek", "piątki", "piątków")}`
  };
};

export function buildScript(season, T) {
  const { longest, players, newcomers, year, median, afterLongest } = season;

  // ---- Opening -----------------------------------------------------------
  const open = { draw: 2.2, ignite: 13.2, dive: 17.2, title: 18, titleEnd: 23 };
  const captions = [
    [1.6, 4.4, T("opening.names", { names: `${players.length} ${plural(players.length, "imię", "imiona", "imion")}` })],
    [4.9, 7.7, T("opening.wheel")],
    [8.2, 11.4, T("opening.volunteers")],
    [23.6, 25.8, T("lineup.intro")],
    [26.0, 28.6, T("lineup.number")]
  ];

  // ---- Line-up: shortest records first, the longest daily's owner last ----
  const lineupStart = 29;
  const order = [...newcomers, ...players]
    .filter((p) => p.name !== longest.name)
    .sort((a, b) => a.count - b.count || b.total - a.total);
  order.push(players.find((p) => p.name === longest.name));

  let cursor = lineupStart;
  const lineup = order.map((p, i) => {
    const last = i === order.length - 1;
    const values = about(p, season.rows), own = `player.${p.name}`;
    const line = T(last ? "lineup.last" : T.has(own) && T.holds(own, values) ? own : "lineup.other", values);
    const beats = last ? 8 : !p.count || line.length > 26 ? 6 : 5; // a zero needs a moment to sink in, a long line time to read
    const slot = {
      ...p, last, beats,
      start: cursor,
      end: (cursor += beats * BEAT),
      line, unit: values.count.replace(/^\d+\s/, "")
    };
    return slot;
  });

  // ---- The longest daily ---------------------------------------------------
  const z = cursor + 0.6;
  const over = longest.sec;
  // Up to 48:00 the clock is one long run that gathers speed and eases out. [time, reading, speed]
  const run = [[z + 3.4, 0, 1], [z + 8.2, median, 190], [z + 14, 2000, 240], [z + 17.3, REGULATION - 28, 13], [z + 19.6, REGULATION, 1]];
  // From there it is real time again, with one cut ahead to the end.
  const q = z + 19.6;
  const clockKeys = [
    [q, REGULATION], [q + 2.8, REGULATION + 0.001], [q + 2.81, REGULATION + 1],
    [q + 5.8, REGULATION + 4], [q + 11, over - 4], [q + 15, over]
  ];
  // "We'll come back to it tomorrow" only needs an answer when tomorrow was long as well.
  const encore = afterLongest && afterLongest.sec >= 1200 ? afterLongest : null;
  const clockEnd = q + (encore ? 30 : 25.6);
  const rest = buildActs(season, clockEnd, T);
  const marks = {
    card: z, arena: z + 3, regulation: q, oops: q + 2.8, lightsOut: q + 9.4,
    stop: q + 15, verdict: q + 16.4, tomorrow: q + 22.2, next: q + 25.6, clockEnd, total: rest.acts[rest.acts.length - 1].end,
    cuts: [q + 2.8, q + 7, q + 9.6, q + 12.4] // camera cuts: none before 48:00
  };

  captions.push(
    [z + 3.6, z + 6.6, T("clock.start", { name: longest.name })],
    [z + 7.1, z + 10, T("clock.median", { median: formatTime(median) })],
    [z + 10.4, z + 13.2, T("clock.station")],
    [z + 13.6, z + 16.4, T("clock.onemore")],
    [z + 16.8, z + 19.2, T("clock.seconds")],
    [q + 4.2, q + 6.8, T("clock.nba")],
    [q + 7.1, q + 9.4, T("clock.goeson")],
    [q + 9.8, q + 12.6, T("clock.lights")],
    ...rest.captions
  );

  // The film is steered step by step: each one plays, then waits on its last line for a click.
  function buildSteps() {
    const steps = [
      { start: 0, hold: open.titleEnd - 0.7 },
      // Every player waits for a click of their own. The first one comes with the introduction, the last one fades out.
      ...lineup.map((p, i) => ({ start: i ? p.start : lineupStart - 5.4, hold: p.end - (p.last ? 1 : 0.12) })),
      { start: z, hold: encore ? clockEnd - 1 : marks.next - 0.7 }
    ];
    for (const a of rest.acts) {
      if (a.id === "end") { steps.push({ start: a.start, hold: Infinity }); continue; }
      if (a.stops) { for (const s of a.stops) steps.push({ start: a.start + s.start, hold: a.start + s.hold }); continue; }
      const last = Math.max(...rest.cards.filter((c) => c.a >= a.start && c.a < a.end).map((c) => c.b), ...rest.captions.filter((c) => c[0] >= a.start && c[0] < a.end).map((c) => c[1]), a.start);
      steps.push({ start: a.start, hold: a.hold ? a.start + a.hold : Math.min(last - 0.4, a.end - 0.75) });
    }
    return steps;
  }

  // ---- The share cards ----
  // What somebody who stops the film at t can take away as a picture. A scene offers its card from start to end;
  // scenes without one offer the card of the whole season.
  const secs = season.rows.map((r) => r.sec), total = secs.reduce((a, b) => a + b, 0);
  const deck = {
    season: {
      kind: "season", index: 0, all: true, theme: "night", name: `${Math.floor(total / 3600)} h ${Math.floor((total % 3600) / 60)} min`, count: secs.length, unit: T("share.season.unit"),
      line: T("share.season.line"), avg: total / secs.length, best: Math.min(...secs), worst: Math.max(...secs)
    },
    longest: { kind: "longest", index: 0, name: longest.name, over: T("clock.verdict"), time: formatTime(over), sec: over, game: T("clock.bar.nba"), gameSec: REGULATION, bar: T("clock.bar.daily", { name: longest.name }) },
    players: lineup.map((p, i) => {
      const wish = `card.${p.name}`, could = !p.count && T.has(wish); // somebody without a daily: what it could have looked like
      return { ...p, kind: "player", index: i, ...(could && { line: T(wish), unit: T.has(`${wish}.unit`) ? T(`${wish}.unit`) : p.unit, could: ["average", "best", "worst"].map((k) => (T.has(`${wish}.${k}`) ? T(`${wish}.${k}`) : "")) }) };
    }),
    prizes: rest.acts.find((a) => a.id === "gala").prizes.map(([over, main, sub], i) => ({ kind: "prize", index: i, name: main, over, main, sub })),
    boards: rest.acts.find((a) => a.id === "table").pages.map((p, i) => ({ ...p, kind: "board", index: i, name: p.title }))
  };
  function cardAt(t) {
    const one = lineup.findIndex((p) => t >= p.start && t < p.end);
    if (one >= 0) return deck.players[one];
    if (t >= marks.card && t < clockEnd) return deck.longest;
    const act = rest.acts.find((a) => t >= a.start && t < a.end) ?? (t >= marks.total ? rest.acts.at(-1) : null), u = act ? t - act.start : 0;
    if (act?.id === "end") return null; // there they are all on show
    if (act?.id === "gala") return deck.prizes[clamp(Math.floor((u - act.first) / act.every), 0, act.count - 1)];
    if (act?.id === "table") return deck.boards.find((p) => u < p.end) ?? deck.boards.at(-1);
    return act?.card ?? deck.season;
  }
  // The same cards on shelves, for the end of the film: the stories in the order they were told, the people by name.
  const told = new Set(rest.acts.map((a) => a.card).filter(Boolean)); // the rocket and the fall share theirs
  const shelves = [
    { title: T("cards.season"), cards: [deck.season, deck.longest, ...told] },
    { title: T("cards.players"), cards: [...deck.players].sort((a, b) => a.name.localeCompare(b.name, "pl")) },
    { title: T("cards.prizes"), cards: deck.prizes },
    { title: T("cards.boards"), cards: deck.boards }
  ];

  return {
    cardAt, shelves, dailies: season.rows.map(({ name, sec }) => ({ name, sec })),
    open, captions, lineup, wheel: order.filter((p) => p.count).map((p) => p.name), lineupStart, lineupEnd: cursor, marks, over,
    clockAt: (t) => Math.floor((t < q ? flowing(t, run) : keyed(t, clockKeys)) + 1e-6),
    acts: rest.acts, cards: rest.cards,
    act: (id) => rest.acts.find((a) => a.id === id),
    steps: buildSteps(),
    total: marks.total,
    copy: {
      year,
      title: T("clock.title", { quarter: ["Pierwsza", "Druga", "Trzecia", "Czwarta"][Math.floor(longest.date.getUTCMonth() / 3)] }),
      date: T("clock.date", { date: `${longDate(longest.date)}, ${weekday(longest.date)}` }),
      name: longest.name,
      bar: T("clock.bar.daily", { name: longest.name }),
      quarters: [1, 2, 3, 4].map((n) => T("clock.board.quarter", { n }).toUpperCase()),
      overtime: T("clock.board.overtime").toUpperCase(),
      time: formatTime(over),
      next: encore && { date: T("clock.next", { date: longDate(encore.date) }), time: formatTime(encore.sec) }
    }
  };
}
