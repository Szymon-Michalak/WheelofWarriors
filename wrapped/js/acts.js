// The second half of the film: one small set per act, all drawn in the same gold light.
// Each act gets `u` (seconds since it started) and returns the look of the shot.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { caravel, drawing, flyer, glow, rocket, sprite, voyager } from "./neon.js";
import { clamp, inCubic, inOut, lerp, outCubic, outExpo, prog, rng, smooth, window01 } from "./util.js";

const TAU = Math.PI * 2;
const FONT = '"Sofia Sans Extra Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const LOOK = { fade: 1, occ: 0, level: 0, flash: 0, jump: 0, lines: 0, wet: 0, sat: 1, tint: 0, floor: true, bloom: 0.5, threshold: 0.95, shake: 0, flare: 0, stars: 0 };

function canvasTexture(w, h, paint, scale = 1) {
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const g = c.getContext("2d");
  g.scale(scale, scale);
  paint(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------- Shared weather and space
function buildStars() {
  const rand = rng(5);
  const pos = [], seed = [];
  for (let i = 0; i < 4200; i++) {
    const z = rand() * 2 - 1, a = rand() * TAU, r = Math.sqrt(1 - z * z);
    pos.push(Math.cos(a) * r * 260, z * 260, Math.sin(a) * r * 260);
    seed.push(rand());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uH: { value: 900 } },
    vertexShader: `attribute float seed; uniform float uTime,uLevel,uH; varying vec3 vC;
      void main(){ float b=pow(seed,7.)*3.+.16; b*=.8+.2*sin(uTime*(1.+seed*3.)+seed*90.);
        vC=mix(vec3(.65,.78,1.15),vec3(1.2,.95,.65),fract(seed*37.))*b*uLevel;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=(1.1+pow(seed,9.)*3.)*uH/900.; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*smoothstep(1.,.1,d),1.); }`
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, u: mat.uniforms };
}

// Burning exhaust, streaming along -Y of its group.
function buildFlame(count, length, width) {
  const rand = rng(31);
  const seed = [];
  for (let i = 0; i < count; i++) seed.push(rand(), rand(), rand(), rand());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uH: { value: 900 }, uLen: { value: length }, uWide: { value: width } },
    vertexShader: `attribute vec4 seed; uniform float uTime,uPower,uH,uLen,uWide; varying vec3 vC;
      void main(){ float life=fract(seed.x+uTime*(1.3+seed.y)); float a=seed.z*6.283; float r=(.12+life*.9)*uWide*sqrt(seed.w);
        vec3 p=vec3(cos(a)*r, -life*uLen*(.6+.4*seed.y)*uPower, sin(a)*r);
        vC=mix(mix(vec3(6.,4.6,2.6),vec3(3.2,1.1,.12),smoothstep(0.,.35,life)),vec3(.25,.05,.02),smoothstep(.35,1.,life))*(1.-life)*uPower*.55;
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=(.35+life*1.5)*uWide*uH*.9/-mv.z; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,0.,d); gl_FragColor=vec4(vC*a*a,1.); }`
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, u: mat.uniforms };
}

function planet(radius, color, rim) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 64), new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(color) }, uR: { value: glow(rim, 1) }, uL: { value: new THREE.Vector3(-0.6, 0.6, 0.5).normalize() } },
    vertexShader: `varying vec3 vN,vV,vP; void main(){ vP=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uC,uR,uL; varying vec3 vN,vV,vP;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      float n(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){ float l=clamp(dot(vN,uL)*1.2+.1,0.,1.); float c=n(vP*5.)*.6+n(vP*13.)*.4; float land=smoothstep(.5,.58,c); float cloud=smoothstep(.55,.8,n(vP*9.+4.)*.6+n(vP*24.)*.4);
        vec3 col=mix(uC,uC*vec3(1.6,1.9,.8)+.02,land*.7)+cloud*.35; float f=pow(1.-clamp(dot(vN,vV),0.,1.),3.);
        gl_FragColor=vec4(col*l+uR*f*(.25+l)*1.6,1.); }`
  }));
}

// ---------------------------------------------------------------- Sets
function buildCase(act) {
  const group = new THREE.Group();
  const rand = rng(77);
  const cork = canvasTexture(1024, 512, (g, w, h) => {
    g.fillStyle = "#3a2513"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16000; i++) { g.fillStyle = rand() > 0.5 ? "rgba(120,78,38,.28)" : "rgba(15,8,3,.3)"; g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 3); }
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ map: cork, roughness: 0.95 }));
  wall.position.set(0, 8.5, -0.3);
  group.add(wall);

  const paper = (w, h, paint) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTexture(512, Math.round((512 * h) / w), (g, W, H) => {
    g.fillStyle = "#e7dfca"; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(90,60,20,.08)"; for (let i = 0; i < 500; i++) g.fillRect(rand() * W, rand() * H, 2, 2);
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#17130c";
    paint(g, W, H);
  }, w > 4 ? 2.5 : 1.5) }));
  const write = (g, text, size, max, x, y) => { g.font = `900 ${size}px ${FONT}`; const w = g.measureText(text).width; if (w > max) g.font = `900 ${(size * max) / w}px ${FONT}`; g.fillText(text, x, y); };

  const items = [];
  const pin = new THREE.MeshStandardMaterial({ color: "#c81e12", roughness: 0.3 });
  const place = (mesh, x, y, tilt, at, pinY) => {
    mesh.position.set(x, y, 0.05);
    mesh.rotation.z = tilt;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), pin);
    p.position.set(0, pinY, 0.12);
    mesh.add(p);
    group.add(mesh);
    items.push({ mesh, at });
  };

  const n = act.pairs.length;
  const strings = [];
  const gapT = Math.min(0.2, 3.6 / n);
  act.pairs.forEach((p, i) => {
    const a = (i / n) * TAU + Math.PI * 0.75;
    const crowded = n > 18, inner = crowded && i % 2;
    const x = Math.cos(a) * (crowded ? (inner ? 11 : 15) : 13.4) + (rand() - 0.5) * 0.8, y = 8.5 + Math.sin(a) * (crowded ? (inner ? 4.9 : 7) : 6.2) + (rand() - 0.5) * 0.5;
    const s = crowded ? 0.8 : 1;
    const card = paper(3.55 * s, 2.04 * s, (g, W, H) => {
      write(g, p.title, 118, W * 0.88, W / 2, H * 0.42);
      g.fillStyle = "#7a1a10"; write(g, p.text, 66, W * 0.9, W / 2, H * 0.78);
    });
    place(card, x, y, (rand() - 0.5) * 0.22, 3.6 + i * gapT, 0.84 * s);
    strings.push({ pts: [[x, y + 0.84 * s, 0.2], [0, 8.5, 0.25]], start: 3.9 + i * gapT, dur: 0.7, r: 0.028, color: "#ff2a1c", k: 0.85, spark: 0.4 });
  });

  const logo = new THREE.TextureLoader().load("../warriors-logo.png");
  logo.colorSpace = THREE.SRGBColorSpace;
  logo.anisotropy = 8;
  const hub = new THREE.Mesh(new THREE.CircleGeometry(1.7, 64), new THREE.MeshStandardMaterial({ map: logo, roughness: 0.7 }));
  place(hub, 0, 8.5, 0, 3.4, 0);

  const owner = paper(4.4, 3.6, (g, W, H) => {
    write(g, act.owner[0], 170, W * 0.86, W / 2, H * 0.25);
    g.fillStyle = "#7a1a10"; write(g, act.owner[1], 230, W * 0.8, W / 2, H * 0.62);
    g.fillStyle = "#17130c"; write(g, act.owner[2], 62, W * 0.9, W / 2, H * 0.9);
  });
  place(owner, -6, 8.9, 0.06, 10.9, 1.5);
  strings.push({ pts: [[-6, 10.4, 0.2], [0, 8.5, 0.25]], start: 11.4, dur: 0.7, r: 0.045, color: "#ff2a1c", k: 1.1, spark: 0.5 });

  const note = paper(4.8, 4.4, (g, W, H) => {
    write(g, act.warning[0], 92, W * 0.8, W / 2, H * 0.12);
    write(g, act.warning[1], 60, W * 0.9, W / 2, H * 0.91);
  });
  place(note, 6, 8.4, -0.05, 15.3, 1.95);
  const button = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.5, 48), new THREE.MeshStandardMaterial({ color: "#d81b10", emissive: "#5a0500", roughness: 0.25 }));
  button.rotation.x = Math.PI / 2;
  button.position.set(0, -0.05, 0.28);
  note.add(button);
  strings.push({ pts: [[6, 10.3, 0.2], [0, 8.5, 0.25]], start: 15.7, dur: 0.7, r: 0.045, color: "#ff2a1c", k: 1.1, spark: 0.5 });

  const web = drawing(strings);
  group.add(web.group);
  const lamp = new THREE.SpotLight("#ffd9a0", 1500, 60, 0.62, 0.75, 1.7);
  group.add(lamp, lamp.target, new THREE.HemisphereLight("#3a4a70", "#100800", 0.35));
  return {
    group,
    update(u, shot, back) {
      for (const it of items) {
        const k = outExpo(clamp((u - it.at) / 0.4));
        it.mesh.visible = k > 0.01;
        it.mesh.scale.setScalar(2 - k);
        it.mesh.position.z = 0.05 + (1 - k) * 2;
      }
      web.update(u);
      button.position.z = 0.28 - 0.18 * window01(u, 17.2, 17.8, 0.12, 0.3);
      const sway = Math.sin(u * 1.1) * 2.2;
      const pan = prog(u, 3.4, 7.8);
      if (u < 3.4) shot(0, 8.5, 34, 0, 8.5, 0, 40);
      else if (u < 7.8) { const a = Math.PI * 0.75 + pan * 2.3; shot(Math.cos(a) * 11, 8.5 + Math.sin(a) * 4.4, 10.5, Math.cos(a) * 11.6, 7.7 + Math.sin(a) * 5, 0, 42); }
      else if (u < 11.2) { const k = inOut(prog(u, 7.8, 11.2)); shot(lerp(3, 0, k), 7, lerp(19, 27, k) * back, 0, 7.4, 0, 42); }
      else if (u < 15.6) { const k = prog(u, 11.2, 15.6); shot(lerp(-4, -5.2, k), 7.6, lerp(10.4, 8.8, k), -6, 8, 0, 42); }
      else if (u < 20.2) { const k = prog(u, 15.6, 20.2); shot(lerp(8, 6.6, k), 6.6, lerp(10.6, 9, k), 6, 7.4, 0, 42); }
      else { const k = prog(u, 20.2, 27); shot(0, 7, lerp(24, 29, k) * back, 0, 7.6, 0, 42); }
      const close = u > 11.2 && u < 20.2;
      lamp.target.position.set(close ? (u < 15.6 ? -6 : 6) : sway * 0.6, 8, 0);
      // The wide shot lights from further back, so the top row of cards does not burn out.
      lamp.position.set(sway, close ? 19 : 16, close ? 15 : 24);
      lamp.angle = close ? 0.34 : 0.64;
      lamp.intensity = close ? 520 : 1300;
      return { floor: false, fade: smooth(u, 3.2, 3.8) * (1 - smooth(u, 26.2, 26.9)) * (1 - 0.72 * smooth(u, 22.9, 23.3)), threshold: 0.9, shake: window01(u, 23.25, 23.8, 0.02, 0.4) * 0.5 };
    }
  };
}

function buildTrophy(envMap) {
  const metal = new THREE.MeshStandardMaterial({ color: "#ffbf3a", metalness: 1, roughness: 0.2, envMap, envMapIntensity: 1.1 });
  const dark = new THREE.MeshStandardMaterial({ color: "#0a0d16", metalness: 0.4, roughness: 0.25, envMap, envMapIntensity: 0.7 });
  const g = new THREE.Group();
  const lathe = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [1.25, 0], [1.25, 0.18], [0.7, 0.42], [0.3, 0.9], [0.22, 1.8], [0.36, 2.3], [0.2, 2.5], [0, 2.55]].map(([x, y]) => new THREE.Vector2(x, y)), 64), metal);
  lathe.position.y = 0.9;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.9, 64), dark);
  base.position.y = 0.45;
  const wheel = new THREE.Group();
  wheel.position.y = 5.2;
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.2, 24, 96), metal), new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.12, 20, 64), metal));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.15, 12), metal);
    spoke.position.set(Math.cos(a) * 1.12, Math.sin(a) * 1.12, 0);
    spoke.rotation.z = a - Math.PI / 2;
    const peg = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), metal);
    peg.position.set(Math.cos(a) * 1.98, Math.sin(a) * 1.98, 0);
    wheel.add(spoke, peg);
  }
  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 24), metal);
  pointer.position.y = 7.45;
  pointer.rotation.z = Math.PI;
  g.add(lathe, base, wheel, pointer);
  return { group: g, wheel };
}

function buildCurtain() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uX: { value: 0 } },
    vertexShader: `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime,uX; varying vec3 vP;
      void main(){ float x=vP.x+.25*sin(vP.y*.35+uTime*.5)+.12*sin(vP.x*1.7+uTime*.4); float f=.5+.5*sin(x*2.6+.8*sin(x*.9)); f=pow(f,1.5);
        float spot=exp(-pow(length(vec2((vP.x-uX)*.8,vP.y+1.))/9.,2.)*1.6);
        vec3 c=mix(vec3(.018,0.,.004),vec3(.42,.012,.02),f)*(.10+1.15*spot); c+=vec3(.5,.16,.05)*pow(f,7.)*spot*.35;
        gl_FragColor=vec4(c,1.); }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 34), mat);
  mesh.position.set(0, 17, -9);
  return { mesh, u: mat.uniforms };
}

// ---------------------------------------------------------------- Direction
export function createActs({ scene, renderer, script, shot, aim, beams, beamColor, board, clockSet, wash, confetti, textures, kit, isPortrait }) {
  const sets = {};
  const set = (id, ...objects) => {
    const g = new THREE.Group();
    g.visible = false;
    if (objects.length) g.add(...objects);
    scene.add(g);
    return (sets[id] = g);
  };
  const stars = buildStars();
  scene.add(stars.points);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  const directors = {};

  // ---- Silence: Voyager ----
  {
    const probe = voyager();
    const beacon = sprite("#ffffff", 5, 1);
    const sun = sprite("#ffe6b0", 3, 3);
    sun.position.set(46, 18, -130);
    set("silence", probe.group, beacon, sun);
    directors.silence = (u) => {
      probe.update(u - 3);
      probe.group.position.set(lerp(5, 1, u / 15), lerp(1.2, 2.2, u / 15), lerp(3, -5, u / 15));
      probe.group.rotation.set(0.25, 0.5 + u * 0.05, 0.12 + u * 0.02);
      const ping = (u - 4.4) % 3.2;
      beacon.visible = u > 4.4 && ping < 0.7;
      beacon.position.copy(probe.group.position).add(new THREE.Vector3(1, 0.4, 2));
      beacon.scale.setScalar(0.6 + ping * 3);
      beacon.material.opacity = Math.max(0, 1 - ping / 0.7);
      shot(lerp(-2, 2, u / 15), 2, 17, 0, 0.8, 0, 40);
      return { floor: false, stars: 1.7, threshold: 0.5, fade: smooth(u, 0, 1.5) * (1 - smooth(u, 14, 14.9)) };
    };
  }

  // ---- Wright: one second longer ----
  {
    const plane = flyer();
    const sun = sprite("#ffd9a0", 1.5, 70);
    const disc = sprite("#fff2d0", 3.2, 12);
    sun.position.set(10, 5, -70);
    disc.position.set(10, 5, -69);
    set("wright", plane.group, sun, disc);
    directors.wright = (u) => {
      plane.update(u - 0.6);
      const air = Math.max(0, u - 3.9);
      const x = -9 + air * 1.5;
      const y = 1.5 + outCubic(clamp(air / 3)) * 2.6 + Math.sin(air * 1.7) * 0.32 * clamp(air / 2);
      plane.group.position.set(x, y, 0);
      plane.group.rotation.set(Math.sin(air * 1.3) * 0.06 * clamp(air), -0.18, 0.1 * window01(air, 0, 3, 0.8, 1.2) + Math.sin(air * 1.7 + 1) * 0.04 * clamp(air));
      for (const [i, p] of plane.props.entries()) { p.visible = u > 2.6; p.rotation.x = inCubic(clamp((u - 2.6) / 2)) * 8 + Math.max(0, u - 3) * 23 * (i ? -1 : 1); }
      const follow = x * 0.86;
      shot(follow + 8, 1.6, 17.5, follow + 0.6, 6.5, 0, 42);
      return { stars: 0, tint: 0.8, lines: 0, wet: 0.16, threshold: 0.6, fade: smooth(u, 0.1, 1.2) * (1 - smooth(u, 18.5, 19.3)), shake: u > 2.8 && u < 4.6 ? 0.05 : 0 };
    };
  }

  // ---- Rocket ----
  const earth = planet(130, "#051a44", "#3d7dff");
  {
    const ship = rocket();
    const flame = buildFlame(900, 11, 1.5);
    flame.points.position.y = -4;
    ship.group.add(flame.points);
    const core = sprite("#ffd9a0", 5, 4);
    core.position.y = -4.6;
    ship.group.add(core);
    const rand = rng(3);
    const smoke = Array.from({ length: 34 }, () => {
      const s = sprite(rand() > 0.5 ? "#ffb35c" : "#8fa6d8", 0.5, 1);
      return { s, a: rand() * TAU, v: 4 + rand() * 9, size: 5 + rand() * 9, up: rand() };
    });
    set("rocket", ship.group, earth, ...smoke.map((q) => q.s));
    directors.rocket = (u, t, act) => {
      const a = Math.max(0, u - act.liftoff);
      const cut = smooth(u, 18.1, 18.7);
      const h = 1.1 * a * a + 0.12 * a * a * a;
      ship.update(u - 0.4);
      ship.group.position.set(0, 4.8 + h, 0);
      ship.group.rotation.set(0, u * 0.25, 0);
      const power = smooth(u, act.liftoff - 0.6, act.liftoff + 0.4) * (1 - cut);
      flame.points.visible = core.visible = power > 0.01;
      flame.u.uTime.value = t;
      flame.u.uPower.value = power * (0.75 + clamp(a / 4) * 0.5);
      core.scale.setScalar(power * (5 + Math.sin(t * 43) * 0.6));
      for (const q of smoke) {
        const k = clamp((u - act.liftoff + 0.4) / 5);
        q.s.visible = k > 0 && h < 200;
        const r = outCubic(k) * q.v * 2.4;
        q.s.position.set(Math.cos(q.a) * r, 0.8 + q.up * 3 * k, Math.sin(q.a) * r);
        q.s.scale.setScalar(q.size * (0.3 + outCubic(k) * 1.5));
        q.s.material.opacity = (1 - k) * 0.55;
      }
      const y = ship.group.position.y;
      const x = isPortrait() ? 0 : -4.6;
      if (u < 6.6) shot(x - 5 + u * 0.3, 1.2, 24, x, lerp(5.4, 6.2 + h * 0.8, smooth(u, 4.4, 6.4)), 0, 44);
      else { const k = prog(u, 6.6, 21.4); shot(x + lerp(-5, 7, k), y + lerp(-7, 6, k), lerp(20, 23, k), x, y + (isPortrait() ? -3 : 0.4), 0, 44); }
      const space = smooth(h, 60, 190);
      earth.visible = u > 11.8;
      earth.position.set(30, y - 150 - (1 - smooth(u, 11.8, 16)) * 40, -70);
      earth.rotation.y = u * 0.02;
      beams.forEach((b, i) => { beamColor(i, i % 2 ? "#ffc65a" : "#6f9dff"); aim(i, 0, 5 + h, 0, 4); b.u.uI.value = 0.34 * (1 - smooth(h, 6, 40)); });
      return { occ: h < 150 ? 1 : 0, level: 0.8, flash: 1.2, jump: a > 0 ? 0.9 : 0.2, floor: h < 150, lines: 0.8, stars: space, bloom: lerp(0.5, 0.26, space), fade: smooth(u, 2.4, 3.1) * (1 - smooth(u, 20.6, 21.3)), shake: power * 0.2 * (1 - space * 0.6), flare: 0.35 * Math.exp(-a * 3) * (a > 0) };
    };
  }

  // ---- Voyage: Columbus, then one lonely jersey ----
  const cloth = (index, w = 3.2) => new THREE.Mesh(new THREE.PlaneGeometry(w, w * 1.25), new THREE.MeshStandardMaterial({ map: textures[index], alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.65 }));
  if (script.act("voyage")) {
    const ship = caravel();
    const moon = sprite("#cfe0ff", 2.4, 9);
    moon.position.set(-34, 21, -70);
    const land = drawing([
      { pts: [[-40, 0.1, -60], [-26, 0.5, -60], [-17, 2.4, -60], [-9, 1.4, -60], [0, 4.4, -60], [8, 2, -60], [18, 2.8, -60], [30, 0.5, -60], [44, 0.1, -60]], smooth: true, r: 0.16, start: 4.2, dur: 2.2, spark: 2 }
    ]);
    const lost = script.lineup.reduce((a, b) => (b.gapDays > a.gapDays ? b : a));
    const shirt = cloth(script.lineup.indexOf(lost), 3.4);
    shirt.position.set(0, 2.45, 0);
    const isle = new THREE.Mesh(new THREE.SphereGeometry(3.4, 48, 24), new THREE.MeshStandardMaterial({ color: "#8a6a35", roughness: 1 }));
    isle.scale.set(1, 0.14, 0.7);
    const pole = drawing([{ pts: [[0, 0.3, -0.1], [0, 4.9, -0.1]], r: 0.05, start: -5, dur: 0.1 }, { pts: [[-1.2, 4.5, -0.05], [1.2, 4.5, -0.05]], r: 0.05, start: -5, dur: 0.1 }]);
    const island = new THREE.Group();
    const day = new THREE.DirectionalLight("#ffe2b0", 2);
    island.add(shirt, isle, pole.group, day, new THREE.HemisphereLight("#6f90d8", "#1a1206", 0.7));
    set("voyage", ship.group, moon, land.group, island);
    directors.voyage = (u) => {
      const sea = u < 7.6;
      ship.group.visible = land.group.visible = sea;
      island.visible = !sea;
      moon.visible = true;
      if (sea) {
        ship.update(u - 0.2);
        land.update(u);
        ship.group.position.set(lerp(-3, 3, u / 7.6), 1.15 + Math.sin(u * 1.5) * 0.16, lerp(0, -9, inCubic(u / 7.6)));
        ship.group.scale.setScalar(0.84);
        ship.group.rotation.set(0, -0.25, Math.sin(u * 1.1) * 0.05);
        shot(lerp(-5, 2, u / 7.6), 1.6, 20, 0, 5.4, 0, 42);
        return { stars: 0.9, wet: 1, fade: smooth(u, 0.05, 1) * (1 - smooth(u, 7.2, 7.6)) };
      }
      const a = u - 7.6;
      const days = smooth(a, 0.2, 4.2) * 6; // sun up, sun down, sun up…
      const sunUp = 0.5 - 0.5 * Math.cos(days * TAU);
      const back = smooth(a, 6.7, 7.1);
      day.intensity = 1.1 + sunUp * 2 + back * 2.4;
      day.position.set(Math.cos(days * TAU) * 14, 9, 10);
      pole.update(0);
      shirt.rotation.y = Math.sin(u * 0.9) * 0.16;
      shot(lerp(5, 1, a / 11.4), 1.5, lerp(20, 18, a / 11.4), 0, 4.5, 0, 42);
      beams.forEach((b, i) => { beamColor(i, i % 2 ? "#ffc65a" : "#7aa5ff"); aim(i, 0, 1, 0, 3.6); b.u.uI.value = back * 0.42; });
      moon.visible = back < 0.5;
      return { stars: 0.9 * (1 - sunUp * 0.6) * (1 - back), wet: 1 - back * 0.8, occ: back, level: back, flash: back * 1.6, jump: back, lines: back * 0.8, flare: 0.3 * window01(a, 6.85, 7.6, 0.05, 0.6), fade: smooth(a, 0, 0.4) * (1 - smooth(u, 18.2, 18.9)) };
    };
  }

  // ---- Gravity ----
  {
    const flame = buildFlame(800, 26, 1.9);
    const head = sprite("#ffe0b0", 6, 5);
    const ember = sprite("#ff7a2a", 2.5, 30);
    ember.position.y = 0.6;
    set("gravity", flame.points, head, ember);
    const from = new THREE.Vector3(34, 62, -46), up = new THREE.Vector3(0, -1, 0);
    const dir = from.clone().negate().normalize();
    flame.points.quaternion.setFromUnitVectors(up, dir.clone().negate());
    directors.gravity = (u, t, act) => {
      if (!act.falls) {
        shot(0, 3, 30, 0, 10, 0, 44);
        flame.points.visible = head.visible = ember.visible = false;
        return { stars: 1, occ: 1, level: 0.9, flash: 1.2, jump: 0.6, lines: 1, fade: smooth(u, 0, 0.8) * (1 - smooth(u, 9.6, 10.4)) * (u > 3.4 ? 0.6 : 1) };
      }
      const k = Math.pow(prog(u, 0.2, act.impact), 1.7);
      const after = u - act.impact;
      head.visible = flame.points.visible = after < 0.05;
      head.position.lerpVectors(from, new THREE.Vector3(0, 0.5, 0), k);
      flame.points.position.copy(head.position);
      flame.u.uTime.value = t;
      ember.visible = after > 0;
      ember.material.opacity = after > 0 ? 0.25 + 0.75 * Math.exp(-after * 1.4) : 0;
      ember.scale.set(30 + after * 3, 12, 1);
      const hit = after > 0 ? Math.exp(-after * 1.6) : 0;
      shot(lerp(-7, -4, u / 10.6), 2.4, 31, lerp(3, 0, smooth(u, 1.5, 3.2)), lerp(16, 8.5, smooth(u, 1, 3.2)), 0, 46);
      beams.forEach((b, i) => { beamColor(i, "#ff6a3a"); aim(i, Math.cos(b.a) * 20, 0, Math.sin(b.a) * 16, 4); b.u.uI.value = after > 0 ? 0.16 : 0; });
      return { stars: 1 - 0.6 * smooth(after, 0, 1), occ: 1, level: 0.35 + hit, flash: 0.3, lines: 0.6, wet: 0.1, threshold: 0.6, shake: hit * 1.3, flare: hit * 0.5, fade: smooth(u, 0, 0.4) * (1 - smooth(u, 9.8, 10.5)) };
    };
  }

  // ---- The investigation ----
  if (script.act("case")) {
    const wall = buildCase(script.act("case"));
    set("case", wall.group);
    directors.case = (u) => wall.update(u, shot, isPortrait() ? 1.45 : 1);
  }

  // ---- The gala ----
  {
    const trophy = buildTrophy(envMap);
    const curtain = buildCurtain();
    const key = new THREE.SpotLight("#fff0d0", 900, 60, 0.5, 0.6, 1.7);
    key.position.set(-3, 14, 14);
    const rim = new THREE.PointLight("#ff9a3c", 160, 40);
    rim.position.set(9, 6, -4);
    set("gala", trophy.group, curtain.mesh, key, key.target, rim);
    directors.gala = (u, t, act) => {
      const i = Math.max(0, Math.floor((u - act.first) / act.every));
      const local = u - act.first - i * act.every;
      const x = isPortrait() ? 0 : 5.2;
      const y = isPortrait() ? 3.4 : 0.6;
      trophy.group.position.set(x, y, 0);
      trophy.group.rotation.y = (1 - outExpo(clamp(local / 1.4))) * -5 + local * 0.25 - 0.5;
      trophy.wheel.rotation.z = -t * 0.5;
      key.target.position.set(x, y + 4, 0);
      curtain.u.uTime.value = t;
      curtain.u.uX.value = x;
      shot(i % 2 ? 1.6 : -1.6, 2.6 + local * 0.1, 15 - local * 0.28, isPortrait() ? 0 : 0.6, isPortrait() ? 4.6 : 4.4, 0, 42);
      beams.forEach((b, j) => { beamColor(j, "#ffd07a"); aim(j, x + (j - 5.5) * 0.5, 2, -2, 2.8); b.u.uI.value = j % 4 === 0 ? 0.26 : 0; });
      return { lines: 0, wet: 0.04, threshold: 0.9, bloom: 0.42, flare: 0.22 * Math.exp(-Math.max(0, local) * 6) * (u > act.first), fade: smooth(u, 3, 3.5) * (1 - smooth(u, act.end - act.start - 0.6, act.end - act.start - 0.05)) };
    };
  }

  // ---- The final: the arena scoreboard keeps score, each point wears its scorer's jersey ----
  if (script.act("final")) {
    const { games } = script.act("final");
    // One jersey per game, side by side in the order they were played: home kit, away kit, home kit…
    const row = games.map(({ name, time, day }, i) => {
      const map = kit(name, script.lineup.find((p) => p.name === name).count, i % 2 ? "away" : "home");
      const tag = canvasTexture(512, 256, (g, w) => {
        g.textAlign = "center"; g.textBaseline = "alphabetic";
        g.fillStyle = i % 2 ? "#f6f1e4" : "#fbbb24"; g.font = `900 150px ${FONT}`; g.fillText(time, w / 2, 122);
        g.fillStyle = "#dfe7f6"; g.font = `800 112px ${FONT}`; g.fillText(day, w / 2, 232);
      });
      textures.push(map, tag); // sent to the graphics card before the film starts
      const shirt = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 4.875), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.65 }));
      const label = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: tag, transparent: true, depthWrite: false }));
      return { shirt, label, home: i % 2 === 0, x: (i - 3) * 4.6 };
    });
    const lamps = [0.3, 0.6].map((angle, i) => {
      const l = new THREE.SpotLight("#fff0d4", 0, 60, angle, 0.7, 1.6);
      l.position.set(i ? 0 : 5, 20, 22);
      l.target.position.set(0, 5, 4);
      return l;
    });
    set("final", ...row.flatMap((r) => [r.shirt, r.label]), ...lamps, ...lamps.map((l) => l.target), new THREE.HemisphereLight("#7fa4ff", "#1a1206", 0.6));
    directors.final = (u, live, act) => {
      const { at, beat, decider, won } = act;
      const n = at.filter((x) => u >= x).length; // points scored so far
      const local = n ? u - at[n - 1] : 0;
      const left = Math.ceil(n / 2), right = Math.floor(n / 2);
      const over = u >= won;
      const hush = smooth(u, decider, decider + 0.8) * (1 - smooth(u, won - 0.05, won)); // everything holds its breath before game seven
      const hit = n ? Math.exp(-local * 4) : 0;
      const pulse = n && !over ? Math.exp(-(local % beat) * 9) * (1 - hush) : 0; // lamps and crowd keep the beat between the points
      clockSet.visible = true;
      wash.intensity = over ? 2 : 0.9 * (1 - hush * 0.8);
      const party = over ? live - act.start - won : 0;
      confetti.update(party);
      const blink = over && u < won + 2.8 && (u - won) % 0.7 > 0.45;
      board.update(left * 60 + right, false, (0.85 + hit * 0.7 + pulse * 0.1) * (1 - hush * 0.45), act.rest, blink, act.label);

      const narrow = isPortrait() ? 0.72 : 1;
      const step = inOut(prog(u, won + 0.3, won + 1.8)); // the winning jerseys step forward
      // The light and the camera glide along the row to whoever scored last, and to the empty place before game seven.
      const place = (k) => (k < 0 ? 0 : row[k].x * narrow);
      const focus = lerp(lerp(place(n - 2), place(n - 1), inOut(clamp(local / 0.9))), place(6), over ? 1 : hush) * (1 - step);
      row.forEach(({ shirt, label, home, x }, i) => {
        const here = u - at[i];
        const seen = here > -0.05;
        shirt.visible = label.visible = seen;
        if (!seen) return;
        const lead = home ? step : 0, pop = n === i + 1 && !over ? hit * 0.12 : 0;
        const size = narrow * (1 + pop + lead * 0.06);
        shirt.position.set(x * narrow, lerp(17, 5.6 + lead * 0.2, outExpo(clamp((here + 0.05) / 0.6))), 4 + lead * 1.4);
        shirt.scale.setScalar(size);
        shirt.rotation.set(Math.sin(live * 0.55 + i * 2) * 0.04, Math.sin(live * 0.8 + i) * 0.12, 0);
        shirt.material.color.setScalar(home ? 1 : 1 - step * 0.55);
        const t = smooth(here, 0.3, 0.7);
        label.position.set(x * narrow, lerp(1.4, 5.6 - 3.55 * narrow, t), 4 + lead * 1.4);
        label.scale.setScalar(narrow);
        label.material.opacity = t * (home ? 1 : 1 - step * 0.4) * (1 - hush * 0.5);
      });
      lamps[0].intensity = n ? (340 + hit * 420) * (1 - hush * 0.75) * (1 - step * 0.5) : 0;
      lamps[0].target.position.x = focus;
      lamps[1].intensity = n ? lerp(150, 420, step) * (1 - hush * 0.7) : 0;

      const wide = isPortrait() ? 1.12 : 1;
      if (!over) {
        const push = smooth(u, decider, won);
        shot(focus * 0.3 + Math.sin(u * 0.3) * 0.8, lerp(3.4, 4.2, push), lerp(31, 29, push) * wide, focus * 0.16, lerp(7.3, 7, push), 0, 44);
      } else {
        const k = outCubic(prog(u, won, won + 2.4)), d = prog(u, won + 2.4, act.end - act.start);
        shot(lerp(3.4, -2, k) + d * 2, lerp(4.2, 3.4, k), (lerp(29, 32, k) - d * 1.5) * wide, 0, lerp(7, 7.4, k), 0, 45);
      }
      beams.forEach((b, i) => {
        const celebrate = over ? 1 : 0;
        beamColor(i, i % 2 ? "#ffc65a" : "#6f9dff");
        if (celebrate) aim(i, Math.cos(live * 0.9 + i * 1.3) * 20, 0, Math.sin(live * 0.8 + i) * 15, 4.4);
        else aim(i, focus + Math.cos(b.a) * 4, 0, 4 + Math.sin(b.a) * 3, 4);
        b.u.uI.value = celebrate ? 0.5 : (i % 3 ? 0 : 0.2 + hit * 0.3 + pulse * 0.12) * (1 - hush * 0.8);
      });
      const len = act.end - act.start;
      return {
        occ: 1.05, level: over ? 1.2 : lerp(0.5, 0.9, n / 7) * (1 - hush * 0.6) + hit * 0.3, flash: over ? 1.7 : 0.4 + hit * 1.2, jump: over ? 1 : Math.max(hit * 0.7, pulse * 0.35), lines: 1 - hush * 0.6, threshold: 0.72,
        shake: over ? 0.9 * Math.exp(-(u - won) * 4) : hit * 0.22, flare: over ? 0.5 * Math.exp(-(u - won) * 4) : 0,
        fade: smooth(u, act.arena, act.arena + 0.7) * (1 - smooth(u, len - 0.6, len - 0.1))
      };
    };
  }

  // ---- The omen: a clock that stops where it has stopped before ----
  directors.omen = (u, live, act) => {
    const i = act.panels.reduce((last, p, k) => (u >= p.at ? k : last), 0);
    const p = act.panels[i];
    const local = u - p.at;
    const hit = p.hot ? Math.exp(-local * 3.2) : 0;
    const start = p.sec - 7;
    const sec = p.hot ? p.sec : u < p.stop ? Math.max(0, start + Math.floor((7 * Math.max(0, local)) / (p.stop - p.at))) : p.sec;
    // Before a disaster the lights lose their nerve.
    const next = act.panels[i + 1];
    const nerves = !p.hot && next ? smooth(u, next.at - 1.1, next.at) : 0;
    const flicker = nerves && Math.sin(u * 47) * Math.sin(u * 31.7 + 1) > 1 - nerves * 1.25 ? 0.25 : 1;
    const dark = !p.hot && next && u > next.at - 0.22 ? 0 : 1; // and for a blink, out
    clockSet.visible = true;
    confetti.update(0);
    board.update(sec, p.hot, (p.hot ? 0.85 + hit * 0.8 : 0.62) * flicker * dark, p.date, false, p.label);
    wash.intensity = (p.hot ? 0.5 : 0.22) * flicker * dark;
    const drift = live - act.start - p.at;
    if (p.hot) shot((i > 1 ? 5 : -5) + drift * 0.3, 3.2, 23 + drift * 0.5, 0, 12.2, 0, 45);
    else shot((i ? -2.5 : 2.5) * (1 - drift * 0.05), 2, lerp(33, 27, clamp(drift / 3.2)), 0, 11, 0, 42);
    beams.forEach((b, j) => {
      beamColor(j, p.hot ? "#ff1d0d" : "#9fb4d8");
      if (p.hot) aim(j, Math.cos(b.a + drift * 0.3) * (8 + drift * 2), 0, Math.sin(b.a + drift * 0.3) * (7 + drift), 4.4);
      else aim(j, Math.cos(b.a) * 2, 0, 2 + Math.sin(b.a) * 2, 3.4);
      b.u.uI.value = p.hot ? 0.3 + hit * 0.4 : j === 0 ? 0.2 * flicker * dark : 0;
    });
    return {
      occ: p.hot ? 0.8 : 0, level: p.hot ? 0.18 + hit * 0.3 : 0, lines: p.hot ? 0.5 : 0.06, wet: 0.3, threshold: 0.16, bloom: 0.38, sat: p.hot ? 1 : 0.7,
      shake: hit * 0.9, flare: hit * 0.35, fade: smooth(u, 2.5, 2.9) * (1 - smooth(u, act.black - 0.5, act.black))
    };
  };

  // ---- Cinema: the crawl and the running times are typography; this is only sky ----
  set("cinema");
  directors.cinema = (u) => {
    const k = inOut(prog(u, 19.5, 23));
    shot(0, 0, 0, 0, -0.5 * k, -1, 46);
    return { floor: false, stars: smooth(u, 3.2, 3.6) * (1 - 0.45 * k), fade: 1 - smooth(u, 32, 32.8) };
  };

  // ---- Rafters, sprint goal, end ----
  {
    const n = script.lineup.length;
    const front = Math.floor(n / 2);
    const shirts = script.lineup.map((_, i) => {
      const back = i >= front;
      const col = back ? i - front : i;
      const count = back ? n - front : front;
      const mesh = cloth(i, 3.1);
      return { mesh, x: (col - (count - 1) / 2) * 3.75, y: back ? 17.4 : 12.4, z: back ? -5 : 0, at: 0.6 + (Math.abs(col - (count - 1) / 2) * 0.16) + (back ? 0.5 : 0) };
    });
    const key = new THREE.DirectionalLight("#fff0d4", 3);
    key.position.set(4, 8, 26);
    const g = set("rafters", key, new THREE.HemisphereLight("#7fa4ff", "#1a1206", 0.6), ...shirts.map((s) => s.mesh));
    sets.goal = g;
    const hang = (u, lit) => {
      for (const s of shirts) {
        const k = inOut(clamp((u - s.at) / 3.4));
        s.mesh.position.set(s.x, lerp(2.2, s.y, k), s.z);
        s.mesh.rotation.y = Math.sin(u * 0.7 + s.x) * 0.1;
        s.mesh.rotation.x = Math.sin(u * 0.5 + s.x * 2) * 0.04;
      }
      key.intensity = 3 * lit;
    };
    directors.rafters = (u) => {
      hang(u, 1);
      const k = inOut(prog(u, 0, 17));
      shot(lerp(-9, 5, k), lerp(1.4, 3, k), lerp(27, 34, k) * (isPortrait() ? 1.14 : 1), 0, lerp(6, 10.4, smooth(u, 0.6, 4.4)), 0, 44);
      beams.forEach((b, i) => { beamColor(i, i % 2 ? "#ffc65a" : "#6f9dff"); aim(i, Math.cos(b.a + u * 0.12) * 17, 0, Math.sin(b.a + u * 0.12) * 12, 4.4); b.u.uI.value = 0.42; });
      return { occ: 1.05, level: 1, flash: 1.5, jump: 0.5, lines: 1, fade: smooth(u, 0, 0.9) };
    };
    directors.goal = (u, t, act) => {
      const done = act.reveal.filter((r) => u > r).length;
      const all = act.reveal.length;
      const lit = all ? 0.7 * Math.pow(1 - done / all, 1.1) : 0.7;
      hang(17 + u, lit);
      shot(lerp(5, 2, u / 12), 3, lerp(34, 37, u / 12) * (isPortrait() ? 1.14 : 1), 0, 10.4, 0, 44);
      beams.forEach((b, i) => { beamColor(i, i % 2 ? "#ffc65a" : "#6f9dff"); aim(i, Math.cos(b.a) * 17, 0, Math.sin(b.a) * 12, 4.4); b.u.uI.value = 0.34 * lit; });
      return { occ: lit > 0 ? 1.05 : 0, level: lit, flash: 0, lines: lit * 0.8, fade: 0.75 * (all && done === all ? 1 - smooth(u, act.reveal[all - 1], act.reveal[all - 1] + 0.5) : 1) };
    };
  }
  directors.table = (u, t, act) => {
    const len = act.end - act.start;
    shot(Math.sin(t * 0.05) * 6, 5, 34, 0, 9, 0, 44);
    beams.forEach((b, i) => { beamColor(i, i % 2 ? "#ffc65a" : "#5f92ff"); aim(i, Math.cos(b.a + t * 0.06) * 20, 0, Math.sin(b.a + t * 0.06) * 14, 4.6); b.u.uI.value = 0.12; });
    return { occ: 1, level: 0.3, flash: 0.25, lines: 0.35, fade: 0.55 * smooth(u, 2.8, 3.6) * (1 - smooth(u, len - 0.7, len - 0.1)) };
  };
  directors.end = () => ({ floor: false, fade: 0 });

  return {
    render(t, live = t) {
      const act = script.acts.find((a) => t < a.end) ?? script.acts[script.acts.length - 1];
      for (const id in sets) sets[id].visible = false;
      if (sets[act.id]) sets[act.id].visible = true;
      const look = { ...LOOK, ...directors[act.id](t - act.start, live, act) };
      stars.u.uTime.value = live;
      stars.u.uLevel.value = look.stars;
      return look;
    },
    place(eye) { stars.points.visible = stars.u.uLevel.value > 0.001; stars.points.position.copy(eye); },
    hide() {
      for (const id in sets) sets[id].visible = false;
      stars.points.visible = false;
      stars.u.uLevel.value = 0;
    }
  };
}
