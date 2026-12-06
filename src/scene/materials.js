import * as THREE from 'three';

/* ------------------------------------------------------------------
   Shared uniforms for the "construction" shader.
   Everything above uRevealY is drawn as an architect's model:
   white card with crisp ink edges (solid ink when uPoche = 1, which is
   how walls read on the paper plan). Below uRevealY the real material
   shows. A thin brass line marks the boundary — no glow.
   Colours are display-space (sRGB) because the canvas is drawn directly.
------------------------------------------------------------------- */
const srgb = (h) => { const c = new THREE.Color(h); c.convertLinearToSRGB(); return new THREE.Vector3(c.r, c.g, c.b); };
export const construct = {
  uRevealY: { value: -2 },
  uPoche: { value: 1 },
  uInk: { value: srgb('#2b2723') },
  uClay: { value: new THREE.Color('#f4f1ea') },
  uBand: { value: srgb('#b8914f') },
};

export function patchConstruct(mat) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uRevealY: construct.uRevealY, uPoche: construct.uPoche, uInk: construct.uInk, uClay: construct.uClay, uBand: construct.uBand,
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aEdge;
varying vec3 vBpW;
varying vec2 vBpE;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vBpW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vBpE = aEdge;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vBpW;
varying vec2 vBpE;
uniform float uRevealY;
uniform float uPoche;
uniform vec3 uInk;
uniform vec3 uClay;
uniform vec3 uBand;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
bool bpSketch = vBpW.y > uRevealY;
if (bpSketch) diffuseColor.rgb = uClay;`)
      .replace('#include <dithering_fragment>', /* glsl */`#include <dithering_fragment>
        vec2 bpFw = max(fwidth(vBpE), vec2(1e-5));
        vec2 bpE2 = min(vBpE, 1.0 - vBpE) / bpFw;
        float bpEdge = 1.0 - smoothstep(0.35, 1.35, min(bpE2.x, bpE2.y));
        if (bpSketch) {
          vec3 bpC = mix(gl_FragColor.rgb, uInk, uPoche * 0.94);
          gl_FragColor.rgb = mix(bpC, uInk, bpEdge * 0.9);
        }
        float bpBand = 1.0 - smoothstep(0.02, 0.09, abs(vBpW.y - uRevealY));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uBand, bpBand * 0.9);
      `);
  };
  mat.customProgramCacheKey = () => 'construct-v2';
  return mat;
}

/* ------------------------------------------------------------------
   Box geometry with two UV sets:
   - aEdge: 0..1 per face (for hologram outlines)
   - uv:    metric (scaled by face size / texScale) so textures tile
   origin: 'min' puts the box corner at 0,0 on x & y (z centered)
------------------------------------------------------------------- */
export function boxGeo(w, h, d, { texScale = 1, origin = 'center' } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  g.setAttribute('aEdge', uv.clone());
  // face order: +x, -x, +y, -y, +z, -z ; 4 verts each
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0] / texScale, uv.getY(i) * dims[f][1] / texScale);
    }
  }
  if (origin === 'min') g.translate(w / 2, h / 2, 0);
  else if (origin === 'base') g.translate(0, h / 2, 0);
  return g;
}

/* ------------------------------------------------------------------
   Procedural canvas textures
------------------------------------------------------------------- */
function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(repeat, repeat);
  return t;
}

const rand = (() => { let s = 1337; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

function woodTex(base, dark, planks = 6) {
  return canvasTex(512, (ctx, S) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, S, S);
    const ph = S / planks;
    for (let p = 0; p < planks; p++) {
      const shade = (rand() - 0.5) * 26;
      ctx.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 230 : 0},${shade > 0 ? 200 : 0},${Math.abs(shade) / 255})`;
      ctx.fillRect(0, p * ph, S, ph);
      for (let i = 0; i < 26; i++) {
        const y = p * ph + rand() * ph;
        ctx.strokeStyle = dark; ctx.globalAlpha = 0.05 + rand() * 0.12; ctx.lineWidth = 0.6 + rand() * 1.6;
        ctx.beginPath(); ctx.moveTo(0, y);
        for (let x = 0; x <= S; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.01 + p * 3 + i) * 2.4);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.5; ctx.fillStyle = dark; ctx.fillRect(0, p * ph, S, 1.5);
      const off = rand() * S; ctx.fillRect(off, p * ph, 1.5, ph);
      ctx.globalAlpha = 1;
    }
  });
}

function stoneTex() {
  return canvasTex(512, (ctx, S) => {
    ctx.fillStyle = '#2c2925'; ctx.fillRect(0, 0, S, S);
    let y = 0;
    while (y < S) {
      const h = 14 + rand() * 22; let x = -rand() * 60;
      while (x < S) {
        const w = 50 + rand() * 110; const l = 70 + rand() * 40;
        ctx.fillStyle = `hsl(32, ${6 + rand() * 6}%, ${l * 0.42}%)`;
        ctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
        ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x + 1.5, y + 1.5, w - 3, 2);
        x += w;
      }
      y += h;
    }
  });
}

function marbleTex() {
  return canvasTex(512, (ctx, S) => {
    ctx.fillStyle = '#f2efea'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 22; i++) {
      ctx.strokeStyle = `rgba(${120 + rand() * 40},${115 + rand() * 30},${110},${0.08 + rand() * 0.25})`;
      ctx.lineWidth = 0.5 + rand() * 2.2;
      ctx.beginPath(); let x = rand() * S, y = 0; ctx.moveTo(x, y);
      while (y < S) { x += (rand() - 0.45) * 40; y += 10 + rand() * 30; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
}

function plasterTex() {
  return canvasTex(256, (ctx, S) => {
    ctx.fillStyle = '#ebe6dd'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '90,80,70'},${rand() * 0.05})`;
      ctx.fillRect(rand() * S, rand() * S, 2, 2);
    }
  });
}

/* ------------------------------------------------------------------
   Material library
------------------------------------------------------------------- */
export function createMaterials() {
  const T = {
    oak: woodTex('#a77b52', '#4a2f1a', 6),
    deck: woodTex('#7b5438', '#2f1d10', 8),
    fin: woodTex('#8a5a35', '#3b2312', 3),
    stone: stoneTex(),
    marble: marbleTex(),
    plaster: plasterTex(),
  };
  T.marble.repeat.set(0.5, 0.5);

  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    // structural (patched with the hologram construct shader)
    plaster: patchConstruct(std({ color: '#f0ebe2', map: T.plaster, roughness: 0.88 })),
    concrete: patchConstruct(std({ color: '#b9b3a8', roughness: 0.92 })),
    slab: patchConstruct(std({ color: '#e7e1d6', map: T.plaster, roughness: 0.85 })),
    stone: patchConstruct(std({ color: '#ffffff', map: T.stone, roughness: 0.82 })),
    cladding: patchConstruct(std({ color: '#d6c4b0', map: T.fin, roughness: 0.62 })),
    floor: patchConstruct(std({ color: '#ffffff', map: T.oak, roughness: 0.5 })),
    frame: patchConstruct(std({ color: '#1b1b1d', roughness: 0.4, metalness: 0.6 })),

    // finishing materials
    fin: std({ color: '#dccbb8', map: T.fin, roughness: 0.55 }),
    deck: std({ color: '#ffffff', map: T.deck, roughness: 0.7 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#a9c4cf', metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0,
      envMapIntensity: 1.4, depthWrite: false,
    }),
    rail: new THREE.MeshPhysicalMaterial({
      color: '#cfe3ea', roughness: 0.05, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
    }),
    door: std({ color: '#ffffff', map: T.fin, roughness: 0.45 }),
    brass: std({ color: '#d4ad6c', metalness: 1, roughness: 0.22 }),
    blackMetal: std({ color: '#151516', metalness: 0.7, roughness: 0.35 }),
    walnut: std({ color: '#ffffff', map: woodTex('#5e3d26', '#24150b', 4), roughness: 0.45 }),
    oak: std({ color: '#ffffff', map: T.oak, roughness: 0.5 }),
    marble: std({ color: '#ffffff', map: T.marble, roughness: 0.18 }),
    fabricLight: std({ color: '#d9d1c4', roughness: 0.95 }),
    fabricWarm: std({ color: '#b98a64', roughness: 0.92 }),
    fabricDark: std({ color: '#3a3936', roughness: 0.95 }),
    fabricGreen: std({ color: '#5d6b55', roughness: 0.95 }),
    linen: std({ color: '#efebe4', roughness: 0.9 }),
    rug: std({ color: '#b5a690', roughness: 1 }),
    rug2: std({ color: '#6f6559', roughness: 1 }),
    cabinet: std({ color: '#2a2826', roughness: 0.55 }),
    ceramic: std({ color: '#f7f6f3', roughness: 0.12 }),
    blackGlass: std({ color: '#0b0b0c', roughness: 0.08, metalness: 0.2 }),
    mirror: std({ color: '#d8dde0', metalness: 1, roughness: 0.02 }),
    plantPot: std({ color: '#cfc6b8', roughness: 0.9 }),
    leaf: std({ color: '#4a6339', roughness: 0.85 }),
    leaf2: std({ color: '#5e7745', roughness: 0.85 }),
    leaf3: std({ color: '#3b5233', roughness: 0.85 }),
    bark: std({ color: '#4a3a2c', roughness: 1 }),
    coping: std({ color: '#d9d3c7', roughness: 0.75 }),
    path: std({ color: '#a59d91', roughness: 0.9 }),

    // emissive lights (intensity driven by the timeline)
    bulb: std({ color: '#fff3dc', emissive: '#ffcf8a', emissiveIntensity: 0 }),
    shade: std({ color: '#efe6d6', emissive: '#ffbf75', emissiveIntensity: 0, roughness: 0.9 }),
    fire: std({ color: '#ff9a3c', emissive: '#ff7a1a', emissiveIntensity: 0 }),
    led: std({ color: '#fff0d6', emissive: '#ffd49a', emissiveIntensity: 0 }),
    water: new THREE.MeshPhysicalMaterial({ color: '#bfe8ff', transparent: true, opacity: 0.6, roughness: 0, transmission: 0, emissive: '#8fdcff', emissiveIntensity: 0.4 }),
  };
  return { M, T };
}

/* Soft radial blob used for cheap contact shadows / ambient occlusion */
let _blob;
export function blobTexture() {
  if (_blob) return _blob;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(0,0,0,1)');
  r.addColorStop(0.45, 'rgba(0,0,0,0.55)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  _blob = new THREE.CanvasTexture(c);
  return _blob;
}
