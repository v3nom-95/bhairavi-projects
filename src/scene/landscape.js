import * as THREE from 'three';
import { boxGeo, blobTexture } from './materials.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TINY = 1e-4;

function noise3(x, y, z) {
  return Math.sin(x * 2.1 + Math.cos(y * 1.7)) * 0.5 + Math.sin(y * 2.7 + z * 1.3) * 0.3 + Math.cos(z * 2.3 + x * 0.9) * 0.2;
}
function blobGeo(r, detail = 3, amp = 0.18, seed = 0) {
  let g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * 1.6 + seed, v.y * 1.6 + seed * 0.7, v.z * 1.6 - seed);
    v.multiplyScalar(1 + n * amp);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function buildLandscape(M, tier = 2) {
  const L = { group: new THREE.Group(), trees: [], bushes: [], stones: [], bollards: [], growers: [] };
  const G = L.group;
  const mesh = (geo, mat, parent, x = 0, y = 0, z = 0, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
    parent.add(m); return m;
  };
  const grow = (o) => { L.growers.push(o); return o; };

  // timber deck in front of the living room
  L.deck = grow(mesh(boxGeo(17.2, 0.45, 2.2, { origin: 'base', texScale: 2.2 }), M.deck, G, 0, 0, 6.7));
  L.deck.scale.z = TINY;
  L.deck.position.z = 5.6;
  L.deck.geometry.translate(0, 0, 1.1);

  // raised pool with stone coping
  L.pool = new THREE.Group();
  G.add(L.pool);
  L.pool.position.set(-2, 0, 9.85);
  const cop = 0.35;
  mesh(boxGeo(10.6, 0.5, cop, { origin: 'base' }), M.coping, L.pool, 0, 0, -2.25 + cop / 2);
  mesh(boxGeo(10.6, 0.5, cop, { origin: 'base' }), M.coping, L.pool, 0, 0, 2.25 - cop / 2);
  mesh(boxGeo(cop, 0.5, 4.5 - cop * 2, { origin: 'base' }), M.coping, L.pool, -5.3 + cop / 2, 0, 0);
  mesh(boxGeo(cop, 0.5, 4.5 - cop * 2, { origin: 'base' }), M.coping, L.pool, 5.3 - cop / 2, 0, 0);
  L.pool.scale.y = TINY;
  grow(L.pool);

  L.waterMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uDay: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uNight; uniform float uDay;
      varying vec2 vUv; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = vW.xz * 1.4;
        float c = 0.0;
        c += n(p + vec2(uTime*0.35, uTime*0.2));
        c += n(p*2.1 - vec2(uTime*0.25, -uTime*0.3)) * 0.5;
        float caustic = pow(1.0 - abs(c - 0.75) * 1.6, 6.0);
        vec3 deep = vec3(0.03, 0.28, 0.36), shallow = vec3(0.22, 0.62, 0.68);
        float edge = smoothstep(0.0, 0.12, min(min(vUv.x, 1.0-vUv.x), min(vUv.y, 1.0-vUv.y)));
        vec3 day = mix(shallow, deep, edge) + caustic * 0.35;
        vec3 night = mix(vec3(0.1,0.85,1.0), vec3(0.0,0.25,0.4), edge*0.8) * 1.6 + caustic * vec3(0.4,0.9,1.0) * 1.2;
        vec3 col = mix(day * mix(0.55, 1.0, uDay), night, uNight);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  L.water = mesh(new THREE.BoxGeometry(9.9, 0.45, 3.8), L.waterMat, L.pool, 0, 0.225, 0, false);
  L.water.geometry.translate(0, 0.225, 0);
  L.water.position.y = 0;
  L.water.scale.y = TINY;
  grow(L.water);
  L.poolLight = new THREE.PointLight('#5fe0ff', 0, 10, 2);
  L.poolLight.position.set(-2, 0.75, 9.85);

  // stepping-stone path to the front door
  for (let i = 0; i < 10; i++) {
    const s = mesh(boxGeo(1.1, 0.06, 0.55, { origin: 'base' }), M.path, G, 5.6 + Math.sin(i * 0.7) * 0.25, 0.0, 8.4 + i * 0.85);
    s.scale.setScalar(TINY);
    L.stones.push(grow(s));
  }

  // garden bollards
  const bollardSpots = [[4.3, 9.5], [7.0, 11.2], [4.3, 13.0], [7.0, 14.8], [-8.3, 12.8], [4.0, 12.6], [-12.5, 3], [11.5, 2]];
  for (const [x, z] of bollardSpots) {
    const b = new THREE.Group();
    mesh(boxGeo(0.14, 0.6, 0.14, { origin: 'base' }), M.blackMetal, b, 0, 0, 0);
    mesh(boxGeo(0.12, 0.08, 0.12, { origin: 'base' }), M.led, b, 0, 0.45, 0, false);
    b.position.set(x, 0, z);
    b.scale.setScalar(TINY);
    G.add(b);
    L.bollards.push(grow(b));
  }

  // trees
  const leafMats = [M.leaf, M.leaf2, M.leaf3];
  const aoMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: tier === 0 ? 0.42 : 0.22, depthWrite: false, color: '#000000' });
  const treeSpots = [
    [-15, -4, 1.25, 0], [-14, -0.5, 0.9, 1], [-25, 11, 1.35, 0], [14.5, -6, 1.3, 0], [15.5, 5.5, 1.05, 0],
    [12, 13, 0.9, 0], [-6, -11, 1.1, 0], [7, -11.5, 1.25, 0], [20, -13, 1.4, 0], [-21, -12, 1.5, 0],
    [-11, -8.5, 1.0, 1], [-12.5, 12.5, 0.9, 1], [11.6, -9, 1.0, 1], [12.4, 9.2, 0.85, 1], [1, -12.5, 0.95, 1],
    [24, 2, 1.6, 0], [-24, 3, 1.5, 0],
  ];
  treeSpots.forEach(([x, z, s, type], i) => {
    const t = new THREE.Group();
    if (type === 0) {
      mesh(new THREE.CylinderGeometry(0.12, 0.2, 2.6, 10), M.bark, t, 0, 1.3, 0);
      const b1 = mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.2, 8), M.bark, t, 0.35, 2.4, 0);
      b1.rotation.z = -0.6;
      const blobs = [[0, 3.6, 0, 1.6], [1.0, 3.2, 0.4, 1.1], [-0.9, 3.3, -0.3, 1.15], [0.2, 4.4, -0.5, 1.05], [-0.3, 3.0, 0.9, 0.9]];
      blobs.forEach(([bx, by, bz, br], j) => mesh(blobGeo(br, 4, 0.2, i * 3 + j), leafMats[(i + j) % 3], t, bx, by, bz));
    } else {
      mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.8, 8), M.bark, t, 0, 0.4, 0);
      const c = mesh(blobGeo(1, 4, 0.12, i), M.leaf3, t, 0, 2.6, 0);
      c.scale.set(0.75, 2.4, 0.75);
    }
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), aoMat);
    ao.rotation.x = -Math.PI / 2; ao.position.y = 0.02; ao.renderOrder = 1;
    t.add(ao);
    t.position.set(x, 0, z);
    t.rotation.y = i * 1.7;
    t.userData.s = s;
    t.scale.setScalar(TINY);
    G.add(t);
    L.trees.push(grow(t));
  });

  // bushes / planting along the house
  const bushSpots = [];
  for (let x = -9.4; x <= 9.4; x += 1.15) bushSpots.push([x, -6.4]);
  for (let z = -5; z <= 4; z += 1.3) { bushSpots.push([-9.4, z]); bushSpots.push([9.4 + (z < -1 ? 1.8 : 0), z]); }
  bushSpots.push([-8.3, 11.6], [3.9, 7.9], [3.6, 11.3], [-8.1, 8.2]);
  bushSpots.forEach(([x, z], i) => {
    const b = mesh(blobGeo(0.55 + (i % 3) * 0.12, 3, 0.22, i * 1.3), leafMats[i % 3], G, x, 0.35, z);
    b.scale.setScalar(TINY);
    b.userData.s = 0.9 + ((i * 37) % 10) / 25;
    L.bushes.push(grow(b));
  });

  // instanced grass
  const COUNT = 0; // grass blades disabled: the shaded lawn reads smoother
  const blade = new THREE.ConeGeometry(0.06, 0.32, 4);
  blade.translate(0, 0.16, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
  L.grass = new THREE.InstancedMesh(blade, grassMat, COUNT);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const col = new THREE.Color();
  let k = 0;
  while (k < COUNT) {
    const a = Math.random() * Math.PI * 2, r = 4 + Math.pow(Math.random(), 0.7) * 30;
    const x = Math.cos(a) * r, z = Math.sin(a) * r + 2;
    if (x > -9.8 && x < 11.2 && z > -7 && z < 12.3) continue;
    if (x > 4.4 && x < 7.4 && z > 7 && z < 17) continue;
    e.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4);
    q.setFromEuler(e);
    const s = 0.6 + Math.random() * 0.9;
    m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s * (0.7 + Math.random() * 0.8), s));
    L.grass.setMatrixAt(k, m4);
    col.setHSL(0.24 + Math.random() * 0.06, 0.35 + Math.random() * 0.2, 0.22 + Math.random() * 0.14);
    L.grass.setColorAt(k, col);
    k++;
  }
  L.grass.receiveShadow = true;
  L.grassGroup = new THREE.Group();
  if (COUNT) L.grassGroup.add(L.grass);
  L.grassGroup.scale.y = TINY;
  G.add(L.grassGroup);
  grow(L.grassGroup);

  return L;
}
