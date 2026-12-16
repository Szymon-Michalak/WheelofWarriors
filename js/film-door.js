// The film opens on this page: the button grows until it fills the screen, its wheel flies to the middle and spins
// while the film loads behind it, and then we go through the wheel. Closing runs the same way back.
// While the film is being built nothing but transforms and opacity moves, so the wheel keeps turning smoothly.

const FLY = "cubic-bezier(0.7, 0, 0.2, 1)";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createFilmDoor({ button, page }) {
  const url = button.href;
  const home = location.href;
  const small = button.querySelector(".wrapped-wheel");
  const disc = small.querySelector(".wrapped-disc");
  let wheel = null; // the big wheel's canvas, which the flying one copies
  let film = null; // { frame, ready, start }
  let door = null;
  let turn = 0; // raised by every opening and closing, so an interrupted one knows it is over

  // The button shows the wheel as it is right now: one slice per person still on it.
  function copyWheel(canvas, drawSmall) {
    wheel = canvas;
    disc.width = disc.height = Math.round(Math.max(disc.offsetWidth, 60) * (window.devicePixelRatio || 1));
    drawSmall(disc);
  }

  // Fetches the film out of sight. It waits with the heavy part until start() is called.
  function prepare() {
    if (film) return film;
    const frame = document.createElement("iframe");
    frame.className = "film-frame";
    frame.title = "Daily Warriors Wrapped";
    frame.allow = "autoplay; fullscreen; clipboard-write; web-share";
    frame.tabIndex = -1;
    frame.src = url;
    film = { frame };
    frame.hold = new Promise((resolve) => (film.start = resolve));
    film.ready = new Promise((resolve) => frame.addEventListener("filmready", resolve, { once: true }));
    frame.addEventListener("filmclose", () => (history.state?.film ? history.back() : close()));
    document.body.append(frame);
    return film;
  }

  function buildDoor() {
    const node = document.createElement("div");
    node.className = "door";
    node.setAttribute("aria-hidden", "true");
    node.innerHTML = '<div class="door-edge"></div><div class="door-night"></div><div class="door-lights"></div><div class="door-wheel"><canvas class="door-disc"></canvas><span class="pointer"></span></div>';
    const copy = node.querySelector(".door-disc");
    if (wheel) {
      copy.width = copy.height = wheel.width;
      copy.getContext("2d").drawImage(wheel, 0, 0);
    }
    const name = button.querySelector(".wrapped-name").cloneNode(true);
    name.classList.add("door-name");
    node.append(name);
    document.body.append(node);
    return node;
  }

  function move(selector, frames, duration, easing = "ease", delay = 0) {
    const ms = calm() ? Math.min(duration, 1) : duration;
    return door.querySelector(selector).animate(frames, { duration: ms, delay: calm() ? 0 : delay, easing, fill: "both" }).finished.catch(() => {});
  }
  const fade = (from, to, duration) => door.animate([{ opacity: from }, { opacity: to }], { duration, fill: "both" }).finished.catch(() => {});

  // Where the button is on the screen, as transforms of the full-size pieces.
  function places() {
    const b = button.getBoundingClientRect(), s = small.getBoundingClientRect();
    const big = door.querySelector(".door-wheel").offsetWidth;
    const name = door.querySelector(".door-name"), n = button.querySelector(".wrapped-name").getBoundingClientRect();
    Object.assign(name.style, { left: `${n.left}px`, top: `${n.top}px`, fontSize: getComputedStyle(button).fontSize });
    const round = parseFloat(getComputedStyle(button).borderRadius), edge = round / 8;
    const inset = (by) => `inset(${b.top + by}px ${innerWidth - b.right + by}px ${innerHeight - b.bottom + by}px ${b.left + by}px round ${round - by}px)`;
    const x = s.left + s.width / 2 - innerWidth / 2, y = s.top + s.height / 2 - innerHeight / 2;
    return {
      night: inset(edge),
      edge: inset(0),
      wheel: `translate(${x}px, ${y}px) scale(${s.width / big})`
    };
  }

  const THROUGH = "scale(7)", FULL = "inset(0px 0px 0px 0px round 0px)";

  async function open() {
    if (door || document.body.classList.contains("film-open")) return;
    const mine = ++turn;
    const { frame, ready, start } = prepare();
    document.body.classList.add("film-open");
    page.inert = true;
    door = buildDoor();
    const at = places();
    if (calm()) await fade(0, 1, 250);
    else {
      button.classList.add("gone");
      move(".door-lights", [{ opacity: 0 }, { opacity: 1 }], 700, "ease", 400);
      move(".door-wheel", [{ transform: at.wheel }, { transform: "none" }], 950, FLY);
      move(".door-name", [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(1.5)" }], 450, "ease-in");
      move(".door-edge", [{ clipPath: at.edge }, { clipPath: FULL }], 850, FLY);
      await move(".door-night", [{ clipPath: at.night }, { clipPath: FULL }], 850, FLY);
      door.querySelector(".door-edge").hidden = true;
      await wait(120);
    }
    if (mine !== turn) return;
    page.classList.add("away");
    start();
    // The film's own opening screen explains itself if loading takes very long.
    await Promise.race([Promise.all([ready, wait(calm() ? 0 : 350)]), wait(15000)]);
    if (mine !== turn) return;
    frame.classList.add("on");
    frame.tabIndex = 0;
    if (calm()) await fade(1, 0, 250);
    else {
      move(".door-lights", [{ opacity: 1 }, { opacity: 0 }], 400);
      move(".door-wheel", [{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.35 }, { transform: THROUGH, opacity: 0 }], 800, "cubic-bezier(0.6, 0, 0.9, 0.6)");
      await move(".door-night", [{ opacity: 1 }, { opacity: 0 }], 550, "ease", 250);
    }
    if (mine !== turn) return;
    door.remove();
    door = null;
    frame.contentWindow.focus();
  }

  async function close() {
    if (!document.body.classList.contains("film-open")) return;
    const mine = ++turn;
    const showing = film.frame.classList.contains("on");
    film.frame.contentWindow.film?.stop?.(); // until the film is built, "film" there is just an element
    door?.remove();
    door = buildDoor();
    door.querySelector(".door-edge").hidden = true;
    if (showing) {
      if (calm()) await fade(0, 1, 250);
      else {
        move(".door-wheel", [{ transform: THROUGH, opacity: 0 }, { transform: "none", opacity: 1 }], 600, "cubic-bezier(0.1, 0.6, 0.3, 1)");
        await move(".door-night", [{ opacity: 0 }, { opacity: 1 }], 350);
        await wait(250);
      }
    }
    if (mine !== turn) return;
    film.frame.remove();
    film = null;
    page.classList.remove("away");
    if (calm()) await fade(1, 0, 250);
    else {
      const at = places();
      move(".door-lights", [{ opacity: 1 }, { opacity: 0 }], 200);
      move(".door-wheel", [{ transform: "none" }, { transform: at.wheel }], 800, FLY);
      move(".door-name", [{ opacity: 0, transform: "scale(1.5)" }, { opacity: 1, transform: "none" }], 350, "ease-out", 480);
      door.querySelector(".door-edge").hidden = false;
      move(".door-edge", [{ clipPath: FULL }, { clipPath: at.edge }], 800, FLY);
      await move(".door-night", [{ clipPath: FULL }, { clipPath: at.night }], 800, FLY);
      button.classList.remove("gone");
      await fade(1, 0, 180);
    }
    if (mine !== turn) return;
    door.remove();
    door = null;
    page.inert = false;
    document.body.classList.remove("film-open");
    if (history.state?.film) open(); // Forward was pressed on the way out
    else button.focus({ preventScroll: true });
  }

  for (const sign of ["pointerenter", "touchstart"]) button.addEventListener(sign, prepare, { passive: true });
  button.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // a new tab, if that's what was asked for
    event.preventDefault();
    if (door || document.body.classList.contains("film-open")) return;
    history.pushState({ film: true }, "", url); // so Back leads to the wheel, and the address can be shared
    open();
  });
  addEventListener("popstate", (event) => (event.state?.film ? open() : close()));
  if (history.state?.film) history.replaceState(null, "", home);

  return { copyWheel };
}
