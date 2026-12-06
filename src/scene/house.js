import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { boxGeo, blobTexture } from './materials.js';

const TINY = 1e-4;

/*
  House layout (metres). x → right, z → toward the street (front), y ↑
  Ground floor  : x -8..8,  z -5..5   (on a 0.45 m plinth)
  First floor   : x -5..10, z -5.5..3.5 (2 m cantilever to the right)
  Roof          : x -5.6..10.6, z -6.1..4.3
*/
export function buildHouse(M, tier = 2) {
  const root = new THREE.Group();
  const site = new THREE.Group();
  const gf = new THREE.Group();
  const ff = new THREE.Group();
  const roof = new THREE.Group();
  root.add(site, gf, ff, roof);
  gf.position.y = 0.02;
  ff.position.y = 3.65;
  roof.position.y = 6.95;

  const R = {
    root, site, gf, ff, roof,
    gfWalls: [], ffWalls: [], frames: [], doors: [], fins: [], rails: [],
    gfItems: [], ffItems: [], stairs: [], lights: [], growers: [],
    planLines: [], roomLabels: [], callouts: [], ilabels: [],
  };
  const planMat = new THREE.LineBasicMaterial({ color: '#3a3530', transparent: true, opacity: 0, depthWrite: false });
  R.planMat = planMat;

  /* ---------------- helpers ---------------- */
  const mesh = (geo, mat, parent, x = 0, y = 0, z = 0, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const rb = (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2));
  const cyl = (rt, rb_, h, seg = 24) => new THREE.CylinderGeometry(rt, rb_, h, seg);
  const grow = (o) => { R.growers.push(o); return o; };

  const line = (parent, pts) => {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p)));
    const l = new THREE.Line(g, planMat);
    l.renderOrder = 2;
    parent.add(l);
    return l;
  };
  const rectLine = (parent, x1, z1, x2, z2, y = 0.05) => line(parent, [[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2], [x1, y, z1]]);
  const circLine = (parent, cx, cz, r, y = 0.05) => {
    const p = [];
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; p.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]); }
    return line(parent, p);
  };

  /* ---------------- walls ---------------- */
  function addWindow(g, x0, w, sill, head) {
    const f = 0.06, d = 0.12, hh = head - sill;
    const parts = [
      [boxGeo(f, hh, d, { origin: 'min' }), x0, sill],
      [boxGeo(f, hh, d, { origin: 'min' }), x0 + w - f, sill],
      [boxGeo(w, f, d, { origin: 'min' }), x0, sill],
      [boxGeo(w, f, d, { origin: 'min' }), x0, head - f],
    ];
    if (w > 2.2) parts.push([boxGeo(f * 0.8, hh, d, { origin: 'min' }), x0 + w / 2 - f * 0.4, sill]);
    for (const [geo, x, y] of parts) R.frames.push(mesh(geo, M.frame, g, x, y, 0));
    mesh(boxGeo(w - 2 * f, hh - 2 * f, 0.02, { origin: 'min' }), M.glass, g, x0 + f, sill + f, 0, false);
  }

  function addDoor(g, x0, w, head, side) {
    const pivot = new THREE.Group();
    pivot.position.set(x0 + 0.02, 0, 0);
    g.add(pivot);
    mesh(boxGeo(w - 0.04, head - 0.03, 0.07, { origin: 'min' }), M.door, pivot, 0, 0, 0);
    mesh(boxGeo(0.03, 1.2, 0.03, { origin: 'min' }), M.brass, pivot, w - 0.22, 0.55, 0.08 * side * -1);
    mesh(boxGeo(0.03, 1.2, 0.03, { origin: 'min' }), M.brass, pivot, w - 0.22, 0.55, 0.08 * side);
    pivot.scale.x = TINY;
    R.doors.push(grow(pivot));
    // plan swing
    const pts = [];
    for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI / 2; pts.push([x0 + w * Math.cos(a), 0.06, side * w * Math.sin(a)]); }
    line(g, pts);
    line(g, [[x0, 0.06, 0], [x0, 0.06, side * w]]);
  }

  function wall(parent, mat, a, b, h, t, openings = [], y = 0) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L0 = Math.hypot(dx, dz), ux = dx / L0, uz = dz / L0, ext = t / 2, L = L0 + t;
    const g = new THREE.Group();
    g.position.set(a[0] - ux * ext, y, a[1] - uz * ext);
    g.rotation.y = -Math.atan2(dz, dx);
    parent.add(g);
    const piece = (x0, len, y0, hh) => {
      if (len <= 0.001 || hh <= 0.001) return;
      mesh(boxGeo(len, hh, t, { origin: 'min', texScale: 1.6 }), mat, g, x0, y0, 0);
    };
    let cur = 0;
    const ops = openings.map((o) => ({ ...o, at: o.at + ext })).sort((p, q) => p.at - q.at);
    for (const o of ops) {
      piece(cur, o.at - cur, 0, h);
      if (o.sill > 0) piece(o.at, o.w, 0, o.sill);
      if (o.head < h) piece(o.at, o.w, o.head, h - o.head);
      if (o.glass) addWindow(g, o.at, o.w, o.sill, o.head);
      if (o.door) addDoor(g, o.at, o.w, o.head, o.side || -1);
      cur = o.at + o.w;
    }
    piece(cur, L - cur, 0, h);
    return grow(g);
  }

  function curtain(parent, a, b, h, n, y = 0) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L0 = Math.hypot(dx, dz), ux = dx / L0, uz = dz / L0, inset = 0.125, L = L0 - inset * 2;
    const g = new THREE.Group();
    g.position.set(a[0] + ux * inset, y, a[1] + uz * inset);
    g.rotation.y = -Math.atan2(dz, dx);
    parent.add(g);
    const mw = 0.07, md = 0.16, step = L / n;
    for (let i = 0; i <= n; i++) {
      const x = Math.min(Math.max(i * step - mw / 2, 0), L - mw);
      R.frames.push(mesh(boxGeo(mw, h, md, { origin: 'min' }), M.frame, g, x, 0, 0));
    }
    R.frames.push(mesh(boxGeo(L, mw, md, { origin: 'min' }), M.frame, g, 0, 0, 0));
    R.frames.push(mesh(boxGeo(L, mw, md, { origin: 'min' }), M.frame, g, 0, h - mw, 0));
    for (let i = 0; i < n; i++) mesh(boxGeo(step - mw, h - mw * 2, 0.02, { origin: 'min' }), M.glass, g, i * step + mw / 2, mw, 0, false);
    return grow(g);
  }

  /* ---------------- soft contact shadow (ambient occlusion) ---------------- */
  R.aoMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0, depthWrite: false, color: '#000000' });
  R.ao = new THREE.Mesh(new THREE.PlaneGeometry(27, 19), R.aoMat);
  R.ao.rotation.x = -Math.PI / 2;
  R.ao.position.set(1, 0.015, 0.4);
  R.ao.renderOrder = 1;
  site.add(R.ao);

  /* ---------------- foundation ---------------- */
  R.plinth = grow(mesh(boxGeo(17.2, 0.45, 11.2, { origin: 'base', texScale: 2 }), M.concrete, site, 0, 0, 0));
  R.plinth.scale.y = TINY;
  R.gfFloor = grow(mesh(boxGeo(15.8, 0.02, 9.8, { origin: 'base', texScale: 2.4 }), M.floor, gf, 0, 0, 0));
  R.gfFloor.scale.set(TINY, 1, TINY);

  /* ---------------- ground floor ---------------- */
  const GH = 3.2, T = 0.25;
  R.gfWalls.push(
    wall(gf, M.plaster, [-8, -5], [8, -5], GH, T, [
      { at: 1.6, w: 3.0, sill: 2.3, head: 2.95, glass: true },
      { at: 10.5, w: 3.5, sill: 1.05, head: 2.6, glass: true },
    ]),
    wall(gf, M.stone, [-8, -5], [-8, 5], GH, T, [{ at: 7.7, w: 1.0, sill: 0.4, head: 2.9, glass: true }]),
    curtain(gf, [-8, 5], [3.5, 5], GH, 6),
    wall(gf, M.plaster, [3.5, 5], [8, 5], GH, T, [{ at: 1.5, w: 1.2, sill: 0, head: 2.75, door: true, side: -1 }]),
    wall(gf, M.cladding, [8, -5], [8, 5], GH, T, [{ at: 7.2, w: 1.6, sill: 0.95, head: 2.5, glass: true }]),
    wall(gf, M.plaster, [3.5, 1.2], [8, 1.2], GH, T),
    wall(gf, M.plaster, [3.5, 1.2], [3.5, 5], GH, T, [{ at: 1.3, w: 1.3, sill: 0, head: 2.6 }]),
    wall(gf, M.plaster, [-2.6, -5], [-2.6, -2.4], GH, T),
  );

  /* ---------------- first floor ---------------- */
  R.ffSlab = grow(mesh(boxGeo(18.8, 0.3, 11.8, { origin: 'base', texScale: 2 }), M.slab, ff, 1.0, 0, 0.3));
  R.ffSlab.scale.x = TINY;
  R.ffFloor = grow(mesh(boxGeo(14.8, 0.02, 8.8, { origin: 'base', texScale: 2.4 }), M.floor, ff, 2.5, 0.3, -1));
  R.ffFloor.scale.set(TINY, 1, TINY);
  const FH = 3.0, FY = 0.3;
  R.ffWalls.push(
    wall(ff, M.plaster, [-5, -5.5], [10, -5.5], FH, T, [
      { at: 5.0, w: 3.0, sill: 0.9, head: 2.4, glass: true },
      { at: 11.2, w: 2.6, sill: 1.6, head: 2.4, glass: true },
    ], FY),
    wall(ff, M.plaster, [-5, -5.5], [-5, 3.5], FH, T, [{ at: 4.3, w: 2.4, sill: 0, head: 2.6, glass: true }], FY),
    curtain(ff, [-5, 3.5], [10, 3.5], FH, 8, FY),
    wall(ff, M.cladding, [10, -5.5], [10, 3.5], FH, T, [{ at: 5.0, w: 3.0, sill: 0.9, head: 2.5, glass: true }], FY),
    wall(ff, M.plaster, [3, -5.5], [3, 3.5], FH, T, [{ at: 5.6, w: 1.0, sill: 0, head: 2.4 }], FY),
    wall(ff, M.plaster, [3, -1.5], [10, -1.5], FH, T, [{ at: 0.4, w: 0.9, sill: 0, head: 2.4 }], FY),
  );
  for (const w of [...R.gfWalls]) w.scale.set(TINY, 0.012, 1);
  for (const w of R.ffWalls) w.scale.set(1, TINY, 1);

  // timber fin screen across the first-floor facade
  const finGroup = new THREE.Group();
  ff.add(finGroup);
  for (let x = -4.8; x <= 9.81; x += 0.5) {
    const f = mesh(boxGeo(0.08, 3.0, 0.34, { origin: 'base', texScale: 1 }), M.fin, finGroup, x, FY, 3.9);
    f.userData.y0 = FY;
    f.scale.y = TINY;
    R.fins.push(grow(f));
  }

  // glass balustrade round the terrace
  const railSegs = [
    [[-8.3, -5.5], [-8.3, 6.1]],
    [[-8.3, 6.1], [10.3, 6.1]],
    [[10.3, 6.1], [10.3, 3.7]],
    [[-8.3, -5.5], [-5.15, -5.5]],
  ];
  for (const [a, b] of railSegs) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    const g = new THREE.Group();
    g.position.set(a[0], FY, a[1]);
    g.rotation.y = -Math.atan2(dz, dx);
    ff.add(g);
    mesh(boxGeo(L, 1.0, 0.02, { origin: 'min' }), M.rail, g, 0, 0, 0, false);
    mesh(boxGeo(L, 0.045, 0.06, { origin: 'min' }), M.blackMetal, g, 0, 1.0, 0);
    g.scale.x = TINY;
    R.rails.push(grow(g));
  }

  /* ---------------- roof ---------------- */
  R.roofSlab = grow(mesh(boxGeo(16.2, 0.35, 10.4, { origin: 'base', texScale: 2 }), M.slab, roof, 2.5, 0, -0.9));
  R.roofSlab.scale.x = TINY;
  R.roofTop = grow(mesh(boxGeo(15.6, 0.22, 9.8, { origin: 'base', texScale: 2 }), M.concrete, roof, 2.5, 0.35, -0.9));
  R.roofTop.scale.set(TINY, 1, TINY);

  /* ---------------- plan drawing annotations ---------------- */
  // stair
  rectLine(gf, 3.78, 1.33, 7.83, 2.33);
  for (let i = 1; i < 15; i++) line(gf, [[3.78 + i * 0.27, 0.05, 1.33], [3.78 + i * 0.27, 0.05, 2.33]]);
  line(gf, [[3.9, 0.05, 1.83], [7.6, 0.05, 1.83]]);
  line(gf, [[7.4, 0.05, 1.68], [7.6, 0.05, 1.83], [7.4, 0.05, 1.98]]);
  // furniture outlines
  rectLine(gf, 3.8, -4.86, 6.4, -4.24);
  rectLine(gf, 6.5, -4.86, 7.8, -4.24);
  rectLine(gf, 3.65, -2.32, 6.55, -1.28);
  rectLine(gf, -0.8, -2.8, 1.6, -1.8);
  for (const cx of [-0.4, 0.4, 1.2]) { rectLine(gf, cx - 0.22, -3.35, cx + 0.22, -2.95); rectLine(gf, cx - 0.22, -1.65, cx + 0.22, -1.25); }
  rectLine(gf, -4.25, -1.1, -3.25, 1.9);
  circLine(gf, -5.5, 0.3, 0.55);
  rectLine(gf, -7.2, -1.9, -3.6, 2.5);
  for (const cx of [4.3, 5.1, 5.9]) circLine(gf, cx, -0.95, 0.19);

  // dimensions (world space, on the site)
  const dim = (a, b, off, txt) => {
    const [x1, z1] = a, [x2, z2] = b;
    const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
    const p1 = [x1 + nx * off, 0.05, z1 + nz * off], p2 = [x2 + nx * off, 0.05, z2 + nz * off];
    line(site, [p1, p2]);
    line(site, [[x1 + nx * 0.3, 0.05, z1 + nz * 0.3], [x1 + nx * (off + 0.3), 0.05, z1 + nz * (off + 0.3)]]);
    line(site, [[x2 + nx * 0.3, 0.05, z2 + nz * 0.3], [x2 + nx * (off + 0.3), 0.05, z2 + nz * (off + 0.3)]]);
    for (const p of [p1, p2]) line(site, [[p[0] - 0.18, 0.05, p[2] + 0.18], [p[0] + 0.18, 0.05, p[2] - 0.18]]);
    const el = document.createElement('div');
    el.className = 'tag dim'; el.textContent = txt;
    const o = new CSS2DObject(el);
    o.position.set((p1[0] + p2[0]) / 2, 0.05, (p1[2] + p2[2]) / 2);
    site.add(o);
    R.roomLabels.push(o);
  };
  dim([-8, 5], [8, 5], 2.9, '16 000');
  dim([-8, 5], [-2.6, 5], 1.8, '5 400');
  dim([-2.6, 5], [3.5, 5], 1.8, '6 100');
  dim([3.5, 5], [8, 5], 1.8, '4 500');
  dim([8, 5], [8, -5], 2.2, '10 000');

  const room = (name, area, x, z) => {
    const el = document.createElement('div');
    el.className = 'tag';
    el.innerHTML = `<b>${name}</b><small>${area}</small>`;
    const o = new CSS2DObject(el);
    o.position.set(x, 0.1, z);
    gf.add(o);
    R.roomLabels.push(o);
  };
  room('Living', '54 m²', -5.4, -2.9);
  room('Dining', '38 m²', 0.4, -0.4);
  room('Kitchen', '28 m²', 5.1, -3.3);
  room('Foyer', '17 m²', 5.8, 3.6);
  
  /* ---------------- furniture ---------------- */
  const item = (list, parent, x, y, z, ry, build) => {
    const g = new THREE.Group();
    build(g);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.userData.y0 = y;
    g.scale.setScalar(TINY);
    parent.add(g);
    list.push(grow(g));
    return g;
  };
  const F = 0.02; // gf floor finish top

  const sofa = (g, len = 3.0, mat = M.fabricLight) => {
    mesh(rb(len, 0.22, 1.0, 0.05), mat, g, 0, 0.17, 0);
    const n = len > 2.5 ? 3 : 2, cw = (len - 0.44) / n;
    for (let i = 0; i < n; i++) {
      mesh(rb(cw - 0.02, 0.16, 0.78, 0.07), mat, g, -len / 2 + 0.22 + cw * (i + 0.5), 0.36, 0.08);
      const bc = mesh(rb(cw - 0.04, 0.44, 0.2, 0.09), mat, g, -len / 2 + 0.22 + cw * (i + 0.5), 0.62, -0.25);
      bc.rotation.x = -0.14;
    }
    mesh(rb(len, 0.48, 0.22, 0.05), mat, g, 0, 0.5, -0.39);
    mesh(rb(0.22, 0.4, 1.0, 0.06), mat, g, -len / 2 + 0.11, 0.38, 0);
    mesh(rb(0.22, 0.4, 1.0, 0.06), mat, g, len / 2 - 0.11, 0.38, 0);
    for (const sx of [-1, 1]) {
      const p = mesh(rb(0.42, 0.38, 0.12, 0.06), M.fabricWarm, g, sx * (len / 2 - 0.5), 0.6, -0.08);
      p.rotation.set(-0.25, sx * 0.25, sx * 0.06);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(cyl(0.025, 0.02, 0.06, 10), M.blackMetal, g, sx * (len / 2 - 0.1), 0.03, sz * 0.4);
  };
  const lounge = (g, mat) => {
    mesh(rb(0.82, 0.16, 0.8, 0.07), mat, g, 0, 0.34, 0.02);
    const b = mesh(rb(0.82, 0.62, 0.16, 0.07), mat, g, 0, 0.66, -0.34);
    b.rotation.x = -0.22;
    for (const sx of [-1, 1]) {
      mesh(boxGeo(0.05, 0.34, 0.86), M.walnut, g, sx * 0.43, 0.17, 0);
      mesh(boxGeo(0.07, 0.04, 0.86), M.walnut, g, sx * 0.43, 0.48, 0);
    }
  };
  const chair = (g) => {
    mesh(rb(0.46, 0.05, 0.46, 0.02), M.oak, g, 0, 0.46, 0);
    const b = mesh(rb(0.46, 0.4, 0.05, 0.02), M.fabricDark, g, 0, 0.72, -0.21);
    b.rotation.x = -0.08;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(cyl(0.014, 0.012, 0.44, 8), M.blackMetal, g, sx * 0.19, 0.22, sz * 0.19);
  };
  const plant = (g, s = 1) => {
    mesh(cyl(0.22 * s, 0.17 * s, 0.5 * s, 20), M.plantPot, g, 0, 0.25 * s, 0);
    const leaves = [M.leaf, M.leaf2, M.leaf3];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const geo = new THREE.IcosahedronGeometry(0.22 * s, 0);
      mesh(geo, leaves[i % 3], g, Math.cos(a) * 0.14 * s, (0.7 + (i % 3) * 0.18) * s, Math.sin(a) * 0.14 * s);
    }
    mesh(new THREE.IcosahedronGeometry(0.26 * s, 0), M.leaf2, g, 0, 1.15 * s, 0);
  };

  /* faucet: gooseneck spout, lever and a water stream */
  const makeFaucet = (g, h = 0.42, reach = 0.22) => {
    mesh(cyl(0.032, 0.036, 0.03, 32), M.brass, g, 0, 0.015, 0);
    mesh(cyl(0.019, 0.021, h - 0.1, 32), M.brass, g, 0, 0.03 + (h - 0.1) / 2, 0);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, h - 0.08, 0),
      new THREE.Vector3(0, h - 0.01, reach * 0.12),
      new THREE.Vector3(0, h + 0.01, reach * 0.55),
      new THREE.Vector3(0, h - 0.04, reach * 0.92),
      new THREE.Vector3(0, h - 0.11, reach),
    ]);
    mesh(new THREE.TubeGeometry(curve, 64, 0.0145, 20, false), M.brass, g);
    mesh(cyl(0.017, 0.017, 0.028, 24), M.brass, g, 0, h - 0.12, reach);
    const lever = new THREE.Group();
    lever.position.set(0.02, h * 0.55, 0);
    g.add(lever);
    mesh(cyl(0.016, 0.016, 0.03, 20), M.brass, lever, 0.012, 0, 0).rotation.z = Math.PI / 2;
    const arm = mesh(cyl(0.006, 0.0075, 0.11, 12), M.brass, lever, 0.075, 0.01, 0);
    arm.rotation.z = Math.PI / 2 - 0.15;
    const sGeo = cyl(0.0065, 0.0055, h - 0.13, 12);
    sGeo.translate(0, -(h - 0.13) / 2, 0);
    const stream = mesh(sGeo, M.water, g, 0, h - 0.134, reach, false);
    stream.scale.y = TINY;
    return { lever, stream };
  };

  // --- ground floor ---
  item(R.gfItems, gf, -5.4, F + 0.006, 0.3, 0, (g) => mesh(boxGeo(3.6, 0.012, 4.4), M.rug, g, 0, 0, 0, false));
  item(R.gfItems, gf, -3.75, F, 0.4, -Math.PI / 2, (g) => sofa(g, 3.0));
  item(R.gfItems, gf, -5.5, F, 0.3, 0, (g) => {
    mesh(cyl(0.55, 0.55, 0.04, 48), M.marble, g, 0, 0.38, 0);
    mesh(cyl(0.3, 0.34, 0.36, 32), M.walnut, g, 0, 0.18, 0);
    mesh(cyl(0.32, 0.32, 0.03, 40), M.walnut, g, 0.55, 0.3, 0.55);
    mesh(cyl(0.08, 0.08, 0.28, 16), M.blackMetal, g, 0.55, 0.14, 0.55);
    mesh(boxGeo(0.3, 0.05, 0.22), M.fabricWarm, g, -0.15, 0.425, 0.1);
    mesh(boxGeo(0.26, 0.04, 0.2), M.linen, g, -0.13, 0.47, 0.1);
    mesh(new THREE.SphereGeometry(0.07, 20, 16), M.ceramic, g, 0.2, 0.46, -0.15);
  });
  item(R.gfItems, gf, -6.1, F, 3.6, Math.PI - 0.5, (g) => lounge(g, M.fabricWarm));
  item(R.gfItems, gf, -7.84, F, -0.5, Math.PI / 2, (g) => {
    mesh(boxGeo(2.3, 0.62, 0.14), M.blackGlass, g, 0, 1.0, 0.07);
    mesh(boxGeo(2.05, 0.1, 0.05), M.fire, g, 0, 0.86, 0.13, false);
    for (let i = 0; i < 9; i++) {
      const fl = mesh(new THREE.ConeGeometry(0.06, 0.22 + (i % 3) * 0.06, 8), M.fire, g, -0.9 + i * 0.225, 1.0, 0.13, false);
      fl.userData.flame = true;
    }
    mesh(boxGeo(3.4, 0.36, 0.48), M.walnut, g, 0, 0.18, 0.24);
    mesh(boxGeo(0.9, 0.5, 0.06), M.oak, g, 0.9, 1.75, 0.04);
  });
  item(R.gfItems, gf, -3.3, F, -1.55, 0, (g) => {
    mesh(cyl(0.18, 0.18, 0.04, 32), M.blackMetal, g, 0, 0.02, 0);
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(-0.25, 1.95, 0), new THREE.Vector3(-0.8, 2.05, 0), new THREE.Vector3(-1.0, 1.9, 0)]);
    mesh(new THREE.TubeGeometry(c, 40, 0.012, 8), M.brass, g);
    const sh = mesh(new THREE.SphereGeometry(0.22, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.shade, g, -1.0, 1.82, 0);
    sh.material = M.shade;
    mesh(new THREE.SphereGeometry(0.06, 16, 12), M.bulb, g, -1.0, 1.8, 0, false);
  });
  item(R.gfItems, gf, -7.35, F, 4.35, 0, (g) => plant(g, 1.2));
  item(R.gfItems, gf, -3.1, F, -4.45, 0, (g) => plant(g, 1.0));
  // dining
  item(R.gfItems, gf, 0.4, F, -2.3, 0, (g) => {
    mesh(rb(2.4, 0.05, 1.0, 0.02), M.walnut, g, 0, 0.745, 0);
    for (const sx of [-1, 1]) mesh(boxGeo(0.08, 0.72, 0.78), M.blackMetal, g, sx * 0.9, 0.36, 0);
    mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.28, 24), M.ceramic, g, 0, 0.91, 0);
    mesh(new THREE.IcosahedronGeometry(0.1, 0), M.leaf2, g, 0.02, 1.1, 0);
  });
  for (const cx of [-0.4, 0.4, 1.2]) {
    item(R.gfItems, gf, cx, F, -3.05, 0, chair);
    item(R.gfItems, gf, cx, F, -1.55, Math.PI, chair);
  }
  item(R.gfItems, gf, 0.4, F, -2.3, 0, (g) => {
    mesh(boxGeo(1.9, 0.05, 0.08), M.blackMetal, g, 0, 2.38, 0);
    mesh(boxGeo(1.86, 0.012, 0.055), M.led, g, 0, 2.352, 0, false);
    for (const sx of [-0.7, 0.7]) mesh(cyl(0.004, 0.004, 0.8, 6), M.blackMetal, g, sx, 2.8, 0, false);
  });
  // kitchen
  item(R.gfItems, gf, 5.1, F, -4.55, 0, (g) => {
    mesh(boxGeo(2.6, 0.86, 0.6), M.cabinet, g, 0, 0.43, 0);
    mesh(boxGeo(2.66, 0.04, 0.64), M.marble, g, 0, 0.88, 0.01);
    mesh(boxGeo(0.62, 0.006, 0.48), M.blackGlass, g, -0.65, 0.903, 0.02);
    mesh(boxGeo(2.5, 0.014, 0.014), M.brass, g, 0, 0.8, 0.305);
    mesh(boxGeo(2.5, 0.014, 0.014), M.brass, g, 0, 0.4, 0.305);
  });
  item(R.gfItems, gf, 7.15, F, -4.55, 0, (g) => {
    mesh(boxGeo(1.25, 2.7, 0.6), M.cabinet, g, 0, 1.35, 0);
    for (const sx of [-0.04, 0.04]) mesh(boxGeo(0.014, 0.9, 0.02), M.brass, g, sx, 1.15, 0.31);
  });
  R.faucet = {};
  item(R.gfItems, gf, 5.1, F, -1.8, 0, (g) => {
    mesh(boxGeo(2.6, 0.86, 0.9), M.oak, g, 0, 0.43, 0);
    mesh(boxGeo(2.9, 0.05, 1.05), M.marble, g, 0, 0.885, 0);
    for (const sx of [-1, 1]) mesh(boxGeo(0.05, 0.86, 1.05), M.marble, g, sx * 1.425, 0.43, 0);
    mesh(boxGeo(0.72, 0.006, 0.44), M.blackGlass, g, 0.4, 0.912, -0.12);
    const fg = new THREE.Group();
    fg.position.set(0.4, 0.91, -0.42);
    g.add(fg);
    Object.assign(R.faucet, makeFaucet(fg), { group: fg });
    // soap dispenser + board
    mesh(cyl(0.028, 0.03, 0.17, 20), M.blackMetal, g, 0.72, 0.995, -0.4);
    mesh(rb(0.42, 0.03, 0.28, 0.01), M.walnut, g, -0.6, 0.925, 0.05);
    mesh(new THREE.SphereGeometry(0.05, 16, 12), M.fabricWarm, g, -0.5, 0.97, 0.05);
    mesh(new THREE.SphereGeometry(0.045, 16, 12), M.leaf2, g, -0.66, 0.965, 0.1);
  });
  for (const cx of [4.3, 5.1, 5.9]) {
    item(R.gfItems, gf, cx, F, -0.92, 0, (g) => {
      mesh(cyl(0.19, 0.18, 0.06, 32), M.walnut, g, 0, 0.74, 0);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const l = mesh(cyl(0.012, 0.012, 0.74, 8), M.brass, g, Math.cos(a) * 0.12, 0.37, Math.sin(a) * 0.12);
        l.rotation.set(Math.sin(a) * 0.1, 0, -Math.cos(a) * 0.1);
      }
      const ring = mesh(new THREE.TorusGeometry(0.155, 0.008, 8, 32), M.brass, g, 0, 0.28, 0);
      ring.rotation.x = Math.PI / 2;
    });
  }
  item(R.gfItems, gf, 5.1, F, -1.8, 0, (g) => {
    for (const sx of [-0.75, 0, 0.75]) {
      mesh(new THREE.SphereGeometry(0.14, 32, 20), M.bulb, g, sx, 2.25, 0, false);
      mesh(cyl(0.04, 0.04, 0.05, 16), M.brass, g, sx, 2.4, 0, false);
      mesh(cyl(0.003, 0.003, 0.75, 6), M.blackMetal, g, sx, 2.8, 0, false);
    }
  });
  // floating stair
  for (let i = 0; i < 15; i++) {
    const t = item(R.stairs, gf, 3.78 + i * 0.27 + 0.135, F + (i + 1) * 0.219, 1.85, 0, (g) => mesh(boxGeo(0.26, 0.06, 1.0), M.oak, g, 0, -0.03, 0));
    t.scale.setScalar(TINY);
  }
  item(R.gfItems, gf, 7.62, F, 3.0, 0, (g) => {
    mesh(boxGeo(0.42, 0.42, 1.5), M.oak, g, 0, 0.21, 0);
    mesh(rb(0.38, 0.06, 0.9, 0.03), M.fabricGreen, g, 0, 0.45, -0.2);
  });
  item(R.gfItems, gf, 7.4, F, 4.45, 0, (g) => plant(g, 1.1));

  // --- first floor ---
  const FF = FY + 0.02;
  item(R.ffItems, ff, -2.2, FF + 0.006, -3.55, 0, (g) => mesh(boxGeo(3.0, 0.012, 3.4), M.rug2, g, 0, 0, 0, false));
  item(R.ffItems, ff, -2.2, FF, -4.18, 0, (g) => {
    mesh(rb(2.0, 0.28, 2.15, 0.03), M.walnut, g, 0, 0.14, 0);
    mesh(rb(2.3, 1.15, 0.12, 0.05), M.fabricDark, g, 0, 0.575, -1.12);
    mesh(rb(1.88, 0.22, 2.0, 0.06), M.linen, g, 0, 0.39, 0.02);
    mesh(rb(1.94, 0.08, 1.35, 0.04), M.fabricLight, g, 0, 0.53, 0.36);
    mesh(rb(1.98, 0.06, 0.48, 0.03), M.fabricWarm, g, 0, 0.58, 0.72);
    for (const sx of [-0.45, 0.45]) { const p = mesh(rb(0.72, 0.16, 0.42, 0.08), M.linen, g, sx, 0.6, -0.72); p.rotation.x = -0.35; }
  });
  for (const nx of [-3.7, -0.7]) {
    item(R.ffItems, ff, nx, FF, -5.05, 0, (g) => {
      mesh(rb(0.5, 0.42, 0.4, 0.02), M.walnut, g, 0, 0.21, 0);
      mesh(cyl(0.05, 0.07, 0.28, 20), M.brass, g, 0, 0.56, 0);
      mesh(cyl(0.12, 0.15, 0.2, 28, 1, true), M.shade, g, 0, 0.78, 0);
      mesh(new THREE.SphereGeometry(0.045, 12, 10), M.bulb, g, 0, 0.74, 0, false);
    });
  }
  item(R.ffItems, ff, -3.7, FF, 2.25, 0.4, (g) => lounge(g, M.fabricGreen));
  item(R.ffItems, ff, -2.85, FF, 2.55, 0, (g) => {
    mesh(cyl(0.22, 0.22, 0.03, 32), M.marble, g, 0, 0.5, 0);
    mesh(cyl(0.02, 0.02, 0.5, 10), M.brass, g, 0, 0.25, 0);
  });
  item(R.ffItems, ff, -4.4, FF, -5.0, 0, (g) => plant(g, 1.0));
  // bath
  item(R.ffItems, ff, 6.6, FF, -3.6, 0, (g) => {
    mesh(rb(1.75, 0.56, 0.82, 0.22), M.ceramic, g, 0, 0.28, 0);
    mesh(rb(1.5, 0.02, 0.58, 0.01), M.water, g, 0, 0.5, 0, false);
  });
  item(R.ffItems, ff, 5.55, FF, -3.6, Math.PI / 2, (g) => { R.tubTap = makeFaucet(g, 0.95, 0.24); });
  item(R.ffItems, ff, 9.62, FF, -4.2, -Math.PI / 2, (g) => {
    mesh(boxGeo(1.4, 0.4, 0.5), M.walnut, g, 0, 0.75, 0);
    mesh(cyl(0.2, 0.17, 0.12, 40), M.ceramic, g, 0, 1.01, 0.02);
    const sp = mesh(cyl(0.012, 0.012, 0.18, 16), M.brass, g, 0, 1.18, -0.14);
    sp.rotation.x = Math.PI / 2;
    const mr = mesh(cyl(0.42, 0.42, 0.02, 64), M.mirror, g, 0, 1.75, -0.235, false);
    mr.rotation.x = Math.PI / 2;
    const halo = mesh(new THREE.TorusGeometry(0.425, 0.012, 8, 64), M.led, g, 0, 1.75, -0.245, false);
    halo.rotation.x = 0;
  });
  // study
  item(R.ffItems, ff, 9.3, FF, 1.0, Math.PI / 2, (g) => {
    mesh(boxGeo(1.6, 0.04, 0.7), M.oak, g, 0, 0.74, 0);
    for (const sx of [-0.75, 0.75]) {
      mesh(boxGeo(0.04, 0.72, 0.04), M.blackMetal, g, sx, 0.36, 0.3);
      mesh(boxGeo(0.04, 0.72, 0.04), M.blackMetal, g, sx, 0.36, -0.3);
    }
    mesh(boxGeo(0.5, 0.32, 0.02), M.blackGlass, g, 0.15, 0.95, -0.25);
    mesh(cyl(0.05, 0.05, 0.02, 16), M.brass, g, -0.6, 0.77, -0.2);
    const arm = mesh(cyl(0.008, 0.008, 0.45, 8), M.brass, g, -0.6, 0.98, -0.2);
    arm.rotation.z = 0.25;
    mesh(new THREE.SphereGeometry(0.06, 16, 12), M.bulb, g, -0.48, 1.2, -0.2, false);
  });
  item(R.ffItems, ff, 8.55, FF, 1.0, Math.PI / 2, (g) => {
    mesh(rb(0.5, 0.08, 0.5, 0.03), M.fabricDark, g, 0, 0.48, 0);
    const b = mesh(rb(0.5, 0.45, 0.06, 0.03), M.fabricDark, g, 0, 0.78, -0.24);
    b.rotation.x = -0.1;
    mesh(cyl(0.025, 0.025, 0.42, 10), M.blackMetal, g, 0, 0.23, 0);
    mesh(cyl(0.25, 0.25, 0.02, 5), M.blackMetal, g, 0, 0.02, 0);
  });
  item(R.ffItems, ff, 6.0, FF, -1.18, 0, (g) => {
    const W = 3.0, H = 2.2, D = 0.34;
    for (let i = 0; i <= 3; i++) mesh(boxGeo(0.03, H, D), M.blackMetal, g, -W / 2 + i * (W / 3), H / 2, 0);
    for (let j = 0; j <= 4; j++) mesh(boxGeo(W, 0.025, D), M.oak, g, 0, 0.1 + j * 0.52, 0);
    const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 }), 70);
    const pal = ['#8b3b2e', '#c9a46a', '#2f4a5a', '#e6dccb', '#3c3a36', '#6f7a58', '#a26a3f'].map((c) => new THREE.Color(c));
    const mtx = new THREE.Matrix4(); let k = 0;
    for (let j = 0; j < 4 && k < 70; j++) {
      let x = -W / 2 + 0.06;
      while (x < W / 2 - 0.12 && k < 70) {
        if (Math.random() < 0.12) { x += 0.25; continue; }
        const bw = 0.03 + Math.random() * 0.04, bh = 0.26 + Math.random() * 0.14;
        mtx.compose(new THREE.Vector3(x + bw / 2, 0.1 + j * 0.52 + 0.0125 + bh / 2, 0), new THREE.Quaternion(), new THREE.Vector3(bw, bh, 0.22));
        books.setMatrixAt(k, mtx); books.setColorAt(k, pal[k % pal.length]);
        x += bw + 0.004; k++;
      }
    }
    books.count = k;
    books.castShadow = true;
    g.add(books);
  });
  item(R.ffItems, ff, 5.0, FF, 2.75, Math.PI, (g) => sofa(g, 2.1, M.fabricDark));

  /* ---------------- interior lights ---------------- */
  const pl = (parent, x, y, z, color, intensity, dist, essential = false) => {
    if (tier === 0 && !essential) return null;
    const l = new THREE.PointLight(color, 0, dist, 2);
    l.position.set(x, y, z);
    l.userData.base = intensity;
    parent.add(l);
    R.lights.push(l);
    return l;
  };
  pl(gf, -5.2, 2.5, 0.8, '#ffc98a', 14, 11, true);
  pl(gf, 4.2, 2.1, -2.2, '#ffd3a0', 12, 10);
  R.fireLight = pl(gf, -7.0, 1.1, -0.5, '#ff8a3a', 6, 6);
  pl(ff, -1.6, 2.6, -1.8, '#ffc98a', 12, 10, true);
  pl(ff, 6.5, 2.6, -0.5, '#ffd3a0', 12, 10);

  /* ---------------- detail callouts (kitchen) ---------------- */
  const callout = (list, html, x, y, z, parent, left = false) => {
    const el = document.createElement('div');
    el.className = 'callout' + (left ? ' left' : '');
    el.innerHTML = `<span>${html}</span>`;
    const o = new CSS2DObject(el);
    o.position.set(x, y, z);
    parent.add(o);
    list.push(o);
    return o;
  };
  callout(R.callouts, '<b>01</b>Brushed brass gooseneck', 5.5, 1.37, -2.02, gf);
  callout(R.callouts, '<b>02</b>Marble, waterfall edge', 6.3, 0.93, -1.3, gf);
    callout(R.callouts, '<b>03</b>Flush induction hob', 4.45, 0.93, -4.5, gf);

  callout(R.ilabels, '<b>GF</b>Living &amp; fireplace', -5.4, 1.2, 1.0, gf, true);
  callout(R.ilabels, '<b>GF</b>Kitchen &amp; dining', 3.2, 1.3, -2.6, gf);
  callout(R.ilabels, '<b>FF</b>Master suite', -2.2, 1.6, -3.4, ff, true);
  callout(R.ilabels, '<b>FF</b>Bath &amp; study', 6.6, 1.6, -2.4, ff);

  return R;
}
