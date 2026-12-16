// The arena: everything 3D. `render(t)` is a pure function of film time, so any moment can be seeked to.
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createFilm } from "./film.js";
import { GOLD, circle, drawing, glow } from "./neon.js";
import { createActs } from "./acts.js";
import { clamp, inCubic, inOut, lerp, outCubic, outExpo, prog, rng, smooth } from "./util.js";

const FONT = '"Sofia Sans Extra Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const ROYAL = new THREE.Color("#1d428a");
const NIGHT = new THREE.Color("#02050f");
const TAU = Math.PI * 2;
const FRAME = 10.5; // milliseconds a frame may take, out of the 16.7 a 60 Hz screen allows

function canvas2d(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function texture(c, anisotropy = 8) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function fitText(ctx, text, weight, maxSize, maxWidth) {
  ctx.font = `${weight} ${maxSize}px ${FONT}`;
  const size = Math.min(maxSize, (maxSize * maxWidth) / ctx.measureText(text).width);
  ctx.font = `${weight} ${size}px ${FONT}`;
  return size;
}

// ---------------------------------------------------------------- Floor
function courtTexture() {
  const [c, g] = canvas2d(2048, 2048);
  g.scale(2, 2);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = "#fff";
  g.lineWidth = 3;
  const u = 1024 / 64; // texture covers 64 x 64 world units
  const X = (v) => 512 + v * u;
  g.strokeRect(X(-28), X(-15), 56 * u, 30 * u);
  g.beginPath(); g.moveTo(512, X(-15)); g.lineTo(512, X(15)); g.stroke();
  g.beginPath(); g.arc(512, 512, 3.6 * u, 0, TAU); g.stroke();
  g.beginPath(); g.arc(512, 512, 1.2 * u, 0, TAU); g.stroke();
  for (const s of [-1, 1]) {
    g.strokeRect(Math.min(X(s * 28), X(s * 16.5)), X(-4.8), 11.5 * u, 9.6 * u);
    g.beginPath(); g.arc(X(s * 16.5), 512, 3.6 * u, 0, TAU); g.stroke();
    g.beginPath(); g.arc(X(s * 25), 512, 13.6 * u, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke();
  }
  return texture(c, 16);
}

function buildFloor(scene, size) {
  const floor = new Reflector(new THREE.PlaneGeometry(220, 220), {
    textureWidth: size.x, textureHeight: size.y, clipBias: 0.002,
    shader: {
      name: "Court",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uCourt: { value: null }, uLines: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `
        uniform mat4 textureMatrix; varying vec4 vProj; varying vec3 vW;
        void main(){ vProj = textureMatrix * vec4(position,1.); vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse, uCourt; uniform float uLines, uWet, uTime; varying vec4 vProj; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec2 uv = vProj.xy / vProj.w;
          float d = length(vW.xz - cameraPosition.xz);
          uv.x += uWet * .006 * sin(vW.z*2.3 + uTime*1.3 + sin(vW.x*.7+uTime*.6)*1.5);
          uv.y += uWet * .008 * sin(vW.z*1.4 - uTime*.9 + vW.x*.35);
          float j = h(gl_FragCoord.xy) - .5;
          vec3 acc = vec3(0.); float tot = 0.;
          for (int i=-4;i<=4;i++){
            float f = (float(i)+j)/4.; float w = 1. - abs(f)*.6;
            vec3 s = texture2D(tDiffuse, uv + vec2(f*.0022, f*.018)).rgb;
            acc += s * min(1., 1.6/max(max(s.r,s.g),max(s.b,.001))) * w; tot += w;
          }
          acc /= tot;
          vec3 toCam = normalize(cameraPosition - vW);
          float fres = mix(.16, .62, pow(clamp(1. - toCam.y, 0., 1.), 3.));
          vec2 cuv = vW.xz/64. + .5;
          float line = (cuv.x>0.&&cuv.x<1.&&cuv.y>0.&&cuv.y<1.) ? texture2D(uCourt, cuv).r : 0.;
          float plank = h(floor(vec2(vW.x*.35 + floor(vW.z*2.)*.37, vW.z*2.)));
          vec3 wood = vec3(.006,.013,.036)*(.75+.5*plank)*uLines;
          vec3 col = wood + acc*fres + line*vec3(.95,.62,.12)*.22*uLines;
          gl_FragColor = vec4(mix(col, vec3(.0006,.0015,.0048), smoothstep(40.,100.,d)), 1.);
        }`
    }
  });
  floor.material.uniforms.uCourt.value = courtTexture();
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  return floor;
}

// ---------------------------------------------------------------- Crowd
function buildCrowd(scene) {
  const rand = rng(48);
  const pos = [], seed = [];
  for (let row = 0; row < 34; row++) {
    const upper = row > 15 ? 8 : 0;
    const r = 39 + row * 1.25 + upper * 0.6;
    const y = 2.4 + row * 0.82 + upper;
    const seats = Math.floor(r * 8.5);
    for (let i = 0; i < seats; i++) {
      if ((i / seats * 24) % 1 < 0.07) continue; // stairways
      const a = (i / seats) * TAU;
      pos.push(Math.cos(a) * r * 1.12 + (rand() - 0.5) * 0.5, y + rand() * 0.35, Math.sin(a) * r * 0.9 + (rand() - 0.5) * 0.5);
      seed.push(rand(), rand(), rand());
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOcc: { value: 0 }, uLevel: { value: 0 }, uFlash: { value: 0 }, uH: { value: 900 }, uJump: { value: 0 } },
    vertexShader: `
      attribute vec3 seed; uniform float uTime,uOcc,uLevel,uFlash,uH,uJump; varying vec3 vC;
      void main(){
        vec3 p = position;
        p.y += uJump * abs(sin(uTime*(5.+seed.y*3.)+seed.x*6.28)) * .7;
        float present = smoothstep(seed.x-.02, seed.x+.02, uOcc);
        float phone = step(.93, seed.y);
        float tw = fract(seed.z*97. + uTime*(.10+.12*seed.y));
        float flash = (1.-smoothstep(0.,.006,abs(tw-.5))) * uFlash;
        vec3 body = mix(vec3(.10,.19,.50), vec3(.62,.40,.12), step(.74,seed.z)) * (.5+seed.y*.7);
        float sway = .6+.4*sin(uTime*1.4+p.x*.15);
        vC = present * (body*uLevel + phone*vec3(.65,.8,1.15)*sway*uLevel*.9 + flash*vec3(5.,5.4,6.4));
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = (.52 + flash*.45) * uH / -mv.z;
      }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.15,d); gl_FragColor=vec4(vC*a,a); }`
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  return { uniforms: mat.uniforms, points };
}

// ---------------------------------------------------------------- Spotlights
function buildBeams(scene) {
  const geo = new THREE.CylinderGeometry(0.02, 1, 1, 48, 1, true);
  geo.translate(0, -0.5, 0);
  const beams = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.26;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uI: { value: 0 }, uC: { value: new THREE.Color("#8fb4ff") } },
      vertexShader: `varying float vY; varying vec3 vN, vV; void main(){ vY=-position.y; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uI; uniform vec3 uC; varying float vY; varying vec3 vN, vV; void main(){ float e=pow(clamp(abs(dot(normalize(vN+1e-5),normalize(vV))),0.,1.),2.6); float f=pow(clamp(1.-vY,0.,1.),1.7)*smoothstep(0.,.03,vY); gl_FragColor=vec4(uC*e*f*uI,1.); }`
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(Math.cos(a) * 25, 36, Math.sin(a) * 20);
    mesh.frustumCulled = false;
    scene.add(mesh);
    beams.push({ mesh, u: mat.uniforms, a });
  }
  const down = new THREE.Vector3(0, -1, 0);
  const dir = new THREE.Vector3();
  return {
    beams,
    aim(i, x, y, z, width = 4.5, length = 52) {
      const { mesh } = beams[i];
      dir.set(x, y, z).sub(mesh.position).normalize();
      mesh.quaternion.setFromUnitVectors(down, dir);
      mesh.scale.set(width, length, width);
    }
  };
}

// ---------------------------------------------------------------- Bridge drawn in light, inside the ring
const BRIDGE = [
  // [start, duration, radius, points in logo pixels]
  [0.0, 2.6, 0.13, [[122, 664], [812, 640]]],
  [0.5, 2.2, 0.13, [[150, 706], [745, 724]]],
  [1.6, 2.2, 0.16, [[214, 765], [232, 480], [236, 250]]],
  [1.8, 2.2, 0.16, [[303, 815], [284, 480], [281, 250]]],
  ...[660, 590, 530, 470, 412, 362, 318, 262].map((y, i) => [2.2 + i * 0.16, 0.5, 0.08, [[222 + (660 - y) * 0.03, y], [293 - (660 - y) * 0.025, y]]]),
  [3.8, 2.4, 0.14, [[284, 290], [354, 375], [480, 478], [610, 550], [812, 620]]],
  [3.8, 1.8, 0.14, [[234, 290], [180, 375], [142, 435], [100, 485], [62, 514]]],
  ...[[300, 335, 385, 657], [292, 470, 333, 656], [362, 378, 437, 655], [427, 430, 495, 652], [486, 482, 543, 650], [548, 516, 590, 649], [610, 552, 640, 647], [672, 576, 692, 645], [738, 600, 748, 643]]
    .map(([a, b, c, d], i) => [5.0 + i * 0.34, 0.9, 0.06, [[a, b], [c, d]]]),
  ...[[217, 345, 127, 662], [224, 500, 178, 661], [138, 440, 90, 596]].map(([a, b, c, d], i) => [5.2 + i * 0.34, 0.9, 0.06, [[a, b], [c, d]]])
];
export const PLUCKS = BRIDGE.filter((p) => p[2] === 0.06).map((p) => p[0]);

function buildBridge() {
  const strokes = BRIDGE.map(([start, dur, r, pts]) => ({
    start, dur, r, steps: 60, sides: 10, smooth: true, k: r > 0.1 ? 1.5 : 1.15,
    pts: pts.map(([x, y]) => [(x - 452) / 45, (452 - y) / 45])
  }));
  const ring = { start: 7.4, dur: 3.4, r: 0.2, steps: 260, sides: 10, k: 1.9, spark: 2.2, curve: circle(9.4, [0, 0, 0], "xy", -0.25, -1.25) };
  const art = drawing([...strokes, ring]);
  // The bridge hangs just behind the wheel: as the wheel opens, its burning rim wipes the bridge away.
  for (const it of art.items) if (it.r !== ring.r) { it.mesh.position.z = -0.6; it.mesh.renderOrder = -1; }
  return { group: art.group, update: (t, gone) => art.update(t, 1, (it) => (it.r === ring.r || !gone ? 1 : 0)) };
}

// ---------------------------------------------------------------- The wheel itself
function buildWheel(names) {
  const S = 2048;
  const [c, g] = canvas2d(S, S);
  const palette = ["#fbbb24", "#0c3c94", "#fcd67c", "#40557c", "#a48c54", "#1d428a"];
  const step = TAU / names.length;
  g.translate(S / 2, S / 2);
  names.forEach((name, i) => {
    const col = palette[i % palette.length];
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, S / 2 - 4, i * step, (i + 1) * step); g.closePath();
    g.fillStyle = col; g.fill();
    g.strokeStyle = "#071230"; g.lineWidth = 7; g.stroke();
    g.save();
    g.rotate((i + 0.5) * step);
    g.fillStyle = ["#0c3c94", "#40557c", "#1d428a"].includes(col) ? "#fcd67c" : "#071a45";
    g.textAlign = "right"; g.textBaseline = "middle";
    fitText(g, name.toUpperCase(), 900, 150, S * 0.27);
    g.fillText(name.toUpperCase(), S / 2 - 60, 8);
    g.restore();
  });
  const map = texture(c, 16);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { map: { value: map }, uRot: { value: 0 }, uVel: { value: 0 }, uOpen: { value: 0 }, uGain: { value: 1 } },
    vertexShader: `varying vec2 vP; void main(){ vP=position.xy/9.2; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      uniform sampler2D map; uniform float uRot,uVel,uOpen,uGain; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        float r=length(vP); if(r>1.) discard;
        float j=h(gl_FragCoord.xy);
        vec3 acc=vec3(0.);
        for(int i=0;i<20;i++){ float a=-(uRot - uVel*((float(i)+j)/20.)); float s=sin(a),c=cos(a); acc+=texture2D(map, mat2(c,s,-s,c)*vP*.498+.5).rgb; }
        acc/=20.;
        float edge=smoothstep(uOpen,uOpen-.05,r);
        float rim=smoothstep(.09,0.,abs(r-uOpen))*step(uOpen,.995);
        vec3 col=acc*uGain*(.55+.45*(1.-r*.4)) + rim*vec3(5.,3.2,.8);
        gl_FragColor=vec4(col, max(edge,rim));
      }`
  });
  const group = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(9.2, 128), mat);
  disc.position.z = -0.15;
  group.add(disc);

  const logoTex = new THREE.TextureLoader().load("../warriors-logo.png");
  logoTex.colorSpace = THREE.SRGBColorSpace;
  logoTex.anisotropy = 8;
  const hub = new THREE.Mesh(new THREE.CircleGeometry(3.1, 96), new THREE.MeshBasicMaterial({ map: logoTex, transparent: true }));
  hub.position.z = 0.12;
  group.add(hub);

  const pegs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshBasicMaterial({ color: glow("#ffe2a0", 2.2), transparent: true }), names.length);
  group.add(pegs);

  const tri = new THREE.Shape([new THREE.Vector2(0, -1.5), new THREE.Vector2(0.7, 0.5), new THREE.Vector2(-0.7, 0.5)]);
  const pointer = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: glow("#ffffff", 1.5), transparent: true }));
  pointer.position.set(0, 10.1, 0.5);
  group.add(pointer);

  const m = new THREE.Matrix4();
  return {
    group,
    update(open, rot, vel) {
      group.visible = open > 0.001;
      if (!group.visible) return;
      mat.uniforms.uOpen.value = open * 1.06;
      mat.uniforms.uRot.value = rot;
      mat.uniforms.uVel.value = vel;
      hub.scale.setScalar(Math.max(0.001, outCubic(prog(open, 0.1, 0.7))));
      pegs.material.opacity = pointer.material.opacity = prog(open, 0.6, 1);
      names.forEach((_, i) => {
        const a = i * step + rot;
        pegs.setMatrixAt(i, m.makeTranslation(Math.cos(a) * 9.4, Math.sin(a) * 9.4, 0.25));
      });
      pegs.instanceMatrix.needsUpdate = true;
      pointer.rotation.z = Math.abs(vel) > 0.003 ? 0.16 * Math.sin(rot * names.length * 0.5) : 0;
    }
  };
}

// ---------------------------------------------------------------- Jerseys
const KITS = [
  { base: "#1d428a", trim: "#fbbb24", ink: "#fbbb24" },
  { base: "#e2ddd0", trim: "#fbbb24", ink: "#1d428a" },
  { base: "#101521", trim: "#fbbb24", ink: "#fbbb24" },
  { base: "#fbbb24", trim: "#1d428a", ink: "#14326e" }
];

function jerseyTexture(name, number, kit) {
  const [c, g] = canvas2d(1152, 1440);
  g.scale(1.5, 1.5);
  const outline = () => {
    g.beginPath();
    g.moveTo(214, 34);
    g.quadraticCurveTo(250, 20, 296, 30);
    g.bezierCurveTo(320, 92, 448, 92, 472, 30);
    g.quadraticCurveTo(518, 20, 554, 34);
    g.bezierCurveTo(556, 170, 590, 268, 690, 318);
    g.bezierCurveTo(676, 540, 690, 760, 704, 930);
    g.quadraticCurveTo(384, 958, 64, 930);
    g.bezierCurveTo(78, 760, 92, 540, 78, 318);
    g.bezierCurveTo(178, 268, 212, 170, 214, 34);
    g.closePath();
  };
  // Bleed the base colour so mipmapped edges don't go dark.
  g.fillStyle = kit.base; g.globalAlpha = 0.004; g.fillRect(0, 0, 768, 960); g.globalAlpha = 1;
  g.save();
  outline(); g.clip();
  g.fillStyle = kit.base; g.fillRect(0, 0, 768, 960);
  g.fillStyle = "rgba(0,0,0,.13)";
  for (let y = 0; y < 960; y += 8) for (let x = (y / 8) % 2 ? 0 : 4; x < 768; x += 8) g.fillRect(x, y, 3, 3);
  g.fillStyle = kit.trim;
  for (const s of [0, 1]) {
    g.save(); if (s) { g.translate(768, 0); g.scale(-1, 1); }
    g.beginPath(); g.moveTo(60, 300); g.lineTo(112, 330); g.bezierCurveTo(120, 560, 108, 760, 128, 960); g.lineTo(40, 960); g.fill();
    g.restore();
  }
  outline(); g.lineWidth = 34; g.strokeStyle = kit.trim; g.stroke();
  outline(); g.lineWidth = 12; g.strokeStyle = kit.base; g.stroke();
  g.restore();
  g.fillStyle = kit.ink; g.textAlign = "center"; g.textBaseline = "alphabetic";
  fitText(g, name.toUpperCase(), 900, 128, 340);
  g.fillText(name.toUpperCase(), 384, 258);
  const size = fitText(g, String(number), 900, 620, 470);
  const m = g.measureText(String(number));
  g.lineJoin = "round"; g.lineWidth = 16; g.strokeStyle = kit.trim === kit.ink ? "rgba(255,255,255,.92)" : kit.trim;
  const y = 560 + m.actualBoundingBoxAscent / 2 + size * 0.02;
  g.strokeText(String(number), 384, y); g.fillText(String(number), 384, y);
  return texture(c);
}

function buildJersey(lineup) {
  const textures = lineup.map((p, i) => jerseyTexture(p.name, p.count, KITS[p.last ? 0 : i % KITS.length]));
  const geo = new THREE.PlaneGeometry(5.6, 7, 48, 60);
  const base = geo.attributes.position.array.slice();
  const mat = new THREE.MeshStandardMaterial({ map: textures[0], alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.62, metalness: 0.05 });
  const mesh = new THREE.Mesh(geo, mat);
  const group = new THREE.Group();
  group.add(mesh);

  // Smoke: soft noise billboards lit by the rims
  const [c, g] = canvas2d(256, 256);
  const rand = rng(7);
  for (let i = 0; i < 90; i++) {
    const a = rand() * TAU, r = rand() * 74, s = 18 + rand() * 46;
    const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
    const grad = g.createRadialGradient(x, y, 0, x, y, s);
    grad.addColorStop(0, `rgba(255,255,255,${0.05 + rand() * 0.07})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  }
  const smokeTex = new THREE.CanvasTexture(c);
  const puffs = [];
  for (let i = 0; i < 30; i++) {
    const front = i % 5 === 0;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: i % 3 ? "#2b5fc4" : "#c98a1c", rotation: rand() * TAU }));
    group.add(s);
    puffs.push({ s, front, x: (rand() - 0.5) * 24, y: rand() * 5.5, z: front ? 2.6 + rand() : -3 - rand() * 7, v: 0.3 + rand() * 0.9, size: 6 + rand() * 8, r: rand() });
  }

  const key = new THREE.SpotLight("#fff2d8", 300, 60, 0.5, 0.8, 1.5);
  key.position.set(1, 10, 16);
  const rimL = new THREE.SpotLight("#3f7bff", 2200, 60, 0.8, 0.7, 1.9);
  rimL.position.set(-11, 8, -7);
  const rimR = new THREE.SpotLight("#ffb52b", 1800, 60, 0.8, 0.7, 1.9);
  rimR.position.set(12, 7, -6);
  const target = new THREE.Object3D();
  key.target = rimL.target = rimR.target = target;
  group.add(key, rimL, rimR, target);

  return {
    group, textures,
    update(t, slot, index, x, y) {
      if (mat.map !== textures[index]) mat.map = textures[index];
      const local = t - slot.start;
      const k = outExpo(clamp(local / 0.75));
      const side = index % 2 ? 1 : -1;
      mesh.position.set(x, y + (1 - k) * 1.6, 0);
      target.position.set(x, y, 0);
      mesh.rotation.set(0, side * (1 - k) * 2.1 + side * -0.22 + side * local * 0.07, side * (1 - k) * 0.15);
      const p = geo.attributes.position.array;
      const snap = 1 + (1 - k) * 4;
      for (let i = 0; i < p.length; i += 3) {
        const bx = base[i], by = base[i + 1];
        const low = clamp((3.5 - by) / 7);
        p[i + 2] = -0.13 * bx * bx + snap * low * 0.11 * Math.sin(bx * 2.1 + by * 0.9 + t * 1.5) + snap * 0.035 * Math.sin(by * 2.7 - t * 2.1 + bx * 1.3);
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      const hit = Math.exp(-local * 5);
      key.intensity = 300 * smooth(local, 0.02, 0.16) * (1 + hit * 1.4);
      rimL.intensity = 2200 * (1 + hit * 2);
      rimR.intensity = 1800 * (1 + hit * 2);
      for (const q of puffs) {
        q.s.position.set(((q.x + t * q.v + 40) % 26) - 13, q.y + Math.sin(t * 0.3 + q.r * 9) * 0.4, q.z);
        q.s.scale.setScalar(q.size * (1 + hit * 0.25));
        q.s.material.rotation = q.r * TAU + t * 0.06 * (q.r - 0.5);
        q.s.material.opacity = (q.front ? 0.08 : 0.26) * (0.8 + hit * 0.7);
      }
    }
  };
}

// ---------------------------------------------------------------- Scoreboard
const SEGMENTS = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };

function buildScoreboard(name) {
  const group = new THREE.Group();
  const W = 18, H = 9.6, D = 10;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), new THREE.MeshStandardMaterial({ color: "#070b16", roughness: 0.35, metalness: 0.8 }));
  body.position.z = -D / 2 - 0.05;
  group.add(body);
  const trimMat = new THREE.MeshBasicMaterial({ color: glow(GOLD, 1.35) });
  const trim = (x, y, z, w, h, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
    m.position.set(x, y, z);
    group.add(m);
  };
  for (const y of [H / 2, -H / 2]) { trim(0, y, 0, W + 0.14, 0.1, 0.1); for (const s of [-1, 1]) trim(s * W / 2, y, -D / 2, 0.1, 0.1, D); }
  for (const s of [-1, 1]) trim(s * W / 2, 0, 0, 0.1, H, 0.1);
  const cable = new THREE.MeshBasicMaterial({ color: "#16213d" });
  for (const x of [-7, 7]) for (const z of [-1, -9]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 40), cable);
    m.position.set(x, 24.5, z);
    group.add(m);
  }

  const L = 2.05, w = 0.27;
  const hex = new THREE.Shape([[-L / 2 + 0.06, 0], [-L / 2 + w + 0.06, w], [L / 2 - w - 0.06, w], [L / 2 - 0.06, 0], [L / 2 - w - 0.06, -w], [-L / 2 + w + 0.06, -w]].map(([x, y]) => new THREE.Vector2(x, y)));
  const segGeo = new THREE.ShapeGeometry(hex);
  const PLACE = { a: [0, L, 0], b: [L / 2, L / 2, 1], c: [L / 2, -L / 2, 1], d: [0, -L, 0], e: [-L / 2, -L / 2, 1], f: [-L / 2, L / 2, 1], g: [0, 0, 0] };
  const skew = new THREE.Matrix4().makeShear(0, 0, 0.09, 0, 0, 0);
  const face = new THREE.Group();
  face.position.set(0, 1.35, 0.06);
  group.add(face);
  const digits = [-6.2, -3.05, 3.05, 6.2].map((x) => {
    const segs = {};
    for (const [key, [sx, sy, vert]] of Object.entries(PLACE)) {
      const geo = segGeo.clone();
      if (vert) geo.rotateZ(Math.PI / 2);
      geo.translate(sx, sy, 0);
      geo.applyMatrix4(skew);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
      mesh.position.x = x;
      face.add(mesh);
      segs[key] = mesh.material;
    }
    return segs;
  });
  const colon = [0.95, -0.95].map((y) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshBasicMaterial());
    m.position.set(y * 0.09, y, 0);
    face.add(m);
    return m.material;
  });

  const [pc, pg] = canvas2d(2048, 256);
  const panelTex = texture(pc);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 2.075), new THREE.MeshBasicMaterial({ map: panelTex, color: glow("#ffffff", 1.15) }));
  panel.position.set(0, -3.35, 0.06);
  group.add(panel);
  let shown = "";
  const drawPanel = (period, hot, label) => {
    if (shown === period + hot + label) return;
    shown = period + hot + label;
    pg.fillStyle = "#050a18"; pg.fillRect(0, 0, 2048, 256);
    pg.textBaseline = "middle"; pg.textAlign = "left"; pg.fillStyle = "#ded8c8";
    fitText(pg, label, 900, 250, 1050);
    pg.fillText(label, 40, 142);
    pg.textAlign = "right"; pg.fillStyle = hot ? "#ff2a1c" : "#fbbb24";
    fitText(pg, period, 900, 250, 860);
    pg.fillText(period, 2008, 142);
    panelTex.needsUpdate = true;
  };

  const off = new THREE.Color("#0b1228");
  return {
    group,
    update(sec, hot, level, period, blinkOff, label = name.toUpperCase()) {
      drawPanel(period, hot, label);
      const on = glow(hot ? "#ff1408" : "#ffbe2e", (hot ? 0.8 : 1.6) * level);
      const text = String(Math.floor(sec / 60)).padStart(2, "0") + String(sec % 60).padStart(2, "0");
      digits.forEach((segs, i) => {
        const lit = SEGMENTS[text[i]];
        for (const key in segs) segs[key].color.copy(!blinkOff && lit.includes(key) ? on : off);
      });
      for (const m of colon) m.color.copy(blinkOff ? off : on);
      trimMat.color.copy(glow(hot ? "#ff1408" : GOLD, (hot ? 0.7 : 1.35) * level));
      panel.material.color.setScalar(level);
    }
  };
}

function buildConfetti() {
  const N = 1500;
  const rand = rng(11);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.35 }), N);
  const colors = ["#fbbb24", "#fbbb24", "#2f66d0", "#f6f1e4", "#fcd67c"].map((c) => new THREE.Color(c));
  const bits = [];
  for (let i = 0; i < N; i++) {
    mesh.setColorAt(i, colors[Math.floor(rand() * colors.length)]);
    bits.push({ x: (rand() - 0.5) * 46, z: -14 + rand() * 40, y: 25 + rand() * 40, v: 5.5 + rand() * 5, a: rand() * TAU, s: 2 + rand() * 5 });
  }
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let last = -1;
  return {
    mesh,
    update(ct) {
      mesh.visible = ct > 0;
      if (!mesh.visible || ct === last) return;
      last = ct;
      bits.forEach((b, i) => {
        const y = b.y - b.v * ct;
        const landed = y < 0.04;
        const tt = landed ? (b.y - 0.04) / b.v : ct;
        dummy.position.set(b.x + Math.sin(tt * 1.7 + b.a) * 0.9, landed ? 0.04 : y, b.z + Math.cos(tt * 1.3 + b.a) * 0.6);
        dummy.rotation.set(landed ? Math.PI / 2 : tt * b.s + b.a, landed ? 0 : tt * b.s * 0.6, b.a);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

// ---------------------------------------------------------------- Direction
export function wheelRotation(t, open) {
  const a = t - open.ignite;
  if (a <= 0) return 0;
  const T = 5.2, peak = 13; // rad/s
  const k = Math.min(a, T);
  return -(k < 1 ? (peak * k * k) / 2 : peak * 0.5 + peak * (k - 1) - (peak * 0.35 * (k - 1) ** 2) / (2 * (T - 1)));
}

export function createStage(canvas, script, { calm = false } = {}) {
  const { open, lineup, lineupStart, lineupEnd, marks: M } = script;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NoToneMapping; // graded in the film pass instead
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0.0006, 0.0015, 0.0048);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);

  const floor = buildFloor(scene, new THREE.Vector2(1024, 576));
  const { uniforms: crowd, points: crowdPoints } = buildCrowd(scene);
  const { beams, aim } = buildBeams(scene);
  const bridge = buildBridge();
  const wheel = buildWheel(script.wheel);
  bridge.group.position.y = wheel.group.position.y = 10.6;
  const jersey = buildJersey(lineup);
  const board = buildScoreboard(script.copy.name);
  board.group.position.set(0, 13.2, 0);
  const confetti = buildConfetti();
  const clockSet = new THREE.Group();
  const wash = new THREE.DirectionalLight("#fff0cf", 2.2);
  wash.position.set(6, 20, 30);
  clockSet.add(board.group, confetti.mesh, wash, new THREE.HemisphereLight("#7fa4ff", "#1a1206", 0.8));
  scene.add(bridge.group, wheel.group, jersey.group, clockSet);

  const film = createFilm(renderer, scene, camera, floor);
  const bloom = film.glow;

  // How many pixels this machine can draw at 60 frames a second. `tune` finds out; `lowerQuality` corrects it.
  let aspect = 1.78;
  let budget = 1.7e6;
  function resize(exact = 0) {
    const w = innerWidth, h = innerHeight;
    aspect = w / h;
    film.resize(w, h, exact ? Math.sqrt(exact / (w * h)) : Math.min(devicePixelRatio || 1, Math.sqrt(budget / (w * h))));
  }
  resize();

  const impacts = [
    [open.ignite, 0.7], [open.title, 1], ...lineup.map((p) => [p.start, p.last ? 0.7 : 0.28]),
    ...(script.copy.next ? [[M.next, 0.8]] : []),
    ...[0, 1, 2, 3].map((i) => [M.lightsOut + i * 0.9, 0.16])
  ];

  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  let fov = 40;
  const shot = (ex, ey, ez, lx, ly, lz, f = 40) => { eye.set(ex, ey, ez); look.set(lx, ly, lz); fov = f; };
  const warm = new THREE.Color("#ffc65a");
  const beamColor = (i, c) => beams[i].u.uC.value.set(c);
  const acts = createActs({ scene, renderer, script, shot, aim, beams, beamColor, board, clockSet, wash, confetti, textures: jersey.textures, kit: (name, number, side) => jerseyTexture(name, number, KITS[side === "home" ? 0 : 1]), isPortrait: () => aspect < 1 });

  // Dots are sized in pixels, and the floor's reflection has fewer of those than the picture.
  scene.traverse((o) => {
    const size = o.isPoints && o.material.uniforms?.uH;
    if (size) o.onBeforeRender = (_, __, cam) => { size.value = cam === camera ? film.height : film.softHeight; o.material.uniformsNeedUpdate = true; };
  });

  // `drift` keeps the air moving while the film waits for a click: time stands still, the room doesn't.
  function render(t, drift = 0) {
    const live = t + drift;
    const inOpen = t < open.title;
    const inTitle = t >= open.title && t < lineupStart;
    const inLineup = t >= lineupStart && t < lineupEnd;
    const inActs = t >= M.clockEnd;
    const inClock = t >= lineupEnd && !inActs;
    const portrait = aspect < 1;

    bloom.threshold = 0.95;
    bloom.strength = 0.5;
    let fade = 1, occ = 1, level = 1, flash = 0.35, jump = 0, lines = 1, wet = 0, sat = 1, beamLevel = 0;
    for (const b of beams) b.u.uI.value = 0;
    let tint = 0, extraShake = 0, extraFlare = 0;
    floor.visible = true;
    acts.hide();

    bridge.group.visible = inOpen;
    wheel.group.visible = false;
    jersey.group.visible = inLineup;
    clockSet.visible = inClock;

    if (inActs) {
      const a = acts.render(t, live);
      ({ fade, occ, level, flash, jump, lines, wet, sat, tint } = a);
      floor.visible = a.floor;
      extraShake = a.shake;
      extraFlare = a.flare;
      bloom.strength = a.bloom;
      bloom.threshold = a.threshold;
      acts.place(eye);
    } else if (inOpen) {
      const bt = t - open.draw;
      const lit = smooth(t, open.ignite, open.ignite + 0.8);
      bridge.update(bt, t > open.ignite + 0.8); // by then the wheel covers all of it
      const opened = outCubic(prog(t, open.ignite, open.ignite + 1.2));
      const rot = wheelRotation(t, open);
      wheel.update(opened, rot, rot - wheelRotation(t - 1 / 50, open));
      // water under the bridge, until the arena lights come on
      wet = 1 - lit; lines = lit; level = lit; flash = lit * 1.2; jump = lit * 0.6;
      fade = smooth(t, 0.4, 3);
      const drift = prog(t, 0, open.ignite);
      const push = inOut(drift);
      shot(lerp(-14, 0, push), lerp(1.2, 5.5, push), lerp(17, 38, push), lerp(-5, 0, push), lerp(3.4, 8.2, push), 0, 40);
      if (t > open.ignite) {
        const k = prog(t, open.ignite, open.dive);
        shot(Math.sin(k * 1.2) * 9, lerp(5.5, 10.6, k), lerp(38, 24, k), 0, lerp(8.2, 10.6, k), 0, 40);
      }
      if (t > open.dive) {
        const k = inCubic(prog(t, open.dive, open.title));
        shot(lerp(Math.sin(1.2) * 9, 0, k), 10.6, lerp(24, 1.2, k), 0, 10.6, 0, lerp(40, 78, k));
      }
      beams.forEach((b, i) => {
        beamColor(i, i % 3 ? "#7aa5ff" : "#ffc65a");
        aim(i, Math.sin(t * 0.8 + i * 1.7) * 18, 0, Math.cos(t * 0.6 + i) * 12 - 8, 4.2);
        b.u.uI.value = 0.34 * lit;
      });
    } else if (inTitle) {
      const a = t - open.title;
      const out = smooth(t, open.titleEnd - 0.5, open.titleEnd + 0.4);
      shot(Math.sin(a * 0.1) * 12, 4 + a * 0.25, 34 - a * 1.1, 0, 11, 0, 46);
      flash = 1.5 * (1 - out); jump = 1 - out; level = lerp(1.2, 0.55, out);
      beams.forEach((b, i) => {
        beamColor(i, i % 2 ? "#ffc65a" : "#6f9dff");
        const s = outCubic(prog(a, 0, 1.6));
        aim(i, Math.cos(b.a + a * 0.25) * 34 * s, 0, Math.sin(b.a + a * 0.25) * 26 * s, 5);
        b.u.uI.value = lerp(0.6, 0.12, out);
      });
      fade = 1 - smooth(t, lineupStart - 0.35, lineupStart - 0.05);
    } else if (inLineup) {
      const index = lineup.findIndex((p) => t < p.end);
      const slot = lineup[index];
      const local = t - slot.start;
      const side = index % 2 ? 1 : -1;
      const x = portrait ? 0 : 4.1;
      const y = portrait ? 5.6 : 4.6;
      jersey.update(t, slot, index, x, y);
      const push = slot.last ? local * 0.42 : local * 0.35;
      shot(x * 0.35 + side * (1.5 - local * 0.3), slot.last ? 2.2 : 3.1, 12.6 - push, x * 0.35, y - 0.6, 0, 42);
      level = 0.3; flash = 0.6; lines = 0.5; wet = 0.12;
      const hit = Math.exp(-local * 4);
      for (const [i, bx] of [[8, -7], [9, 1], [10, 8]]) {
        beamColor(i, i === 9 ? "#ffd27a" : "#5f92ff");
        aim(i, x + bx * 0.5, 0, -2, 3.6);
        beams[i].u.uI.value = 0.3 + hit * 0.6;
      }
      if (slot.last) fade = 1 - smooth(t, slot.end - 0.9, slot.end - 0.1);
    } else {
      const sec = script.clockAt(t);
      const hot = sec > 2880;
      const frozen = t >= M.oops;
      const period = hot ? script.copy.overtime : script.copy.quarters[Math.min(3, Math.floor(sec / 720))];
      const party = smooth(t, M.regulation - 0.5, M.regulation + 1) * (1 - smooth(t, M.oops, M.oops + 0.5)); // 48:00: the hall warms up
      const cold = smooth(t, M.oops, M.oops + 0.5); // 48:01: and cools down
      const dead = smooth(t, M.verdict - 0.6, M.verdict + 0.6);
      const down = [0, 1, 2, 3].map((i) => (t > M.lightsOut + i * 0.9 ? 0 : 1));
      const lightsOn = (down[0] + down[1] + down[2] + down[3]) / 4;

      board.update(sec, hot, 1 - dead * 0.75, period, false);
      const burst = t - M.regulation;
      confetti.update(burst <= 0 ? 0 : frozen ? M.oops - M.regulation + Math.max(0, t - M.stop - 0.5) * 1.6 : burst);

      const tension = smooth(t, M.arena + 2, M.regulation);
      occ = frozen ? 1.05 - smooth(t, M.oops + 5, M.lightsOut + 1.5) * 1.1 : 1.05;
      level = lerp(frozen ? lerp(0.12, 0.6, lightsOn) : lerp(0.5, 0.85, tension), 1.15, party);
      flash = lerp(frozen ? 0 : 0.25 + tension * 0.35, 0.9, party);
      jump = lerp(frozen ? 0 : tension * 0.15, 0.6, party);
      lines = lerp(0.08, 1, lightsOn);
      sat = lerp(1, 0.88, cold);
      wash.intensity = lerp(2.2, 0.3 + 1.2 * lightsOn, cold);

      beams.forEach((b, i) => {
        beamColor(i, "#83abff");
        if (i % 2) b.u.uC.value.lerp(warm, party);
        const sway = t * 0.5 + b.a;
        aim(i, Math.cos(b.a) * 6 + Math.cos(sway) * 12 * party, 0, Math.sin(b.a) * 5 + Math.sin(sway) * 9 * party, 4 + 0.4 * party);
        b.u.uI.value = lerp((frozen ? 0.2 : 0.16 + tension * 0.18) * down[i % 4], 0.5, party);
      });

      // One unbroken move from the court up to the clock, which ends where the next shot begins. Cuts only once the game refuses to end.
      const shots = [
        (k) => {
          const e = k * k * (3 - 2 * k), turn = -0.75 * (1 - e) + 0.32 * Math.sin(Math.PI * e), r = lerp(34, 22.5, e) - 5.5 * Math.sin(Math.PI * e) ** 2;
          shot(Math.sin(turn) * r, lerp(1.8, 13.2, e), Math.cos(turn) * r, 0, lerp(10.8, 11.9, e) + 0.9 * Math.sin(Math.PI * e), 0, 42);
        },
        (k) => shot(0, 13.2, lerp(22.5, 20.5, k), 0, 11.9, 0, 42),
        (k) => shot(lerp(-20, -15, k), 5, 33, 0, 11.4, 0, 48),
        (k) => shot(lerp(12, 10, k), 2, 33, 0, 11.4, 0, 48),
        (k) => { const e = inOut(k); shot(0, lerp(13.2, 15, e), lerp(19, 13.5, e), 0, lerp(13, 15, e), 0, 42); }
      ];
      const edges = [M.arena, ...M.cuts, M.verdict];
      const cut = t < M.verdict ? clamp(edges.findIndex((e) => t < e) - 1, 0, shots.length - 1) : shots.length - 1;
      shots[cut](prog(t, edges[cut], edges[cut + 1]));

      fade = smooth(t, M.arena, M.arena + 1.4) * (1 - smooth(t, M.verdict - 1.1, M.verdict - 0.2));
      bloom.threshold = lerp(0.72, 0.16, cold);
      bloom.strength = lerp(0.5, 0.38, cold);
    }

    let shake = 0, flare = 0;
    for (const [at, amt] of impacts) {
      const a = t - at;
      if (a < 0 || a > 2) continue;
      shake += amt * Math.exp(-a * 5);
      if (at === open.title) flare += 0.55 * Math.exp(-a * 4);
      else if (at === open.ignite) flare += 0.3 * Math.exp(-a * 4);
    }
    if (inOpen && t > open.dive) flare += 0.5 * inCubic(prog(t, open.dive + 0.3, open.title));
    shake += extraShake;
    flare += extraFlare;
    if (calm) { shake = 0; flare *= 0.3; jump = 0; flash *= 0.2; }
    eye.x += Math.sin(t * 61) * shake * 0.28;
    eye.y += Math.sin(t * 73 + 1) * shake * 0.28;

    if (!calm) { eye.x += Math.sin(drift * 0.35) * 0.3; eye.y += (1 - Math.cos(drift * 0.27)) * 0.12; }

    // Keep the horizontal framing on narrow screens.
    const want = 1.5;
    const half = Math.tan((fov * Math.PI) / 360);
    camera.fov = (Math.atan(aspect < want ? (half * want) / Math.max(aspect, inLineup ? 1.05 : 0.6) : half) * 360) / Math.PI;
    camera.aspect = aspect;
    camera.position.copy(eye);
    camera.up.set(Math.sin(t * 47) * shake * 0.02, 1, 0);
    camera.lookAt(look);
    camera.updateProjectionMatrix();

    crowdPoints.visible = occ > 0.001;
    crowd.uTime.value = live;
    crowd.uOcc.value = occ;
    crowd.uLevel.value = level;
    crowd.uFlash.value = flash;
    crowd.uJump.value = jump;
    const fu = floor.material.uniforms;
    fu.uLines.value = lines;
    fu.uWet.value = wet;
    fu.uTime.value = live;
    const pu = film.uniforms;
    pu.uTime.value = live;
    pu.uFade.value = fade;
    pu.uFlash.value = flare;
    pu.uCA.value = shake * 0.09;
    pu.uSat.value = sat;
    pu.uTint.value = tint;
    if (fade > 0.002 || flare > 0) film.render();
    else film.black();
  }

  return {
    render, resize,
    warm() { for (const tex of jersey.textures) renderer.initTexture(tex); },
    // Times the heaviest moments at two sizes and picks the sharpest picture that still runs smoothly.
    tune(moments) {
      const gl = renderer.getContext(), pixel = new Uint8Array(4);
      const full = Math.min(8.4e6, screen.width * screen.height * (devicePixelRatio || 1) ** 2);
      const cost = (pixels, t) => {
        const times = [];
        for (let i = 0; i < 5; i++) {
          const from = performance.now();
          render(t + i / 60);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the graphics chip to finish
          times.push(performance.now() - from);
        }
        return times.sort((a, b) => a - b)[1];
      };
      const small = 1.2e6, large = Math.max(2.4e6, full);
      const sample = (pixels) => { resize(pixels); return moments.map((t) => cost(pixels, t)); };
      const a = sample(small), b = sample(large);
      const fits = moments.map((_, i) => (b[i] <= FRAME ? large : small + ((large - small) * (FRAME - a[i])) / Math.max(0.1, b[i] - a[i])));
      budget = clamp(Math.min(...fits), 0.8e6, full);
      resize();
      return { budget, full, a, b };
    },
    lowerQuality() {
      if (budget <= 0.8e6) return false;
      budget = Math.max(0.8e6, Math.min(budget, film.height * film.height * aspect) * 0.75);
      resize();
      return true;
    },
    get pixels() { return [renderer.domElement.width, renderer.domElement.height]; }
  };
}
