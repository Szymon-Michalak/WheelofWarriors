// Copies the share cards: onto the clipboard, into the phone's share menu, or, where neither is allowed, into the downloads.
// There is a button on every stopped screen, and a gallery with all of them under the last one.
import { drawCard } from "./cards.js";
import { formatTime } from "./util.js";

const toBlob = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("No picture"))), "image/png"));
const fileName = (name) => `wrapped-${name.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-")}.png`;
function save(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const copyTo = (canvas, small) => small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);

export function createShare({ button, preview, shelves }, script, T) {
  const label = button.querySelector("span");
  const ctx = { T, formatTime, rows: script.dailies, year: script.copy.year, name: T("share.name") };
  const phone = matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] });
  const idle = T(phone ? "share.phone" : "share.copy");
  let card = null, key = "", timer = 0, busy = false;
  label.textContent = idle;

  /** Hands a card over. Says what became of it, or nothing where the phone's own menu already did. */
  async function deliver(card) {
    if (busy) return null;
    busy = true;
    const name = fileName(card.name), drawn = drawCard(card, ctx), picture = drawn.then(toBlob);
    picture.catch(() => {}); // reported below
    try {
      if (phone) {
        await navigator.share({ files: [new File([await picture], name, { type: "image/png" })] });
        return null;
      }
      let text = "share.copied";
      // Safari only allows this when it gets the promise right away, within the click.
      try { await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]); }
      catch { save(await picture, name); text = "share.saved"; }
      return { text: T(text), canvas: await drawn };
    } catch (error) {
      if (error.name === "AbortError") return null; // the share menu was closed again
      console.error(error);
      return { text: T("share.failed") };
    } finally { busy = false; }
  }

  // ---- The button on a stopped screen ----
  function rest() {
    clearTimeout(timer);
    label.textContent = idle;
    button.classList.remove("done");
    preview.classList.remove("on");
  }
  // Called with every picture of the film, so it only does something when the screen changes.
  function update(t) {
    const now = script.cardAt(t), id = now ? now.kind + (now.index ?? "") : "";
    if (id === key) return;
    key = id; card = now;
    button.hidden = !card;
    rest();
  }
  button.addEventListener("click", async (e) => {
    if (e.detail) button.blur(); // so that Space goes on pausing the film
    const mine = key, done = card && (await deliver(card));
    if (!done || key !== mine) return;
    clearTimeout(timer);
    label.textContent = done.text;
    button.classList.add("done");
    if (done.canvas) { copyTo(done.canvas, preview); preview.classList.add("on"); }
    timer = setTimeout(rest, 4000);
  });

  // ---- The gallery ----
  const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text) n.textContent = text; return n; };
  const cards = new Map();
  // A card is drawn when it comes near the screen. One at a time, so scrolling stays smooth.
  let queue = Promise.resolve();
  const near = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      queue = queue.then(() => drawCard(cards.get(target), ctx)).then((big) => { copyTo(big, target.firstChild); target.classList.add("drawn"); })
        .catch(console.error).then(() => new Promise(requestAnimationFrame));
    }
  }, { root: shelves.parentNode, rootMargin: "500px" });

  shelves.append(el("p", "shelves-hint", T(phone ? "cards.hint.phone" : "cards.hint")));
  for (const shelf of script.shelves) {
    const section = el("section", "shelf"), head = el("div", "shelf-head"), row = el("div", "shelf-row");
    const arrows = [-1, 1].map((dir) => {
      const b = el("button", "shelf-arrow");
      b.type = "button"; b.tabIndex = -1; b.setAttribute("aria-hidden", "true");
      b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${dir < 0 ? "M15 4l-8 8 8 8" : "M9 4l8 8-8 8"}" /></svg>`;
      b.addEventListener("click", () => row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: "smooth" }));
      return b;
    });
    const ends = () => {
      arrows[0].disabled = row.scrollLeft < 8;
      arrows[1].disabled = row.scrollLeft > row.scrollWidth - row.clientWidth - 8;
      section.classList.toggle("fits", row.scrollWidth <= row.clientWidth + 8);
    };
    row.addEventListener("scroll", ends, { passive: true });
    new ResizeObserver(ends).observe(row);
    head.append(el("h2", "shelf-title", shelf.title), ...arrows);
    for (const one of shelf.cards) {
      const tile = el("button", "tile"), small = document.createElement("canvas"), says = el("span", "tile-says", idle);
      tile.type = "button";
      tile.setAttribute("aria-label", `${idle}: ${one.over && one.kind === "prize" ? `${one.over}, ` : ""}${one.name}`);
      small.width = 540; small.height = 675;
      tile.append(small, says);
      let back = 0;
      tile.addEventListener("click", async () => {
        const done = await deliver(one);
        if (!done) return;
        says.textContent = done.text;
        tile.classList.add("done");
        clearTimeout(back);
        back = setTimeout(() => { tile.classList.remove("done"); says.textContent = idle; }, 2500);
      });
      cards.set(tile, one);
      near.observe(tile);
      row.append(tile);
    }
    section.append(head, row);
    shelves.append(section);
  }
  return { update };
}
