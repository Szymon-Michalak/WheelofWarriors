// Screenplay for everything after the longest daily. Every number comes from the data, every word from texts.txt.
// An act that the data no longer supports is left out of the film.
import { formatTime, plural } from "./util.js";

const DAY = 86400000;
const NAME_WIDTH = 10; // flaps per name on the leaderboard
const COUNT = { 2: "Dwa", 3: "Trzy", 4: "Cztery", 5: "Pięć", 6: "Sześć", 7: "Siedem", 8: "Osiem" };
const WEEKDAYS = ["Trzy niedziele", "Trzy poniedziałki", "Trzy wtorki", "Trzy środy", "Trzy czwartki", "Trzy piątki", "Trzy soboty"];
const WHEEL_SIZE = 17; // typical number of names on the wheel, used for the "chance predicts" figure

// Outside facts, in one place so they are easy to check.
const FACT = {
  wrightSec: 59,                 // longest of the four flights on 17 December 1903
  columbusDays: 70,              // 3 August to 12 October 1492
  // Running times in minutes
  marathons: [
    { key: "starwars", min: 1226 },
    { key: "rings", min: 558 },
    { key: "hobbit", min: 474 }
  ],
  features: [["godfather", 175], ["titanic", 194], ["wind", 238]]
};

const day = (d) => d.toLocaleDateString("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" });
const DAYS = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
const shortDate = (d) => `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const avg = (rows) => rows.reduce((a, r) => a + r.sec, 0) / rows.length;
const hoursMinutes = (min) => {
  const h = Math.floor(min / 60), m = Math.floor(min % 60);
  return `${h} ${plural(h, "godzina", "godziny", "godzin")} ${m} ${plural(m, "minuta", "minuty", "minut")}`;
};

export function buildActs(season, t0, T) {
  const { rows, namedRows, players, fastest, longest, year } = season;
  const acts = [];
  const cards = [];
  const captions = [];
  let cursor = t0;

  function act(id, duration, data, write) {
    const a = { id, start: cursor, end: cursor + duration, ...data };
    acts.push(a);
    write({
      card: (from, to, card) => cards.push({ a: a.start + from, b: a.start + to, ...card }),
      say: (from, to, text) => captions.push([a.start + from, a.start + to, text])
    });
    cursor = a.end;
    return a;
  }

  // ---- The silence: the longest gap with nothing recorded ----
  let gap = { days: 0 };
  for (let i = 1; i < rows.length; i++) {
    const days = Math.round((rows[i].date - rows[i - 1].date) / DAY);
    if (days > gap.days) gap = { days, from: rows[i - 1].date, to: rows[i].date };
  }
  if (gap.days >= 14) act("silence", 15, {}, ({ card, say }) => {
    card(0.4, 3.6, { main: T("silence.title"), sub: T("silence.dates", { from: day(gap.from), to: day(gap.to) }) });
    say(4.2, 7.6, T("silence.days", { days: `${gap.days} dni` }));
    say(8.2, 11.2, T("silence.voyager"));
    say(11.7, 14.6, T("silence.answer"));
  });

  // ---- The record ----
  const faster = FACT.wrightSec - fastest.sec;
  const shorter = faster === 1 ? "sekundę" : `${faster} ${plural(faster, "sekundę", "sekundy", "sekund")}`;
  if (faster > 0) act("wright", 19.4, {
    card: {
      kind: "flight", name: T("wright.title"), title: T("wright.title"), line: T("wright.shorter", { difference: shorter }),
      flights: [{ who: T("share.flight.wright"), when: T("wright.date"), sec: FACT.wrightSec }, { who: fastest.name, when: `${day(fastest.date)} ${year}`, sec: fastest.sec }]
    }
  }, ({ card, say }) => {
    card(0.3, 3.5, { size: "big", main: T("wright.title"), sub: T("wright.date"), pos: "top" });
    say(3.9, 6.9, T("wright.takeoff"));
    card(7.1, 10.7, { size: "big", over: T("wright.flight"), main: formatTime(FACT.wrightSec), pos: "top" });
    card(11.1, 15, { size: "big", tone: "gold", over: T("wright.daily", { name: fastest.name, date: day(fastest.date), year }), main: formatTime(fastest.sec), pos: "top" });
    say(11.9, 14.8, T("wright.whole"));
    say(15.3, 18.9, T("wright.shorter", { difference: shorter }));
  });

  // ---- Third quarter: lift-off ----
  const quarters = [0, 1, 2, 3].map((q) => rows.filter((r) => Math.floor(r.date.getUTCMonth() / 3) === q));
  const qAvg = quarters.map((q) => (q.length ? avg(q) : null));
  const climbing = qAvg[0] && qAvg[1] && qAvg[2] && qAvg[2] < qAvg[1] && qAvg[1] < qAvg[0];
  // The rocket and the fall share one card: the whole year. It ends with the summer if the year does.
  const falls = !!qAvg[3] && qAvg[3] > qAvg[2] * 1.1, flightName = T(falls ? "share.quarters.fall" : "share.quarters.up");
  const yearCard = climbing && ({ kind: "quarters", name: flightName, title: flightName, shown: qAvg[3] ? 4 : 3, secs: qAvg.map((s) => s ?? qAvg[0]), line: T("share.quarters.line"), names: ["winter", "spring", "summer", "autumn"].map((k) => T(`share.quarters.${k}`)) });
  if (climbing) act("rocket", 21.4, { liftoff: 4, card: yearCard }, ({ card, say }) => {
    card(0.2, 2.7, { main: T("rocket.title"), sub: T("rocket.sub") });
    card(4.8, 8.2, { size: "big", pos: "left", over: T("rocket.winter"), main: formatTime(qAvg[0]) });
    card(8.4, 11.8, { size: "big", pos: "left", over: T("rocket.spring"), main: formatTime(qAvg[1]) });
    card(12, 18.4, { size: "big", pos: "left", tone: "gold", over: T("rocket.summer"), main: formatTime(qAvg[2]) });
    say(13.4, 18, T("rocket.shuttle"));
    say(18.5, 21, T("rocket.nasa"));
  });

  // ---- The search ----
  const lost = players.reduce((a, b) => (b.gapDays > a.gapDays ? b : a));
  if (lost.gapDays > FACT.columbusDays + 20) {
    const i = lost.games.findIndex((g, k) => k && Math.round((g.date - lost.games[k - 1].date) / DAY) === lost.gapDays);
    const back = lost.games[i];
    act("voyage", 19, {
      columbus: FACT.columbusDays, days: lost.gapDays,
      card: {
        kind: "voyage", name: T("voyage.title"), line: T("voyage.closer"), dot: T("share.voyage.dot"),
        trips: [[T("voyage.title"), FACT.columbusDays], [lost.name, lost.gapDays]].map(([who, days]) => ({ who, days, text: `${days} ${plural(days, "dzień", "dni", "dni")}` }))
      }
    }, ({ card, say }) => {
      card(0.4, 3.4, { size: "big", pos: "top", main: T("voyage.title"), sub: T("voyage.sub") });
      card(3.8, 7.4, { size: "big", pos: "top", over: T("voyage.land"), count: [0, FACT.columbusDays, 2], unit: (n) => `${n} ${plural(n, "dniu", "dniach", "dniach")}` });
      card(7.8, 13.2, { size: "big", pos: "top", tone: "gold", over: T("voyage.waiting", { name: lost.name }), count: [0, lost.gapDays, 4], unit: (n) => `${n} ${plural(n, "dzień", "dni", "dni")}` });
      say(11.4, 14.2, T("voyage.closer"));
      card(14.5, 18.6, { size: "big", pos: "top", over: T("voyage.back", { date: day(back.date), name: lost.name }), main: formatTime(back.sec), sub: back.sec === lost.worst ? T("voyage.back.sub") : "" });
    });
  }

  // ---- Fourth quarter: what goes up ----
  if (qAvg[3] && climbing) {
    act("gravity", 10.6, { impact: 3.2, falls, card: yearCard }, ({ card, say }) => {
      say(0.3, 3, T("gravity.autumn"));
      card(3.5, 10.2, { size: "big", tone: falls ? "red" : "gold", over: T("gravity.title"), main: formatTime(qAvg[3]) });
      say(5.6, 9.8, T(falls ? "gravity.falls" : "gravity.holds"));
    });
  }

  // ---- The investigation ----
  const pairs = [];
  for (let i = 1; i < rows.length; i++) if (rows[i].name === rows[i - 1].name) pairs.push([rows[i - 1], rows[i]]);
  const expected = Math.round((rows.length - 1) / WHEEL_SIZE);
  const ownerWins = rows.slice(0, 10).filter((r) => r.name === "Szymon").length;
  const top = Math.max(...players.map((p) => p.count));
  const draws = `${top} ${plural(top, "losowanie", "losowania", "losowań")}`;
  const favourites = players.filter((p) => p.count === top).map((p) => p.name);
  const file = {
    kind: "investigation", name: T("case.title"), title: T("case.title"), count: `${pairs.length} ${plural(pairs.length, "raz", "razy", "razy")}`, twice: T("share.case.twice"), chance: T("case.chance", { expected }), closed: T("case.closed"),
    slips: [...new Set(pairs.filter(([a]) => namedRows.includes(a)).map(([a]) => a.name))].slice(0, 4).map((name) => T("case.card", { name }))
  };
  if (pairs.length > expected) act("case", 27, {
    card: file,
    pairs: pairs.filter(([a]) => namedRows.includes(a)).map(([a, b]) => ({ title: T("case.card", { name: a.name }).toUpperCase(), text: T("case.card.dates", { dates: `${day(a.date)} i ${day(b.date)}` }) })),
    owner: [T("case.owner.name").toUpperCase(), T("case.owner.score", { wins: ownerWins }), T("case.owner.note")],
    warning: [T("case.button.title").toUpperCase(), T("case.button.note")]
  }, ({ card, say }) => {
    card(0.2, 3.2, { main: T("case.title"), sub: T("case.sub") });
    say(3.8, 7.4, T("case.twice", { times: `${pairs.length} ${plural(pairs.length, "raz", "razy", "razy")}` }));
    say(7.9, 10.9, T("case.chance", { expected }));
    say(11.4, 15.4, T("case.owner", { wins: ownerWins }));
    say(15.9, 20, T(favourites.includes("Jędrzej") ? "case.button.top" : "case.button", { draws }));
    say(20.5, 22.9, T("case.questioned"));
    card(23.2, 26.8, { main: T("case.closed"), tone: "red", stamp: true });
  });

  // ---- The awards ----
  const regulars = players.filter((p) => p.count >= 5);
  const longHaul = players.reduce((a, b) => (b.total > a.total ? b : a));
  const haulMin = Math.floor(longHaul.total / 60);
  const film = FACT.features.filter(([, m]) => m <= haulMin).sort((a, b) => b[1] - a[1])[0];
  const debut = players.reduce((a, b) => (b.games[0].sec > a.games[0].sec ? b : a));
  const concise = regulars.reduce((a, b) => (b.avg < a.avg ? b : a));
  const prizes = [
    [T("gala.longest"), longHaul.name, T(!film ? "gala.longest.none" : film[1] === haulMin ? "gala.longest.same" : "gala.longest.line", { minutes: `${haulMin} ${plural(haulMin, "minuta", "minuty", "minut")}`, film: film ? T(`gala.film.${film[0]}`) : "" })],
    [T("gala.shortest"), fastest.name, T("gala.shortest.line", { time: formatTime(fastest.sec) })],
    [T("gala.debut"), debut.name, T("gala.debut.line", { time: formatTime(debut.games[0].sec) })],
    [T("gala.concise"), concise.name, T("gala.concise.line", { average: formatTime(concise.avg) })],
    [T(favourites.length > 1 ? "gala.favourites" : "gala.favourite"), favourites.join(" i "), T(favourites.length > 1 ? "gala.favourites.line" : "gala.favourite.line", { draws })]
  ];
  act("gala", 3.4 + prizes.length * 4.8, { first: 3.4, every: 4.8, count: prizes.length, chapters: prizes.map((_, i) => 3.4 + i * 4.8), prizes,
    // Every trophy waits for a click of its own. The first one comes with the title.
    stops: prizes.map((_, i) => ({ start: i ? 3.4 + i * 4.8 : 0, hold: 3.4 + (i + 1) * 4.8 - 0.55 }))
  }, ({ card }) => {
    card(0.2, 3.2, { main: T("gala.title"), sub: T("gala.sub", { year }) });
    prizes.forEach(([over, main, sub], i) => card(3.4 + i * 4.8, 3.4 + (i + 1) * 4.8 - 0.15, { pos: "award", tone: "gold", over, main, sub }));
  });

  // ---- The leaderboard ----
  act("table", ...leaderboard());

  // ---- The final: seven draws in a row in which one name came up every other time ----
  let first = -1;
  for (let i = 0; i + 7 <= rows.length; i++) {
    const seven = rows.slice(i, i + 7);
    if (seven.every((r, k) => namedRows.includes(r) && (r.name === seven[0].name) === (k % 2 === 0))) first = i;
  }
  if (first >= 0) {
    const games = rows.slice(first, first + 7), name = games[0].name;
    // One steady beat from the first point to the last. Every point lands on the first beat of a bar; before the seventh, one bar of held breath.
    const beat = 0.5, bar = 4 * beat, arena = 7.5; // before the arena: who plays whom
    const at = [0, 1, 2, 3, 4, 5, 7].map((n) => 9 + n * bar); // when each point is scored
    const decider = at[6] - bar;
    const wheel = players.length, others = wheel - 1, chance = Math.round(100 / wheel);
    const [from, to] = [games[0].date, games[6].date];
    const dates = from.getUTCMonth() === to.getUTCMonth() ? `${from.getUTCDate()}–${day(to)}` : `${day(from)} – ${day(to)}`;
    const onWheel = (n) => T("final.side.names", { names: `${n} ${plural(n, "imię", "imiona", "imion")}` });
    // Chance of such a run anywhere in the season, for anybody, on a fair wheel.
    const seasons = 1 / ((rows.length - 6) * (1 / WHEEL_SIZE) ** 3 * (1 - 1 / WHEEL_SIZE) ** 3);
    act("final", at[6] + 9.2, {
      arena, beat,
      card: {
        kind: "final", name: T("final.title"), title: T("final.title"), over: T("final.dates", { dates }), games: games.map((g) => g.name), score: ["4", "3"],
        one: name, rest: T("final.side.rest"), line: T("share.final.line", { others: `${others} ${plural(others, "imię", "imiona", "imion")}` })
      },
      versus: {
        end: arena, sides: [1.9, 2.6], wheel,
        title: T("final.title"), over: T("final.dates", { dates }), against: T("final.versus"), label: T("final.side.chance"),
        one: [name, onWheel(1), `${chance}%`], rest: [T("final.side.rest"), onWheel(others), `${100 - chance}%`]
      },
      games: games.map((g) => ({ name: g.name, time: formatTime(g.sec), day: `${DAYS[g.date.getUTCDay()]} ${shortDate(g.date)}` })), at, decider, won: at[6], label: T("final.board.name", { name }).toUpperCase(), rest: T("final.board.rest").toUpperCase() }, ({ say }) => {
      say(3.8, arena - 0.1, T("final.rule", { name }));
      games.slice(0, 6).forEach((g, i) => say(at[i], (at[i + 1] > decider ? decider : at[i + 1]) - 0.1, T(i === 5 ? "final.tie" : "final.game", { n: i + 1, name: g.name, time: formatTime(g.sec) })));
      say(decider, at[6] - 0.5, T("final.decider"));
      say(at[6] + 0.4, at[6] + 2.9, T("final.champion", { name }));
      say(at[6] + 3.1, at[6] + 6, T("final.odds", { seasons: Math.max(10, Math.round(seasons / 10) * 10) }));
      say(at[6] + 6.3, at[6] + 8.7, T("final.prize"));
    });
  }

  // ---- The omen: the two longest dailies both came a day after the very same time by the very same person ----
  const [worst1, worst2] = [...rows].sort((a, b) => b.sec - a.sec).slice(0, 2).sort((a, b) => a.date - b.date);
  const signs = [worst1, worst2].map((r) => rows[rows.indexOf(r) - 1]);
  const omen = [worst1, worst2].every((x) => namedRows.includes(x)) && signs.every((x, i) => x && namedRows.includes(x) && x.name === signs[0].name && x.sec === signs[0].sec && Math.round(([worst1, worst2][i].date - x.date) / DAY) === 1)
    && rows.filter((x) => x.sec === signs[0].sec).length === 2;
  if (omen) {
    const long = (d) => { const w = d.toLocaleDateString("pl-PL", { weekday: "long", timeZone: "UTC" }); return `${w[0].toUpperCase()}${w.slice(1)}, ${day(d)}`; };
    const time = formatTime(signs[0].sec);
    // Each panel: the clock runs up to its time by `stop`, then stands still.
    const panel = (r, at, stop, hot) => ({ at, stop, hot, sec: r.sec, label: r.name.toUpperCase(), date: shortDate(r.date) });
    act("omen", 20, { panels: [panel(signs[0], 2.6, 4.2, false), panel(worst1, 5.8, 5.8, true), panel(signs[1], 8.2, 9.8, false), panel(worst2, 11.4, 11.4, true)], black: 16,
      card: {
        kind: "omen", name: T("omen.title"), next: T("share.omen.next"), advice: T("omen.advice", { name: signs[0].name, time }),
        pairs: [[signs[0], worst1], [signs[1], worst2]].map((pair) => pair.map((r) => ({ who: `${r.name}, ${shortDate(r.date)}`, time: formatTime(r.sec) })))
      }
    }, ({ card, say }) => {
      card(0.2, 2.4, { main: T("omen.title") });
      say(3, 5.6, T("omen.first", { day: long(signs[0].date), name: signs[0].name, time }));
      say(5.9, 8, T("omen.next", { name: worst1.name, time: formatTime(worst1.sec) }));
      say(8.6, 11.2, T("omen.second", { day: long(signs[1].date), name: signs[1].name, time }));
      say(11.5, 13.1, T("omen.next", { name: worst2.name, time: formatTime(worst2.sec) }));
      say(13.4, 15.9, T("omen.both"));
      card(16.3, 19.6, { size: "line", main: T("omen.advice", { name: signs[0].name, time }) });
    });
  }

  // ---- The scale of it all ----
  const totalMin = rows.reduce((a, r) => a + r.sec, 0) / 60;

  let left = totalMin;
  const marathon = FACT.marathons.filter((m) => (left >= m.min ? ((left -= m.min), true) : false));
  const leftMin = Math.floor(left);
  const longLeft = leftMin >= 60;
  const leftWords = longLeft ? hoursMinutes(leftMin) : `${leftMin} ${plural(leftMin, "minuta", "minuty", "minut")}`;
  const restAt = 1 + marathon.length * 2.2; // the bar's red leftovers, after the last film
  const longAgo = 0.4; // the first line, and with it the first note of the tune
  if (marathon.length) act("cinema", 33, {
    card: {
      kind: "cinema", name: T("cinema.crawl.title"), title: T("cinema.crawl.title"), total: `${Math.floor(totalMin / 60)} h ${Math.floor(totalMin % 60)} min`, minutes: totalMin,
      films: marathon.map((m) => ({ name: T(`cinema.bar.${m.key}`), min: m.min })), note: T(longLeft ? "cinema.bar.left" : "cinema.bar.left.short", { left: longLeft ? `${Math.floor(leftMin / 60)} h ${leftMin % 60} min` : `${leftMin} min` })
    },
    musicAt: longAgo, far: 3.4, barsAt: 22.5, crawlEnd: 22.2, totalMin, leftMin, restAt, hold: 32.3,
    note: longLeft ? T("cinema.bar.left", { left: `${Math.floor(leftMin / 60)} h ${leftMin % 60} min` }) : T("cinema.bar.left.short", { left: `${leftMin} min` }),
    segments: marathon.map((m) => ({ name: T(`cinema.bar.${m.key}`), min: m.min })),
    crawl: {
      over: T("cinema.crawl.over", { year }), title: T("cinema.crawl.title"),
      body: [
        T("cinema.crawl.1", { total: hoursMinutes(totalMin).replace("godzina", "godzinę").replace("minuta", "minutę") }),
        T("cinema.crawl.2", { films: marathon.map((m) => T(`cinema.crawl.${m.key}`)).join(`${T("cinema.crawl.joined")} `) }),
        T(longLeft ? "cinema.crawl.3" : leftMin < 15 ? "cinema.crawl.3.one" : "cinema.crawl.3.two", { left: leftWords })
      ]
    }
  }, ({ card }) => {
    card(longAgo, 3.2, { size: "far", main: T("cinema.longago") });
  });

  // ---- The rafters, then the sprint goal ----
  act("rafters", 17, {}, ({ card, say }) => {
    card(4.2, 7.4, { pos: "low", size: "big", over: T("rafters.dailies"), main: String(rows.length) });
    card(7.7, 11, { pos: "low", size: "line", tone: "gold", over: T("rafters.time"), main: hoursMinutes(totalMin) });
    say(11.6, 13.8, T("rafters.wheel"));
    say(14.1, 16.6, T("rafters.volunteers"));
  });
  // "F[A]J[RA]NT": letters in brackets start as blanks and turn up one by one.
  const letters = [];
  let blank = false;
  for (const ch of T("goal.word").toUpperCase()) {
    if (ch === "[" || ch === "]") blank = ch === "[";
    else letters.push({ ch, blank });
  }
  const blanks = letters.filter((l) => l.blank).length;
  act("goal", 12, { letters, reveal: Array.from({ length: blanks }, (_, i) => 3.2 + i * (blanks > 1 ? 2.8 / (blanks - 1) : 0)), hold: 11 }, () => {});
  act("end", 7, {}, () => {});

  return { acts, cards, captions };

  function leaderboard() {
    const TOP = 7, intro = 3.2, pageTime = [9.6, 13.2, 10.2];
    const rank = (i) => [String(i + 1).padStart(2), "rank"];
    const name = (n) => [n.toUpperCase().padEnd(NAME_WIDTH), "name"];
    const time = (sec) => [formatTime(sec).padStart(5), "time"];
    const date = (d) => [`${DAYS[d.getUTCDay()].toUpperCase()} ${shortDate(d)}`, "date"];
    const single = (r, i) => [rank(i), name(r.name), date(r.date), time(r.sec)];
    const bySec = [...namedRows].sort((a, b) => a.sec - b.sec);
    const short = bySec.slice(0, TOP), long = [...bySec].reverse().slice(0, TOP);
    const league = players.filter((p) => p.count >= 5).sort((a, b) => a.avg - b.avg).slice(0, 16);

    let at = intro;
    const pages = [
      { kind: "single", title: T("table.shortest"), rows: short.map(single) },
      { kind: "single", title: T("table.longest"), rows: long.map(single) },
      { kind: "league", title: T("table.average"), note: T("table.average.rule"), columns: true, rows: league.map((p, i) => [rank(i), name(p.name), time(p.avg)]) }
    ].map((p, i) => ({ ...p, start: at, end: (at += pageTime[i]) }));

    return [at, {
      pages,
      // Each page waits for a click of its own.
      stops: pages.map((p, i) => ({ start: i ? p.start : 0, hold: p.end - 0.75 }))
    }, ({ card, say }) => {
      card(0.2, intro - 0.1, { main: T("table.title"), sub: T("table.sub") });

      // The most short dailies that still fit inside one average daily.
      let n = 0, sum = 0;
      while (n < short.length && sum + short[n].sec < avg(rows)) sum += short[n++].sec;
      const [p1, p2, p3] = pages;
      if (n >= 2) say(p1.start + 4.6, p1.end - 0.3, T("table.shortest.sum", { "how many": COUNT[n] ?? n, sum: formatTime(sum), average: formatTime(avg(rows)) }));

      const notes = [];
      const weekday = long[0].date.getUTCDay();
      if (long.slice(0, 3).every((r) => r.date.getUTCDay() === weekday)) notes.push(T("table.longest.days", { "three days": WEEKDAYS[weekday] }));
      // Who held the record before it fell, and for how long.
      const before = rows.slice(0, rows.indexOf(longest));
      const old = before.length && before.reduce((a, b) => (b.sec > a.sec ? b : a));
      if (old && old.name !== longest.name && long.includes(old)) {
        const d = Math.round((longest.date - old.date) / DAY), s = longest.sec - old.sec;
        notes.push(T("table.longest.record", { name: old.name, days: `${d} ${plural(d, "dzień", "dni", "dni")}`, gap: s < 60 ? `${s} ${plural(s, "sekundy", "sekund", "sekund")}` : formatTime(s) }));
      }
      // Somebody who followed one of the shortest with one of the longest.
      const swing = short.map((r) => {
        const games = players.find((p) => p.name === r.name).games;
        return [r, games[games.indexOf(r) + 1]];
      }).find(([, b]) => long.includes(b));
      if (swing) notes.push(T("table.longest.swing", { name: swing[0].name, short: formatTime(swing[0].sec), long: formatTime(swing[1].sec) }));
      const room = (p2.end - 0.3 - (p2.start + 3.8)) / Math.max(1, notes.length);
      notes.forEach((text, i) => say(p2.start + 3.8 + i * room, p2.start + 3.8 + (i + 1) * room - (i === notes.length - 1 ? 0 : 0.3), text));

      say(p3.start + 3.8, p3.start + 6.4, T("table.average.rule"));
      say(p3.start + 6.7, p3.end - 0.3, T("table.average.claim"));
    }];
  }
}
