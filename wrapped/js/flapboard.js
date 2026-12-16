// The leaderboard: a split-flap departure board. Every flap is a pure function of time.
import { rng } from "./util.js";

const GLYPHS = "ABCDEFGHIJKLMNOPRSTUWYZĄĆĘŁÓŚŻ0123456789";
const TICK = 0.075; // seconds per flap
const FOLDS = [0.35, 0.75, 1]; // a flap falls in three steps, which is all the eye gets at this speed

// Rows are [text, class] chunks; spaces between chunks are gaps in the board, not flaps.
function buildPage(page) {
  const root = document.createElement("div");
  root.className = `flaps flaps-${page.kind}`;
  const cells = [];
  const rand = rng(page.title.length * 31 + page.rows.length);
  const blocks = page.columns ? [page.rows.slice(0, Math.ceil(page.rows.length / 2)), page.rows.slice(Math.ceil(page.rows.length / 2))] : [page.rows];
  // The page sizes itself from its number of rows: side by side on a wide screen, stacked on a phone.
  root.style.setProperty("--rows", Math.max(...blocks.map((b) => b.length)));
  root.style.setProperty("--rows-stacked", page.rows.length);
  let index = 0;
  for (const rows of blocks) {
    const block = document.createElement("div");
    block.className = "flaps-block";
    for (const row of rows) {
      const line = document.createElement("div");
      line.className = index === 0 ? "flaps-row flaps-first" : "flaps-row";
      // Last place settles first, the leader last.
      const from = 0.25 + (page.rows.length - 1 - index) * (2.6 / page.rows.length);
      for (const [text, kind] of row) {
        const group = document.createElement("span");
        group.className = `flaps-${kind}`;
        for (const ch of text) {
          const cell = document.createElement("i");
          group.append(cell);
          cells.push({ cell, ch: ch === " " ? "" : ch, from: rand() * 0.2, stop: from + 0.5 + rand() * 0.7, seed: Math.floor(rand() * 1000), shown: null });
        }
        line.append(group);
      }
      block.append(line);
      index++;
    }
    root.append(block);
  }
  return { ...page, root, cells };
}

export function createFlapboard(el, act, fit) {
  const title = el.querySelector(".board-title");
  const holder = el.querySelector(".board-flaps");
  const pages = act.pages.map(buildPage);
  for (const p of pages) holder.append(p.root);
  holder.setAttribute("aria-label", pages.map((p) => `${p.title}: ${p.rows.map((r) => r.map(([s]) => s.trim()).join(" ")).join(", ")}`).join(". "));
  let current = null;

  return function render(u) {
    const page = pages.find((p) => u >= p.start && u < p.end);
    if (!page) return false;
    if (page !== current) {
      for (const p of pages) p.root.hidden = p !== page;
      title.textContent = page.title;
      fit(title);
      current = page;
    }
    const a = u - page.start;
    for (const c of page.cells) {
      let ch = "", fold = 1;
      if (a >= c.stop) ch = c.ch;
      else if (a >= c.from) {
        const n = Math.floor((a - c.from) / TICK);
        ch = GLYPHS[(c.seed + n * 7) % GLYPHS.length];
        fold = FOLDS[Math.floor(((a - c.from) / TICK - n) * 3)] ?? 1;
      }
      if (ch !== c.shown) c.cell.textContent = c.shown = ch;
      if (fold !== c.fold) c.cell.style.setProperty("--f", (c.fold = fold));
    }
    return true;
  };
}
