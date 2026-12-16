import { loadSeason } from "./data.js";
import { buildScript } from "./script.js";
import { loadTexts } from "./texts.js";
import { loadMusic } from "./music.js";
import { createStage } from "./stage.js";
import { createFlapboard } from "./flapboard.js";
import { createScore, VOLUME } from "./score.js";
import { createShare } from "./share.js";
import { clamp, formatTime, inOut, outCubic, outExpo, plural, prog, smooth, window01 } from "./util.js";

const remembered = () => { try { return localStorage.getItem("wrapped-auto"); } catch { return null; } };
const $ = (sel) => document.querySelector(sel);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const params = new URLSearchParams(location.search);
// On the wheel page the film runs in a frame (see /js/film-door.js), which says when to build and wants to know when to open.
const door = window.frameElement;

function splitLetters(el) {
  const text = el.textContent;
  el.setAttribute("aria-label", text);
  el.textContent = "";
  return [...text].map((ch) => {
    const i = document.createElement("i");
    i.textContent = ch;
    i.setAttribute("aria-hidden", "true");
    el.append(i);
    return i;
  });
}

// Text layers, also pure functions of film time.
// Shrinks a text that is too long for the screen. Short ones keep their designed size.
function fit(node) {
  node.style.fontSize = "";
  const layer = node.closest(".layer");
  if (!node.textContent || !layer) return;
  const { paddingLeft, paddingRight } = getComputedStyle(layer);
  const edge = layer.clientWidth * 0.03;
  const room = layer.clientWidth - Math.max(edge, parseFloat(paddingLeft)) - Math.max(edge, parseFloat(paddingRight));
  const size = parseFloat(getComputedStyle(node).fontSize);
  const k = Math.min(1, room / node.scrollWidth, (layer.clientHeight * 0.62) / node.offsetHeight);
  if (k < 1) node.style.fontSize = `${size * k}px`;
}

function createTitles(script, T) {
  const { open, captions, lineup, marks: M, copy } = script;
  const el = Object.fromEntries(["title", "player", "card", "slam", "verdict", "tomorrow", "next", "end", "caption", "plate", "crawl", "reels", "goal", "board", "versus"].map((id) => [id, $(`#${id}`)]));
  const rows = [...document.querySelectorAll(".title-row")].map(splitLetters);
  const season = $(".title-season"), pName = $(".player-name"), pLine = $(".player-line");
  season.textContent = T("title.season", { year: copy.year });
  $(".card-main").textContent = copy.title;
  $(".card-sub").textContent = copy.date;
  $(".verdict-time").textContent = copy.time;
  $(".vbar-hot .vbar-label").textContent = copy.bar;
  $(".vbar-hot .vbar-val").textContent = copy.time;
  if (copy.next) {
    $(".next-date").textContent = copy.next.date;
    $(".next-time").textContent = copy.next.time;
  }
  const bars = document.querySelectorAll(".bar");
  const game = $(".vbar-game"), daily = $(".vbar-daily"), over = $(".vbar-over");
  const longest = script.over;
  game.style.width = daily.style.width = `${(2880 / longest) * 100}%`;
  over.style.left = `${(2880 / longest) * 100}%`;
  over.style.width = `${(1 - 2880 / longest) * 100}%`;

  const show = (node, on) => {
    if (node.hidden === on) {
      node.hidden = !on;
      if (on) node.querySelectorAll("[data-fit]").forEach(fit);
    }
    return on;
  };
  const put = (node, opacity, transform = "none") => { node.style.opacity = opacity; node.style.transform = calm ? "none" : transform; };
  let caption = "";

  // A plate is one statement on screen: a line above, the big thing, a line below.
  const over1 = $(".plate-over"), main1 = $(".plate-main"), sub1 = $(".plate-sub");
  const setText = (node, text = "") => { if (node.textContent !== text) node.textContent = text; };
  let plate = null;
  function renderPlate(t) {
    const c = script.cards.find((x) => t >= x.a && t < x.b);
    if (!show(el.plate, !!c)) return;
    const a = t - c.a;
    const cls = `layer plate pos-${c.pos ?? "center"} size-${c.size ?? "huge"} tone-${c.tone ?? "paper"}${c.stamp ? " stamp" : ""}${(c.main ?? "").length > 10 ? " long" : ""}`;
    if (el.plate.className !== cls) el.plate.className = cls;
    let main = c.main ?? "";
    if (c.count) {
      const [from, to, dur] = c.count;
      main = c.unit(Math.round(from + (to - from) * inOut(prog(a, 0.2, 0.2 + dur))));
    }
    setText(over1, c.over);
    setText(main1, main);
    setText(sub1, c.sub);
    if (plate !== c) { plate = c; [over1, main1, sub1].forEach(fit); }
    const k = outExpo(clamp(a / (c.stamp ? 0.22 : 0.6)));
    const quiet = c.size === "far" || c.size === "line";
    if (c.stamp) put(main1, k, `rotate(-7deg) scale(${2.4 - 1.4 * k})`);
    else if (c.pos === "award") put(main1, k, `translateX(${(1 - k) * -8}%)`);
    else put(main1, k, quiet ? `scale(${1 + a * 0.006})` : `translateY(${(1 - k) * 24}%) scale(${1 + a * 0.008})`);
    put(over1, smooth(a, 0, 0.35));
    const s = smooth(a, 0.55, 0.95);
    put(sub1, s, `translateY(${(1 - s) * 30}%)`);
    put(el.plate, 1 - smooth(t, c.b - 0.35, c.b));
  }

  const cinema = script.act("cinema");
  const crawlText = $(".crawl-text"), reels = $(".reels-track"), reelsNote = $(".reels-note");
  if (cinema) {
    $(".crawl-over").textContent = cinema.crawl.over;
    $(".crawl-title").textContent = cinema.crawl.title;
    for (const line of cinema.crawl.body) { const p = document.createElement("p"); p.textContent = line; crawlText.append(p); }
    for (const s of [...cinema.segments, { name: "", min: cinema.leftMin, rest: true }]) {
      const seg = document.createElement("div");
      seg.className = s.rest ? "reel reel-rest" : "reel";
      seg.style.flexGrow = s.min;
      const label = document.createElement("span");
      label.textContent = s.rest ? "" : s.name;
      const time = document.createElement("b");
      time.textContent = s.rest ? "" : `${Math.floor(s.min / 60)} h ${s.min % 60} min`;
      seg.append(label, time);
      reels.append(seg);
    }
    $(".reels-total").textContent = `${Math.floor(cinema.totalMin / 60)} h ${Math.floor(cinema.totalMin % 60)} min`;
    reelsNote.textContent = cinema.note;
  }
  function renderCinema(t) {
    const u = cinema ? t - cinema.start : -1;
    if (show(el.crawl, u >= cinema?.far && u < cinema?.crawlEnd)) {
      const k = prog(u, cinema.far, cinema.crawlEnd);
      crawlText.style.transform = `translateY(${-6 - k * 116}%)`;
      el.crawl.style.opacity = 1 - smooth(u, cinema.crawlEnd - 1.2, cinema.crawlEnd);
    }
    if (show(el.reels, u >= cinema?.barsAt && t < cinema?.end)) {
      const a = u - cinema.barsAt;
      put(el.reels, window01(t, cinema.start + cinema.barsAt, cinema.end, 0.4, 0.5));
      [...reels.children].forEach((seg, i) => {
        const last = i === reels.children.length - 1;
        const k = last ? outCubic(prog(a, cinema.restAt, cinema.restAt + 0.4)) : inOut(prog(a, 0.5 + i * 2.2, 2.5 + i * 2.2));
        seg.style.clipPath = `inset(0 ${(1 - k) * 100}% 0 0)`;
      });
      reelsNote.style.opacity = smooth(a, cinema.restAt + 0.3, cinema.restAt + 0.8);
    }
  }

  const goal = script.act("goal");
  $(".goal-word").setAttribute("aria-label", goal.letters.map((l) => l.ch).join(""));
  const slots = goal.letters.map(({ ch }) => { const i = document.createElement("i"); i.textContent = ch; $(".goal-word").append(i); return i; });
  const hidden = goal.letters.map((l, i) => (l.blank ? i : -1)).filter((i) => i >= 0);
  function renderGoal(t) {
    if (!show(el.goal, t >= goal.start && t < goal.end)) return;
    const u = t - goal.start;
    put(el.goal, window01(t, goal.start + 0.3, goal.end, 0.6, 0.8));
    slots.forEach((n, i) => {
      const h = hidden.indexOf(i);
      const at = h < 0 ? 0 : goal.reveal[h];
      const k = h < 0 ? 1 : outExpo(clamp((u - at) / 0.35));
      n.style.setProperty("--k", k);
      n.style.setProperty("--s", calm ? 1 : 1.8 - 0.8 * k);
      n.classList.toggle("found", h >= 0);
    });
  }

  // The final's two sides, and the wheel between them with one slice against all the others.
  const final = script.act("final"), versus = final?.versus;
  const vHead = $(".versus-head"), vOver = $(".versus-over"), vDisc = $(".versus-wheel"), vPie = $(".versus-wheel svg"), vSides = [$(".versus-one"), $(".versus-rest")];
  if (versus) {
    vOver.textContent = versus.over;
    $(".versus-title").textContent = versus.title;
    $(".versus-against").textContent = versus.against;
    [versus.one, versus.rest].forEach(([name, names, chance], i) => {
      vSides[i].querySelector(".versus-name").textContent = name;
      vSides[i].querySelector(".versus-names").textContent = names;
      vSides[i].querySelector("b").textContent = chance;
      vSides[i].querySelector(".versus-chance span").textContent = versus.label;
    });
    const step = (Math.PI * 2) / versus.wheel, at = (a, r) => `${(-Math.cos(a) * r).toFixed(2)} ${(-Math.sin(a) * r).toFixed(2)}`; // slice 0 points left, at the one it belongs to
    vPie.innerHTML = Array.from({ length: versus.wheel }, (_, i) => `<path class="${i ? `slice-${i % 2}` : "slice-one"}" d="M0 0L${at((i - 0.5) * step, i ? 96 : 104)}A${i ? 96 : 104} ${i ? 96 : 104} 0 0 1 ${at((i + 0.5) * step, i ? 96 : 104)}Z"/>`).join("");
  }
  function renderVersus(t) {
    if (!versus || !show(el.versus, t >= final.start && t < final.start + versus.end)) return;
    const u = t - final.start, upright = innerWidth <= innerHeight;
    put(el.versus, window01(u, 0.2, versus.end, 0.15, 0.35));
    // The title starts big in the middle, then makes room.
    const up = inOut(prog(u, 1.2, 1.9)), land = outExpo(clamp((u - 0.2) / 0.6));
    put(vHead, land, `translateY(${(1 - up) * (upright ? 30 : 27)}vh) scale(${(1 + (1 - up) * (upright ? 0.04 : 0.9)) * (1.15 - 0.15 * land)})`);
    vSides.forEach((side, i) => {
      const k = outExpo(clamp((u - versus.sides[i]) / 0.55));
      put(side, k, upright ? `translateY(${(1 - k) * (i ? 40 : -40)}%)` : `translateX(${(1 - k) * (i ? 40 : -40)}%)`);
    });
    const spin = outCubic(prog(u, 1.7, 3.6)), k = outExpo(clamp((u - 1.7) / 0.6));
    put(vDisc, k, `scale(${0.6 + 0.4 * k})`);
    vPie.style.transform = calm ? "none" : `rotate(${(upright ? 90 : 0) - (1 - spin) * 540}deg)`;
  }

  const table = script.act("table");
  const flaps = createFlapboard(el.board, table, fit);
  function renderTable(t) {
    const first = table.start + table.pages[0].start;
    if (!show(el.board, t >= first && t < table.end)) return;
    flaps(t - table.start);
    put(el.board, window01(t, first, table.end, 0.4, 0.6));
  }

  function render(t) {
    if (show(el.title, t >= open.title && t < open.titleEnd)) {
      const a = t - open.title;
      const out = smooth(t, open.titleEnd - 0.5, open.titleEnd);
      rows.forEach((letters, r) => letters.forEach((n, i) => {
        const k = outExpo(clamp((a - r * 0.1 - i * 0.028) / 0.7));
        put(n, k, `translateY(${(1 - k) * (r ? 70 : -70)}%) scale(${1 + (1 - k) * 0.6})`);
      }));
      const s = smooth(a, 1.2, 1.8);
      put(season, s, `translateY(${(1 - s) * 40}%)`);
      put(el.title, 1 - out, `scale(${1 + a * 0.012 + out * 0.25})`);
    }

    const slot = lineup.find((p) => t >= p.start && t < p.end);
    if (show(el.player, !!slot)) {
      if (pName.textContent !== slot.name) pName.textContent = slot.name;
      if (pLine.textContent !== slot.line) { pLine.textContent = slot.line; fit(pLine); fit(pName); }
      const a = t - slot.start;
      const k = outExpo(clamp(a / 0.55));
      pName.style.clipPath = `inset(-80% ${100 - k * 130}% -80% -30%)`;
      put(pName, 1, `translateX(${(1 - k) * -7 + a * 0.5}%)`);
      const at = slot.last ? 1.5 : 0.16;
      const l = outCubic(prog(a, at, at + 0.3));
      put(pLine, l, `translateX(${(1 - l) * -3}%)`);
      put(el.player, slot.last ? 1 - smooth(t, slot.end - 0.8, slot.end - 0.1) : 1);
    }

    if (show(el.card, t >= M.card && t < M.arena + 0.4)) {
      const a = t - M.card;
      put(el.card, window01(t, M.card + 0.2, M.arena + 0.4, 0.5, 0.6), `scale(${1 + a * 0.012})`);
      $(".card-sub").style.opacity = smooth(a, 1.1, 1.6);
    }

    if (show(el.slam, t >= M.regulation && t < M.oops + 0.3)) {
      const a = t - M.regulation;
      put(el.slam, window01(t, M.regulation + 0.1, M.oops + 0.3, 0.9, 0.3), `scale(${0.97 + a * 0.01})`);
    }

    if (show(el.verdict, t >= M.verdict && t < M.tomorrow)) {
      const a = t - M.verdict;
      put(el.verdict, window01(t, M.verdict, M.tomorrow, 0.5, 0.6), `scale(${1 + a * 0.004})`);
      $(".verdict-bars").style.opacity = smooth(a, 1.6, 2);
      game.style.transform = daily.style.transform = `scaleX(${inOut(prog(a, 1.9, 3.5))})`;
      over.style.transform = `scaleX(${outCubic(prog(a, 4.1, 4.9))})`;
    }
    if (show(el.tomorrow, t >= M.tomorrow && t < M.next)) put(el.tomorrow, window01(t, M.tomorrow + 0.1, M.next - 0.1, 0.6, 0.4));
    if (show(el.next, !!copy.next && t >= M.next && t < M.clockEnd)) {
      const a = t - M.next;
      put(el.next, 1 - smooth(t, M.clockEnd - 0.8, M.clockEnd - 0.1));
      $(".next-date").style.opacity = smooth(a, 0.1, 0.6);
      const k = outExpo(clamp((a - 1.3) / 0.4));
      put($(".next-time"), a > 1.3 ? k : 0, `scale(${1.5 - 0.5 * k + a * 0.006})`);
    }
    const end = script.act("end");
    if (el.end.hidden !== t < end.start) el.end.scrollTop = 0;
    if (show(el.end, t >= end.start)) el.end.style.opacity = smooth(t, end.start + 0.2, end.start + 1.2);

    renderPlate(t);
    renderCinema(t);
    renderGoal(t);
    renderTable(t);
    renderVersus(t);

    const line = captions.find(([a, b]) => t >= a && t < b);
    const text = line ? line[2] : "";
    if (text !== caption) { caption = text; el.caption.textContent = text; }
    if (line) el.caption.style.opacity = window01(t, line[0], line[1], 0.22, 0.25);

    // Letterbox closes in once the game refuses to end.
    const k = smooth(t, M.oops + 0.5, M.oops + 3) * (1 - smooth(t, M.verdict - 0.4, M.verdict));
    bars.forEach((b) => b.style.setProperty("--k", k.toFixed(4)));
  }
  // After a change of window size every visible text is measured again.
  const refit = () => { plate = null; document.querySelectorAll(".layer:not([hidden]) [data-fit]").forEach(fit); if (!el.player.hidden) [pLine, pName].forEach(fit); };
  return { render, refit };
}

let words = null; // texts.txt, once it has loaded

async function boot() {
  const T = (words = await loadTexts());
  document.title = T("page.title");
  for (const node of document.querySelectorAll("[data-text]")) node.textContent = T(node.dataset.text);
  const season = await loadSeason();
  // Without its notes the film still plays, just without the march.
  const music = await loadMusic().catch((error) => { console.error(error); return null; });
  for (const { line, word } of music?.problems.slice(0, 4) ?? []) {
    const note = document.createElement("span");
    note.textContent = `music.txt, linia ${line}: nie rozumiem „${word}”`;
    $("#gateNote").append(document.createElement("br"), note);
  }
  const script = buildScript(season, T);
  const letters = season.players.map((p) => p.name).join("") + T.letters() + "0123456789";
  await Promise.race([
    document.fonts.load('900 100px "Sofia Sans Extra Condensed"', letters + letters.toUpperCase()),
    new Promise((r) => setTimeout(r, 4000))
  ]);

  await door?.hold;
  const stage = createStage($("#stage"), script, { calm });
  const titles = createTitles(script, T);
  const share = createShare({ button: $("#share"), preview: $("#shared"), shelves: $("#shelves") }, script, T);
  let drift = 0; // seconds spent waiting, so the room stays alive while the film stands still
  const draw = (t) => { stage.render(t, drift); titles.render(t); share.update(t); };

  let t = clamp(Number(params.get("t")) || 0, 0, script.total);
  let playing = false, started = false, muted = false;
  let auto = remembered() !== "off", waiting = false, clickedAt = 0;
  let audio = null, score = null, next = 0, last = 0;
  let slow = 0, frames = 0, struggling = 0;

  // Compile every scene's shaders before the curtain, so the first cut doesn't stutter.
  for (const at of [script.open.ignite + 1, script.lineupStart + 0.5, script.marks.regulation + 1, ...script.acts.map((a) => a.start + Math.min(8, (a.end - a.start) * 0.6))]) stage.render(at);
  stage.warm();
  const { open, marks } = script;
  const tuned = stage.tune([open.ignite + 2, script.lineupStart + 1.2, marks.regulation + 1.2, script.act("rafters").start + 8, script.act("gala").start + 5]);
  draw(t);

  const seek = $("#seek"), play = $("#play"), mute = $("#mute");

  function syncAudio() {
    if (!score) return;
    score.reset();
    next = score.cues.findIndex((c) => c.t >= t - 0.001);
    if (next < 0) next = score.cues.length;
  }
  function setPlaying(on) {
    if (on && t >= script.total) go(0);
    playing = on;
    document.body.classList.toggle("paused", !on);
    document.body.classList.toggle("playing", on);
    play.setAttribute("aria-label", on ? "Pauza" : "Odtwórz");
    if (audio) on ? audio.resume() : audio.suspend();
    if (on) { last = performance.now(); requestAnimationFrame(frame); }
  }
  const setWaiting = (on) => { if (on !== waiting) score?.hush(on); waiting = on; document.body.classList.toggle("waiting", on); };
  function go(to) {
    t = clamp(to, 0, script.total);
    drift = 0;
    setWaiting(false);
    syncAudio();
    draw(t);
    seek.value = (t / script.total) * 1000;
  }
  // The arrows stop at every scene, at every player of the line-up and at every trophy.
  const chapters = script.acts.flatMap((a) => (a.chapters ?? []).map((u) => a.start + u));
  const starts = [...[...script.steps, ...script.lineup].map((s) => s.start), ...chapters].sort((x, y) => x - y);
  function jump(dir) {
    go(dir > 0 ? starts.find((x) => x > t + 0.1) ?? script.act("end").start : [...starts].reverse().find((x) => x < t - 1.5) ?? 0);
    if (!playing) setPlaying(true);
  }
  const carryOn = () => { setWaiting(false); t += 0.001; };
  // Space, a click or a tap: pause and play. A film that is waiting (Auto is off) already stands still, so it carries on.
  function toggle() {
    if (playing && !waiting) return setPlaying(false);
    if (t >= script.total) return; // only its buttons start the film over
    if (!playing) setPlaying(true);
    if (waiting) carryOn();
  }
  // Right arrow, the next button or a presenter remote: on to the next step.
  function forward() {
    if (playing && waiting) carryOn();
    else if (t < script.act("end").start) jump(1);
  }
  // The film plays through by itself, unless this viewer once switched that off.
  function setAuto(on) {
    auto = on;
    try { localStorage.setItem("wrapped-auto", on ? "on" : "off"); } catch {}
    document.body.classList.toggle("auto", on);
    $("#auto").setAttribute("aria-pressed", on);
    if (on && waiting) carryOn();
  }

  function frame(now) {
    if (!playing) return;
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(raw, 0.1);
    if (waiting) drift += dt;
    else {
      const to = Math.min(script.total, t + dt);
      const stop = auto ? null : script.steps.find((s) => t < s.hold && to >= s.hold);
      t = stop ? stop.hold : to;
      if (stop) setWaiting(true);
    }
    if (score) {
      while (next < score.cues.length && score.cues[next].t <= t) {
        const c = score.cues[next++];
        if (t - c.t < 0.2) c.fn(audio.currentTime + 0.005);
      }
    }
    draw(t);
    seek.value = (t / script.total) * 1000;

    // If the machine can't keep up for a few seconds, trade resolution for smoothness.
    if (raw < 0.25) { frames++; slow += raw; }
    if (frames >= 60) {
      struggling = slow / frames > 1 / 48 ? struggling + 1 : 0;
      if (struggling === 2) { stage.lowerQuality(); struggling = 0; }
      frames = slow = 0;
    }

    if (t >= script.total) setPlaying(false);
    else requestAnimationFrame(frame);
  }

  // Through the front door into the film, or straight to the cards at the end of it.
  function enter(straight) {
    if (started) return;
    started = true;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) { audio = new Ctx(); score = createScore(audio, script, music); syncAudio(); }
    $("#gate").classList.add("open");
    $("#controls").hidden = false;
    document.activeElement?.blur();
    if (straight) {
      replay.textContent = T("end.button.first");
      go(script.total);
      setPlaying(false);
      $("#end").scrollTop = $("#shelves").offsetTop;
    } else setPlaying(true);
    wake();
  }

  const enterButton = $("#enter");
  enterButton.textContent = T("gate.button");
  enterButton.disabled = false;
  enterButton.addEventListener("click", () => enter(false));
  const straight = $("#straight"), replay = $("#replay");
  straight.hidden = false;
  straight.addEventListener("click", () => enter(true));
  // How long the film is, next to the one thing everybody here can compare it with.
  const minutes = Math.round(script.total / 60), average = script.dailies.reduce((a, r) => a + r.sec, 0) / script.dailies.length;
  $("#gateLength").textContent = T(script.total < average ? "gate.length" : "gate.length.long", { length: `${minutes} ${plural(minutes, "minuta", "minuty", "minut")}`, average: formatTime(average) });
  door?.dispatchEvent(new Event("filmready"));
  if (door) enterButton.focus({ preventScroll: true });
  replay.addEventListener("click", () => { replay.textContent = T("end.button"); go(0); if (!playing) setPlaying(true); });
  play.addEventListener("click", () => setPlaying(!playing));
  $("#prev").addEventListener("click", () => jump(-1));
  $("#skip").addEventListener("click", forward);
  $("#auto").addEventListener("click", () => setAuto(!auto));
  setAuto(auto);
  addEventListener("click", (e) => {
    if (!started || e.target.closest("a, button, input, .controls, .gate, .shelves")) return;
    const now = performance.now();
    if (now - clickedAt < 250) return; // a double click is one click
    clickedAt = now;
    toggle();
  });
  seek.addEventListener("input", () => go((seek.value / 1000) * script.total));
  function toggleMute() {
    muted = !muted;
    document.body.classList.toggle("muted", muted);
    mute.setAttribute("aria-label", muted ? "Włącz dźwięk" : "Wycisz");
    if (score) score.master.gain.setTargetAtTime(muted ? 0 : VOLUME, audio.currentTime, 0.02);
  }
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
  mute.addEventListener("click", toggleMute);
  $("#full").addEventListener("click", toggleFull);

  // The gallery under the last screen scrolls like any page. Over it the film's controls step aside.
  const endScreen = $("#end"), atEnd = () => !endScreen.hidden;
  const toCards = () => endScreen.scrollTo({ top: $("#shelves").offsetTop, behavior: calm ? "auto" : "smooth" });
  endScreen.addEventListener("scroll", () => document.body.classList.toggle("browsing", endScreen.scrollTop > 40), { passive: true });
  $("#toCards").addEventListener("click", toCards);

  addEventListener("keydown", (e) => {
    if (!started || e.metaKey || e.ctrlKey || e.altKey) return;
    if (atEnd() && !e.target.closest?.(".controls")) {
      if (endScreen.scrollTop > 40) return wake(); // the keys belong to the page now
      if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); return toCards(); }
    }
    if (e.key === " " && !e.target.closest?.("button")) { e.preventDefault(); if (!e.repeat) toggle(); }
    else if (e.key === "PageDown" || (e.key === "ArrowRight" && e.target !== seek)) { e.preventDefault(); if (!e.repeat) forward(); }
    else if (e.key === "PageUp" || (e.key === "ArrowLeft" && e.target !== seek)) { e.preventDefault(); if (!e.repeat) jump(-1); }
    else if (e.key === "p") setPlaying(!playing);
    else if (e.key === "a") setAuto(!auto);
    else if (e.key === "m") toggleMute();
    else if (e.key === "f") toggleFull();
    wake();
  });

  // A clicked button lets go of the keyboard: otherwise the controls stay open, and Space presses the button instead of pausing the film.
  for (const done of ["click", "change", "pointerup"]) $("#controls").addEventListener(done, (e) => {
    const at = document.activeElement;
    if ((e.type !== "click" || e.detail) && at?.closest("#controls") && !at.matches(":focus-visible")) at.blur();
    wake();
  });

  let idle;
  function wake() {
    document.body.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.add("idle"), 2200);
  }
  addEventListener("pointermove", wake);
  addEventListener("pointerdown", wake);
  addEventListener("resize", () => { stage.resize(); draw(t); titles.refit(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && playing) setPlaying(false); });

  window.film = { script, go, stage, tuned, forward, stop: () => setPlaying(false), get t() { return t; }, get waiting() { return waiting; }, get playing() { return playing; } };
}

// Back to the wheel: the frame's door closes; a film opened on its own just follows the link.
function leave(event) {
  if (!door) return;
  event.preventDefault();
  if (document.fullscreenElement) document.exitFullscreen();
  door.dispatchEvent(new Event("filmclose"));
}
$("#back").addEventListener("click", leave);
addEventListener("keydown", (event) => { if (event.key === "Escape") leave(event); });

boot().catch((error) => {
  console.error(error);
  door?.dispatchEvent(new Event("filmready"));
  $("#enter").hidden = true;
  $(".gate-title").textContent = words?.("error.title") ?? "Hala zamknięta";
  $("#gateNote").textContent = words?.("error.note") ?? "Nie udało się wczytać filmu. Odśwież stronę i sprawdź połączenie z internetem.";
});
