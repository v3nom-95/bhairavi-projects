import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

const C = (h) => new THREE.Color(h);
const srgb = (h) => { const c = new THREE.Color(h); c.convertLinearToSRGB(); return new THREE.Vector3(c.r, c.g, c.b); };

/* ------------------------------------------------------------------
   Device tier: 0 = low-end, 1 = mid / mobile, 2 = desktop GPU
------------------------------------------------------------------- */
export function detectTier() {
  const coarse = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  } catch (e) { /* ignore */ }
  const weakGpu = /swiftshader|llvmpipe|software|mali-[24t]|adreno \(tm\) [2-5]\d\d|powervr|intel.*(hd|uhd) graphics [2-6]\d{2}\b/i.test(gpu);
  const q = new URLSearchParams(location.search).get('quality');
  if (q === 'low') return 0;
  if (q === 'high') return 2;
  if (weakGpu || cores <= 2 || mem <= 2) return 0;
  if (coarse || cores <= 4 || mem <= 4) return 1;
  return 2;
}

/* The four looks the scene blends between */
const PAL = {
  paper:  { top: C('#ece6da'), hor: C('#ece6da'), bot: C('#ece6da'), hemiS: C('#ffffff'), hemiG: C('#d8d0c0'), sun: C('#fff6ea') },
  model:  { top: C('#cbc8c2'), hor: C('#e8e4dc'), bot: C('#d3cec5'), hemiS: C('#ffffff'), hemiG: C('#b9b2a4'), sun: C('#fff3e4') },
  golden: { top: C('#86a3bf'), hor: C('#f1d3ae'), bot: C('#b4ab95'), hemiS: C('#dbe8f5'), hemiG: C('#7d7356'), sun: C('#ffd9ac') },
  dusk:   { top: C('#060a18'), hor: C('#8a5545'), bot: C('#0e0c10'), hemiS: C('#3a4c78'), hemiG: C('#1a1410'), sun: C('#ff8a55') },
};

export function createWorld(canvas, labelsEl, tier) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  const dprCap = [1, 1.5, 2][tier];
  const dprMin = [0.65, 0.75, 1][tier];
  let dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = tier > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const labelRenderer = new CSS2DRenderer({ element: labelsEl });
  labelRenderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.05, 900);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.fog = new THREE.Fog(PAL.paper.hor.clone(), 60, 175);

  /* ---------- sky dome ---------- */
  const skyU = {
    uTop: { value: PAL.paper.top.clone() }, uHor: { value: PAL.paper.hor.clone() }, uBot: { value: PAL.paper.bot.clone() },
    uSunDir: { value: new THREE.Vector3(-0.6, 0.2, 0.7).normalize() }, uSunCol: { value: C('#ffb27a') }, uSunAmt: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */`
        uniform vec3 uTop, uHor, uBot, uSunDir, uSunCol; uniform float uSunAmt; varying vec3 vD;
        void main(){
          float y = vD.y;
          vec3 c = y > 0.0 ? mix(uHor, uTop, pow(smoothstep(0.0, 0.34, y), 0.65)) : mix(uHor, uBot, smoothstep(0.0, 0.12, -y));
          float s = max(dot(normalize(vD), uSunDir), 0.0);
          c += uSunCol * (pow(s, 6.0) * 0.28) * uSunAmt;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.renderOrder = -1;
  scene.add(sky);

  /* ---------- ground: drawing paper → model base → lawn ---------- */
  const groundU = {
    uPaper: { value: 1 }, uLawn: { value: 0 },
    uPaperCol: { value: srgb('#efe9dd') }, uGridCol: { value: srgb('#9fb1bd') },
  };
  const groundMat = new THREE.MeshStandardMaterial({ color: '#d4cfc6', roughness: 0.95 });
  groundMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, groundU);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vGW; uniform float uPaper; uniform float uLawn; uniform vec3 uPaperCol; uniform vec3 uGridCol;
        float gHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float gNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(gHash(i),gHash(i+vec2(1,0)),f.x), mix(gHash(i+vec2(0,1)),gHash(i+vec2(1,1)),f.x), f.y); }
        // anti-aliased grid line that fades out before it can shimmer
        float gridL(vec2 p, float s){
          vec2 q = p / s; vec2 fw = fwidth(q);
          vec2 g = abs(fract(q - 0.5) - 0.5) / max(fw, vec2(1e-4));
          float l = 1.0 - min(min(g.x, g.y), 1.0);
          return l * (1.0 - smoothstep(0.12, 0.42, max(fw.x, fw.y)));
        }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        {
          vec2 p = vGW.xz;
          float n = gNoise(p * 0.35) * 0.6 + gNoise(p * 1.7) * 0.4;
          vec3 site = diffuseColor.rgb * (0.94 + n * 0.1);
          site = mix(site, site * 0.82, gridL(p, 1.0) * 0.35 + gridL(p, 5.0) * 0.5);
          vec3 lawn = mix(vec3(0.11, 0.18, 0.065), vec3(0.2, 0.28, 0.1), n);
          float far = smoothstep(34.0, 64.0, length(p - vec2(0.0, 2.0)));
          lawn = mix(lawn, vec3(0.2, 0.19, 0.13), far * 0.55);
          diffuseColor.rgb = mix(site, lawn, uLawn);
        }`)
      .replace('#include <dithering_fragment>', /* glsl */`#include <dithering_fragment>
        if (uPaper > 0.001) {
          vec2 p = vGW.xz;
          float fib = gNoise(p * 7.0) * 0.45 + gNoise(p * 29.0) * 0.35 + gNoise(p * 1.1) * 0.2;
          vec3 paper = uPaperCol * (0.972 + fib * 0.045);
          paper = mix(paper, uGridCol, gridL(p, 1.0) * 0.16 + gridL(p, 5.0) * 0.3);
          paper *= mix(0.9, 1.0, smoothstep(75.0, 14.0, length(p)));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, paper, uPaper);
        }`);
  };
  const ground = new THREE.Mesh(new THREE.CircleGeometry(260, 72), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /* ---------- lights ---------- */
  const hemi = new THREE.HemisphereLight('#ffffff', '#b9b2a4', 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3e4', 2.2);
  sun.castShadow = tier > 0;
  const sm = tier === 2 ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  const sc = sun.shadow.camera;
  sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 120;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  /* ---------- atmosphere ---------- */
  const tmp = { top: C('#000'), hor: C('#000'), bot: C('#000'), hemiS: C('#000'), hemiG: C('#000'), sun: C('#000') };
  const sunModel = new THREE.Vector3(16, 30, 18);
  const sunGolden = new THREE.Vector3(-26, 16, 22);
  const sunDusk = new THREE.Vector3(-34, 6, 14);
  const L = THREE.MathUtils.lerp;

  function setAtmosphere({ paper, day, dusk }) {
    for (const k of Object.keys(tmp)) tmp[k].copy(PAL.model[k]).lerp(PAL.golden[k], day).lerp(PAL.dusk[k], dusk).lerp(PAL.paper[k], paper);
    skyU.uTop.value.copy(tmp.top); skyU.uHor.value.copy(tmp.hor); skyU.uBot.value.copy(tmp.bot);
    scene.fog.color.copy(tmp.hor);
    hemi.color.copy(tmp.hemiS); hemi.groundColor.copy(tmp.hemiG);
    hemi.intensity = L(L(L(0.85, 0.8, day), 0.22, dusk), 1.0, paper);
    sun.color.copy(tmp.sun);
    sun.intensity = L(L(L(2.1, 2.7, day), 0.8, dusk), 1.4, paper);
    sun.position.copy(sunModel).lerp(sunGolden, day).lerp(sunDusk, dusk);
    skyU.uSunDir.value.copy(sun.position).normalize();
    skyU.uSunCol.value.copy(tmp.sun);
    skyU.uSunAmt.value = Math.max(day * 0.5, dusk * 0.8) * (1 - paper);
    scene.environmentIntensity = L(L(L(0.55, 0.6, day), 0.16, dusk), 0.6, paper);
    renderer.toneMappingExposure = L(L(0.9, 0.95, day), 1.05, dusk);
    groundU.uPaper.value = paper;
  }

  /* ---------- adaptive resolution (keeps low-end devices smooth) ---------- */
  let acc = 0, frames = 0, good = 0;
  function adapt(dtMs) {
    acc += dtMs; frames++;
    if (frames < 45) return;
    const avg = acc / frames; acc = 0; frames = 0;
    if (avg > 24 && dpr > dprMin) { dpr = Math.max(dprMin, dpr - 0.15); good = 0; applySize(); }
    else if (avg < 15) { if (++good >= 4 && dpr < Math.min(window.devicePixelRatio || 1, dprCap)) { dpr = Math.min(dprCap, dpr + 0.1); good = 0; applySize(); } }
    else good = 0;
  }
  function applySize() {
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function resize() {
    applySize();
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }

  return { renderer, scene, camera, labelRenderer, sky, ground, groundU, sun, hemi, setAtmosphere, resize, adapt };
}
