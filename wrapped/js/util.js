export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const smooth = (t, a, b) => {
  const k = prog(t, a, b);
  return k * k * (3 - 2 * k);
};
export const outExpo = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
export const outCubic = (k) => 1 - Math.pow(1 - k, 3);
export const inCubic = (k) => k * k * k;
export const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/** 0 → 1 → 0 envelope: fades in from `a`, out by `b`. */
export const window01 = (t, a, b, fadeIn = 0.4, fadeOut = 0.4) =>
  Math.min(smooth(t, a, a + fadeIn), 1 - smooth(t, b - fadeOut, b));

/** Piecewise-linear lookup through [[time, value], ...]. */
export function keyed(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t < keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      return lerp(v0, v1, (t - t0) / (t1 - t0));
    }
  }
  return keys[keys.length - 1][1];
}

/** Like `keyed`, but through [[time, value, speed], ...]: the speed itself never jumps. */
export function flowing(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  const i = keys.findIndex((k) => t < k[0]);
  if (i < 0) return keys[keys.length - 1][1];
  const [t0, v0, s0] = keys[i - 1], [t1, v1, s1] = keys[i];
  const d = t1 - t0, k = (t - t0) / d, r = 1 - k;
  return v0 * (1 + 2 * k) * r * r + s0 * d * k * r * r + v1 * k * k * (3 - 2 * k) - s1 * d * k * k * r;
}

/** Small seeded random generator, so every playback looks identical. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export const formatTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

export function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10;
  const h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}
