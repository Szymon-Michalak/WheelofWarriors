// Drawings made of light. Every comparison in the film is sketched with the same glowing line as the bridge.
import * as THREE from "three";
import { inOut, prog, smooth } from "./util.js";

export const GOLD = new THREE.Color("#fbbb24");
export const glow = (color, k) => new THREE.Color(color).multiplyScalar(k);

let dotTexture;
export function softDot() {
  if (dotTexture) return dotTexture;
  // Half-float, because 8-bit falloff shows rings when a glow fills the sky.
  const N = 128, data = new Uint16Array(N * N * 4), one = THREE.DataUtils.toHalfFloat(1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.min(1, Math.hypot(x - 63.5, y - 63.5) / 63);
    const i = (y * N + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = one;
    data[i + 3] = THREE.DataUtils.toHalfFloat(Math.pow(1 - r, 2.6));
  }
  dotTexture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  dotTexture.minFilter = dotTexture.magFilter = THREE.LinearFilter;
  dotTexture.needsUpdate = true;
  return dotTexture;
}

export const sprite = (color, k, size) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: glow(color, k), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size);
  return s;
};

class Circle extends THREE.Curve {
  constructor(r, at = [0, 0, 0], plane = "xy", from = 0, to = 1) {
    super();
    Object.assign(this, { r, at, plane, from, to });
  }
  getPoint(k, out = new THREE.Vector3()) {
    const a = (this.from + (this.to - this.from) * k) * Math.PI * 2;
    const u = Math.cos(a) * this.r, v = Math.sin(a) * this.r, [x, y, z] = this.at;
    return this.plane === "xy" ? out.set(x + u, y + v, z) : this.plane === "xz" ? out.set(x + u, y, z + v) : out.set(x, y + u, z + v);
  }
}
export const circle = (...args) => new Circle(...args);

/**
 * paths: [{ start, dur, r, pts | curve, smooth, color, k, steps, spark }]
 * `pts` are [x, y, z?]; two or more straight segments unless `smooth`.
 */
export function drawing(paths) {
  const group = new THREE.Group();
  const items = paths.map((p) => {
    let curve = p.curve;
    if (!curve) {
      const v = p.pts.map(([x, y, z = 0]) => new THREE.Vector3(x, y, z));
      if (v.length === 2) curve = new THREE.LineCurve3(v[0], v[1]);
      else if (p.smooth) curve = new THREE.CatmullRomCurve3(v, false, "centripetal");
      else { curve = new THREE.CurvePath(); for (let i = 1; i < v.length; i++) curve.add(new THREE.LineCurve3(v[i - 1], v[i])); }
    }
    const steps = p.steps ?? (p.pts?.length === 2 ? 24 : 64);
    const sides = p.sides ?? 8;
    const color = glow(p.color ?? GOLD, p.k ?? 1.3);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, steps, p.r, sides, false), mat);
    const spark = sprite("#ffe9b0", 5, p.spark ?? 1.1);
    group.add(mesh, spark);
    return { ...p, curve, steps, sides, mesh, mat, spark, base: color.clone() };
  });
  return {
    group, items,
    update(t, fade = 1, fadeItem) {
      for (const it of items) {
        const k = inOut(prog(t, it.start, it.start + it.dur));
        const n = Math.round(k * it.steps);
        const f = fadeItem ? fadeItem(it) : fade;
        it.mesh.visible = n > 0 && f > 0.001;
        it.mesh.geometry.setDrawRange(0, n * it.sides * 6);
        const heat = 1 + 2.5 * (1 - smooth(t, it.start + it.dur, it.start + it.dur + 1.2));
        it.mat.color.copy(it.base).multiplyScalar(heat * f);
        it.mat.opacity = f;
        it.spark.visible = k > 0 && k < 1 && f > 0.01;
        if (it.spark.visible) it.curve.getPoint(k, it.spark.position);
      }
    }
  };
}

/** Gives a list of strokes evenly staggered start times. */
export const stagger = (list, total, dur) => list.map((p, i) => ({ start: (i / list.length) * total, dur, r: 0.06, ...p }));

// ---------------------------------------------------------------- The drawings
export function voyager() {
  const d = drawing(stagger([
    { curve: circle(2.2, [0, 0, 1], "xy"), r: 0.07 },
    { curve: circle(1.3, [0, 0, 0.35], "xy"), r: 0.04 },
    { curve: circle(0.5, [0, 0, 0], "xy"), r: 0.05 },
    ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2; return { pts: [[Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0], [Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0.35], [Math.cos(a) * 2.2, Math.sin(a) * 2.2, 1]], smooth: true, r: 0.035 }; }),
    { pts: [[0, 1.2, 0.4], [0, 0, 2], [-1, -0.7, 0.4]], r: 0.03 },
    { pts: [[-0.7, -0.6, -0.4], [0.7, -0.6, -0.4], [0.7, 0.6, -0.4], [-0.7, 0.6, -0.4], [-0.7, -0.6, -0.4]], r: 0.05 },
    { pts: [[0.7, 0, -0.4], [9, 2.2, -1]], r: 0.045 },
    { pts: [[0.7, 0.3, -0.4], [5, 1.4, -0.6]], r: 0.03 },
    { pts: [[-0.7, 0, -0.4], [-4.4, -1.4, -0.6]], r: 0.07 },
    { pts: [[-3.2, -0.7, -0.5], [-4.6, -1.2, -0.6], [-4.4, -1.8, -0.6], [-3, -1.3, -0.5], [-3.2, -0.7, -0.5]], r: 0.04 },
    { pts: [[0.3, -0.6, -0.4], [2.6, -4.2, -0.6]], r: 0.03 },
    { pts: [[-0.3, -0.6, -0.4], [-0.6, -4.6, -0.6]], r: 0.03 }
  ], 2.4, 1.1));
  return d;
}

export function flyer() {
  const list = [];
  const wing = (y, r) => list.push({ pts: [[0.9, y, -6], [0.9, y, 6], [-0.9, y, 6], [-0.9, y, -6], [0.9, y, -6]], r, steps: 120 });
  wing(1.1, 0.07); wing(-0.7, 0.07);
  for (let z = -5; z <= 5; z += 1) for (const y of [1.1, -0.7]) list.push({ pts: [[0.9, y, z], [-0.9, y, z]], r: 0.03 });
  for (const z of [-6, -4, -2, 2, 4, 6]) for (const x of [0.8, -0.8]) list.push({ pts: [[x, -0.7, z], [x, 1.1, z]], r: 0.04 });
  for (const s of [-1, 1]) {
    list.push({ pts: [[0.8, -0.7, 2 * s], [0.8, 1.1, 4 * s]], r: 0.015 }, { pts: [[0.8, 1.1, 4 * s], [0.8, -0.7, 6 * s]], r: 0.015 }, { pts: [[0.8, 1.1, 2 * s], [0.8, -0.7, 4 * s]], r: 0.015 });
    list.push({ pts: [[0.9, 1.1, 0.8 * s], [3.8, 0.5, 0.7 * s]], r: 0.04 }, { pts: [[0.9, -0.7, 0.8 * s], [3.8, -0.1, 0.7 * s]], r: 0.04 });
    list.push({ pts: [[-0.9, 1.1, 0.5 * s], [-3.6, 0.8, 0.35 * s]], r: 0.03 }, { pts: [[-0.9, -0.7, 0.5 * s], [-3.6, -0.3, 0.35 * s]], r: 0.03 });
    list.push({ pts: [[-3.5, -0.6, 0.35 * s], [-3.5, 1.2, 0.35 * s], [-4.3, 1.2, 0.35 * s], [-4.3, -0.6, 0.35 * s], [-3.5, -0.6, 0.35 * s]], r: 0.04 });
    list.push({ pts: [[-1, -1.4, 0.9 * s], [3, -1.4, 0.9 * s], [4, -0.4, 0.8 * s]], r: 0.05 });
  }
  for (const y of [0.5, -0.1]) list.push({ pts: [[3.5, y, -2], [3.5, y, 2], [4.3, y, 2], [4.3, y, -2], [3.5, y, -2]], r: 0.05 });
  list.push({ pts: [[-0.9, -0.45, 0.4], [0.6, -0.4, 0.4], [1, -0.2, 0.4]], r: 0.12, k: 1.7 });
  const d = drawing(stagger(list, 2.4, 0.9).map((p) => ({ ...p, spark: 0.5 })));
  const props = [-2, 2].map((z) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.2, 0.14), new THREE.MeshBasicMaterial({ color: glow(GOLD, 1.6) }));
    p.position.set(-1.2, 0.2, z);
    d.group.add(p);
    return p;
  });
  return { ...d, props };
}

export function rocket() {
  const profile = [[0, 6.4], [0.45, 5.2], [0.8, 3.8], [0.95, 2.2], [0.95, -3.2], [0.75, -4]];
  const list = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    list.push({ pts: profile.map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r]), smooth: true, r: i % 2 ? 0.03 : 0.055 });
  }
  for (const [y, r] of [[3.8, 0.8], [2.2, 0.95], [-0.4, 0.95], [-3.2, 0.95], [-4, 0.75]]) list.push({ curve: circle(r, [0, y, 0], "xz"), r: 0.05 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4, c = Math.cos(a), s = Math.sin(a);
    list.push({ pts: [[c * 0.95, -1.6, s * 0.95], [c * 2.1, -3.9, s * 2.1], [c * 2.1, -4.7, s * 2.1], [c * 0.8, -3.8, s * 0.8]], r: 0.06 });
  }
  return drawing(stagger(list, 1.6, 1.1).map((p) => ({ ...p, spark: 0.6 })));
}

export function caravel() {
  const list = [
    { pts: [[-4.6, 1.3], [-4, -0.5], [-2.2, -1.3], [1.6, -1.3], [3.6, -0.5], [5, 1.5]], smooth: true, r: 0.11 },
    { pts: [[-4.6, 1.3], [-2.7, 1.2], [-2.5, 0.4], [2.5, 0.4], [3, 1.3], [5, 1.5]], r: 0.08 },
    { pts: [[-4.3, 0.3], [-2, -0.5], [1.8, -0.5], [4, 0.4]], smooth: true, r: 0.04 },
    { pts: [[0.1, 0.4], [0.1, 7.4]], r: 0.09 }, { pts: [[-3, 1.2], [-3, 5.6]], r: 0.07 }, { pts: [[3, 1.2], [3, 5.8]], r: 0.07 },
    { pts: [[4.7, 1.3], [7, 2.8]], r: 0.06 },
    { pts: [[-1.8, 6.1, 0.1], [2, 6.1, 0.1]], r: 0.07 },
    { pts: [[2, 6.1], [2.6, 4.2, 0.6], [1.9, 2]], smooth: true, r: 0.05 },
    { pts: [[-1.8, 6.1], [-1.2, 4.2, 0.6], [-1.9, 2]], smooth: true, r: 0.05 },
    { pts: [[-1.9, 2], [0, 2.4, 0.4], [1.9, 2]], smooth: true, r: 0.05 },
    { pts: [[0.35, 5.5, 0.4], [0.35, 2.8, 0.5]], r: 0.1, color: "#ff3d22", k: 1.5 },
    { pts: [[-0.8, 4.3, 0.5], [1.5, 4.3, 0.5]], r: 0.1, color: "#ff3d22", k: 1.5 },
    { pts: [[2, 5, 0.1], [4.2, 5, 0.1]], r: 0.05 },
    { pts: [[4.2, 5], [4.6, 3.8, 0.4], [4.1, 2.3]], smooth: true, r: 0.04 },
    { pts: [[2, 5], [2.4, 3.8, 0.4], [1.95, 2.3]], smooth: true, r: 0.04 },
    { pts: [[1.95, 2.3], [3, 2.55, 0.3], [4.1, 2.3]], smooth: true, r: 0.04 },
    { pts: [[-4.9, 1.9], [-1.9, 5.5], [-2.3, 1.9], [-4.9, 1.9]], r: 0.05 },
    { pts: [[0.1, 7.4], [-0.8, 7.2], [-1.6, 7.45], [-2.4, 7.2]], smooth: true, r: 0.05, color: "#ff3d22", k: 1.4 },
    { pts: [[7, 2.8], [3, 5.8], [0.1, 7.2], [-3, 5.6], [-4.6, 1.6]], r: 0.02 }
  ];
  return drawing(stagger(list, 2.2, 0.9).map((p) => ({ ...p, spark: 0.8 })));
}
