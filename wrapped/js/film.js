// The last mile of every frame: anti-aliased scene → glow → grade → screen.
// The glow and the floor's reflection keep a fixed size, so extra resolution only pays for sharpness.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const SOFT_PIXELS = 1.7e6; // blurry things are drawn as if the frame had this many pixels

// The library's glow, minus its last full-screen pass: the film shader adds the glow itself.
class Glow extends UnrealBloomPass {
  constructor() {
    super(new THREE.Vector2(512, 288), 0.5, 0.65, 0.95);
    const high = this.materialHighPassFilter;
    high.uniforms.uTap = { value: new THREE.Vector2() };
    high.fragmentShader = high.fragmentShader
      .replace("void main() {", `uniform vec2 uTap;
        // Cap what feeds the glow: very hot pixels would otherwise print the blur kernel as a visible box.
        vec3 tap(vec2 uv){ vec3 c = texture2D( tDiffuse, uv ).rgb; return c * min( 1., 5. / max( max( c.r, c.g ), max( c.b, .001 ) ) ); }
        void main() {`)
      .replace(/vec4 texel = texture2D\( tDiffuse, vUv \);/, "vec4 texel = vec4( .25 * ( tap( vUv + uTap ) + tap( vUv - uTap ) + tap( vUv + vec2( uTap.x, -uTap.y ) ) + tap( vUv + vec2( -uTap.x, uTap.y ) ) ), 1. );");
  }
  from(renderer, source) {
    const draw = (material, target) => { this.fsQuad.material = material; renderer.setRenderTarget(target); this.fsQuad.render(renderer); };
    const b = this.renderTargetBright;
    this.highPassUniforms.tDiffuse.value = source;
    this.highPassUniforms.luminosityThreshold.value = this.threshold;
    this.materialHighPassFilter.uniforms.uTap.value.set(0.25 / b.width, 0.25 / b.height);
    draw(this.materialHighPassFilter, b);
    let input = b.texture;
    for (let i = 0; i < this.nMips; i++) {
      const blur = this.separableBlurMaterials[i];
      blur.uniforms.colorTexture.value = input;
      blur.uniforms.direction.value = UnrealBloomPass.BlurDirectionX;
      draw(blur, this.renderTargetsHorizontal[i]);
      blur.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      blur.uniforms.direction.value = UnrealBloomPass.BlurDirectionY;
      draw(blur, this.renderTargetsVertical[i]);
      input = this.renderTargetsVertical[i].texture;
    }
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    draw(this.compositeMaterial, this.renderTargetsHorizontal[0]);
    return this.renderTargetsHorizontal[0].texture;
  }
}

const shader = () => new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false,
  uniforms: { tDiffuse: { value: null }, tGlow: { value: null }, uTime: { value: 0 }, uFade: { value: 1 }, uFlash: { value: 0 }, uCA: { value: 0 }, uSat: { value: 1 }, uTint: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse,tGlow; uniform float uTime,uFade,uFlash,uCA,uSat,uTint; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    // Rolls highlights off without shifting the gold towards green or white, then encodes for the screen.
    vec3 grade(vec3 c){
      c=max(c,0.)*1.06; float p=max(c.r,max(c.g,c.b)); c*=p/(p+.012);
      if(p>.76){ float n=1.-.0576/(p-.52); c*=n/p; c=mix(vec3(n),c,1./(.15*(p-n)+1.)); }
      return mix(c*12.92, 1.055*pow(max(c,1e-5),vec3(1./2.4))-.055, step(.0031308,c));
    }
    void main(){
      vec2 d=vUv-.5; float r2=dot(d,d);
      vec2 o=d*r2*(.012+uCA);
      vec3 c=grade(vec3(texture2D(tDiffuse,vUv+o).r, texture2D(tDiffuse,vUv).g, texture2D(tDiffuse,vUv-o).b) + texture2D(tGlow,vUv).rgb);
      c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,uSat);
      c=mix(c,dot(c,vec3(.3,.59,.11))*vec3(1.16,.92,.62),uTint);
      c*=1.-smoothstep(.16,.62,r2)*.75;
      c+=uFlash*vec3(1.,.86,.55);
      c*=uFade;
      c+=(h(vUv*vec2(917.,613.)+fract(uTime)*7.)-.5)*.035*uFade;
      gl_FragColor=vec4(c,1.);
    }`
});

export function createFilm(renderer, scene, camera, floor) {
  // A compact HDR format: half the memory traffic of the usual one, and film grain hides its coarser steps.
  const frame = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, format: THREE.RGBFormat, internalFormat: "R11F_G11F_B10F", samples: 2 });
  const glow = new Glow();
  const material = shader();
  const quad = new FullScreenQuad(material);
  const film = {
    glow, uniforms: material.uniforms,
    height: 16, softHeight: 16, // in pixels: the picture itself, and the soft layers behind it
    resize(w, h, dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      const W = renderer.domElement.width, H = renderer.domElement.height;
      const soft = Math.min(1, Math.sqrt(SOFT_PIXELS / (W * H)));
      frame.setSize(W, H);
      glow.setSize(W * soft, H * soft);
      floor.getRenderTarget().setSize(Math.round(W * soft * 0.4), Math.round(H * soft * 0.4));
      film.height = H;
      film.softHeight = H * soft;
    },
    render() {
      renderer.setRenderTarget(frame);
      renderer.render(scene, camera);
      material.uniforms.tDiffuse.value = frame.texture;
      material.uniforms.tGlow.value = glow.from(renderer, frame.texture);
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    black() { renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 1); renderer.clear(); }
  };
  return film;
}
