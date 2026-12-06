import './style.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { createWorld, detectTier } from './scene/world.js';
import { createMaterials, construct } from './scene/materials.js';
import { buildHouse } from './scene/house.js';
import { buildLandscape } from './scene/landscape.js';

gsap.registerPlugin(ScrollTrigger);
document.body.classList.add('is-loading');
window.history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const isMobile = () => window.innerWidth < 760;
const TINY = 1e-4;

/* ===================================================================
   SCENE
=================================================================== */
const TIER = detectTier();
document.documentElement.dataset.tier = TIER;
const world = createWorld($('#webgl'), $('#labels'), TIER);
const { scene, camera, renderer, labelRenderer, groundU } = world;
const { M } = createMaterials();
const H = buildHouse(M, TIER);
const Ld = buildLandscape(M, TIER);
scene.add(H.root, Ld.group);
H.root.traverse((o) => { if (o.material === M.glass || o.material === M.rail) o.renderOrder = 3; });

H.callouts.forEach((o, i) => o.element.classList.add('c' + i));
const growers = [...H.growers, ...Ld.growers];
const flames = [];
H.gf.traverse((o) => o.userData.flame && flames.push(o));

/* ===================================================================
   STATE  (everything the scroll timeline drives)
=================================================================== */
const P = {
  plan: 0, paper: 1, poche: 1, day: 0, dusk: 0, lawn: 0, explode: 0, reveal: -1,
  lights: 0, night: 0, callouts: 0, ilabels: 0,
};
const CK = [
  { px: 0.5, py: 39, pz: 10, tx: 0.5, ty: 0, tz: 0.6, w: 1 },    // 0 hero (plan)
  { px: -15, py: 23, pz: 25, tx: 0.5, ty: 0, tz: 0, w: 1 },       // 1 plan
  { px: -25, py: 10, pz: 21, tx: 0.5, ty: 1, tz: 0, w: 1 },       // 2 foundation
  { px: 21, py: 14, pz: 25, tx: 1, ty: 2.6, tz: 0, w: 1 },        // 3 structure
  { px: 24, py: 6.5, pz: 21, tx: 1.6, ty: 3.4, tz: 0, w: 1 },     // 4 envelope
  { px: -21, py: 23, pz: 26, tx: 1.2, ty: 6, tz: -0.5, w: 1 },    // 5 interiors
  { px: 6.95, py: 2.15, pz: -0.15, tx: 5.0, ty: 1.35, tz: -2.15, w: 0 }, // 6 details
  { px: -22, py: 10, pz: 34, tx: 0.5, ty: 2.2, tz: 2, w: 1 },     // 7 landscape
  { px: 15, py: 3.3, pz: 27, tx: 0.5, ty: 3.6, tz: 1, w: 1 },     // 8 handover
  { px: -9, py: 3.6, pz: 28, tx: 0.5, ty: 3.4, tz: 1, w: 1 },     // 9 final orbit
];
const cam = { ...CK[0] };

/* ===================================================================
   BUILD TIMELINE  (time unit = one chapter, 0 → 9)
=================================================================== */
const tl = gsap.timeline({ paused: true, defaults: { ease: 'none', immediateRender: false } });
const ft = (target, from, to, at, dur, ease = 'none') => tl.fromTo(target, from, { ...to, duration: dur, ease, immediateRender: false }, at);
const stag = (list, from, to, at, total, each, ease, fn) => {
  const n = list.length, step = n > 1 ? (total - each) / (n - 1) : 0;
  list.forEach((o, i) => {
    const target = fn ? fn(o) : o;
    ft(target, typeof from === 'function' ? from(o) : { ...from }, typeof to === 'function' ? to(o) : { ...to }, at + i * step, each, ease);
  });
};
tl.set({}, {}, 9);

// camera path
const camAt = [null, 0.45, 1.45, 2.45, 3.5, 4.5, 5.5, 6.5, 7.5, 8.45];
const camDur = [0, 0.95, 1.0, 1.0, 1.0, 0.9, 0.95, 0.95, 0.9, 0.55];
for (let i = 1; i < CK.length; i++) ft(cam, { ...CK[i - 1] }, { ...CK[i] }, camAt[i], camDur[i], i === 9 ? 'sine.inOut' : 'power2.inOut');

// 02 foundation
ft(P, { plan: 1 }, { plan: 0 }, 1.5, 0.4);
ft(P, { paper: 1 }, { paper: 0 }, 1.55, 0.8, 'sine.inOut');
ft(P, { poche: 1 }, { poche: 0 }, 1.6, 0.5, 'sine.inOut');
ft(H.plinth.scale, { y: TINY }, { y: 1 }, 1.75, 0.5, 'power2.out');
ft(H.gf.position, { y: 0.02 }, { y: 0.45 }, 1.75, 0.5, 'power2.out');
ft(H.gfFloor.scale, { x: TINY, z: TINY }, { x: 1, z: 1 }, 2.15, 0.3, 'power2.out');

// 03 structure
stag(H.gfWalls, { y: 0.012 }, { y: 1 }, 2.5, 0.6, 0.38, 'power2.inOut', (o) => o.scale);
ft(H.ffSlab.scale, { x: TINY }, { x: 1 }, 2.98, 0.28, 'power2.out');
ft(H.ffFloor.scale, { x: TINY, z: TINY }, { x: 1, z: 1 }, 3.15, 0.2, 'power2.out');
stag(H.ffWalls, { y: TINY }, { y: 1 }, 3.12, 0.45, 0.3, 'power2.inOut', (o) => o.scale);
ft(H.roofSlab.scale, { x: TINY }, { x: 1 }, 3.45, 0.25, 'power2.out');
ft(H.roofTop.scale, { x: TINY, z: TINY }, { x: 1, z: 1 }, 3.6, 0.15, 'power2.out');
ft(P, { reveal: -1 }, { reveal: 8 }, 3.55, 0.7, 'power1.inOut');
ft(P, { reveal: 8 }, { reveal: 300 }, 4.26, 0.01);

// 04 envelope
ft(M.glass, { opacity: 0 }, { opacity: 0.3 }, 3.95, 0.35);
ft(M.rail, { opacity: 0 }, { opacity: 0.22 }, 4.3, 0.3);
stag(H.doors, { x: TINY }, { x: 1 }, 4.1, 0.25, 0.2, 'power2.out', (o) => o.scale);
stag(H.fins, { y: TINY }, { y: 1 }, 4.15, 0.55, 0.22, 'power3.out', (o) => o.scale);
stag(H.fins, (o) => ({ y: o.userData.y0 + 3 }), (o) => ({ y: o.userData.y0 }), 4.15, 0.55, 0.22, 'power3.out', (o) => o.position);
stag(H.rails, { x: TINY }, { x: 1 }, 4.3, 0.3, 0.2, 'power2.out', (o) => o.scale);

// 05 interiors
ft(P, { explode: 0 }, { explode: 1 }, 4.75, 0.45, 'power2.inOut');
ft(P, { lights: 0 }, { lights: 0.4 }, 5.0, 0.4);
const popIn = (list, at, total, each = 0.22) => {
  stag(list, { x: TINY, y: TINY, z: TINY }, { x: 1, y: 1, z: 1 }, at, total, each, 'back.out(1.6)', (o) => o.scale);
  stag(list, (o) => ({ y: o.userData.y0 + 1.4 }), (o) => ({ y: o.userData.y0 }), at, total, each, 'power3.out', (o) => o.position);
};
popIn(H.gfItems, 5.0, 0.6);
popIn(H.stairs, 5.05, 0.45, 0.12);
popIn(H.ffItems, 5.2, 0.5);
ft(P, { ilabels: 0 }, { ilabels: 1 }, 5.35, 0.12);
ft(P, { ilabels: 1 }, { ilabels: 0 }, 5.72, 0.1);

// 06 details
ft(P, { callouts: 0 }, { callouts: 1 }, 6.25, 0.12);
ft(P, { callouts: 1 }, { callouts: 0 }, 6.75, 0.1);
ft(H.faucet.lever.rotation, { z: 0 }, { z: 0.55 }, 6.28, 0.14, 'power2.inOut');
ft(H.faucet.stream.scale, { y: TINY }, { y: 1 }, 6.38, 0.08, 'power2.in');
ft(H.faucet.stream.scale, { y: 1 }, { y: TINY }, 6.8, 0.05);
ft(H.faucet.lever.rotation, { z: 0.55 }, { z: 0 }, 6.8, 0.08);

// 07 landscape
ft(P, { explode: 1 }, { explode: 0 }, 6.95, 0.4, 'power2.inOut');
ft(P, { lights: 0.4 }, { lights: 0.1 }, 7.0, 0.3);
ft(P, { day: 0 }, { day: 1 }, 6.9, 0.6, 'power1.inOut');
ft(P, { lawn: 0 }, { lawn: 1 }, 7.0, 0.4);
ft(Ld.deck.scale, { z: TINY }, { z: 1 }, 7.05, 0.25, 'power2.out');
ft(Ld.pool.scale, { y: TINY }, { y: 1 }, 7.1, 0.25, 'power2.out');
ft(Ld.water.scale, { y: TINY }, { y: 1 }, 7.3, 0.25, 'power1.inOut');
ft(Ld.grassGroup.scale, { y: TINY }, { y: 1 }, 7.2, 0.3, 'power2.out');
stag(Ld.trees, { x: TINY, y: TINY, z: TINY }, (o) => ({ x: o.userData.s, y: o.userData.s, z: o.userData.s }), 7.15, 0.55, 0.25, 'back.out(1.4)', (o) => o.scale);
stag(Ld.bushes, { x: TINY, y: TINY, z: TINY }, (o) => ({ x: o.userData.s, y: o.userData.s * 0.8, z: o.userData.s }), 7.2, 0.45, 0.15, 'back.out(2)', (o) => o.scale);
stag(Ld.stones, { x: TINY, y: TINY, z: TINY }, { x: 1, y: 1, z: 1 }, 7.3, 0.3, 0.1, 'back.out(2)', (o) => o.scale);
stag(Ld.bollards, { x: TINY, y: TINY, z: TINY }, { x: 1, y: 1, z: 1 }, 7.35, 0.25, 0.1, 'back.out(2)', (o) => o.scale);

// 08 handover — dusk
ft(P, { dusk: 0 }, { dusk: 1 }, 7.8, 0.65, 'power1.inOut');
ft(P, { lights: 0.1 }, { lights: 1 }, 7.95, 0.5);
ft(P, { night: 0 }, { night: 1 }, 8.0, 0.5);

/* ===================================================================
   SCROLL  → timeline time
=================================================================== */
const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
lenis.stop();
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((t) => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);

const chapters = $$('.chapter');
const inners = chapters.map((c) => $('.chapter-inner', c));
let tops = [], journeyEnd = 0;
function measure() {
  tops = chapters.map((c) => c.getBoundingClientRect().top + window.scrollY);
  const last = chapters[chapters.length - 1];
  tops.push(tops[tops.length - 1] + last.offsetHeight - window.innerHeight);
  journeyEnd = $('#journey').getBoundingClientRect().bottom + window.scrollY;
}
function scrollToT(y) {
  for (let i = 0; i < chapters.length; i++) {
    if (y < tops[i + 1]) return i + Math.max(0, (y - tops[i]) / (tops[i + 1] - tops[i]));
  }
  return chapters.length;
}
const goChapter = (i) => lenis.scrollTo(tops[i] + (tops[i + 1] - tops[i]) * 0.42, { duration: 2.2 });

/* ===================================================================
   UI REFS
=================================================================== */
const hud = $('.hud'), hudItems = $$('.hud-steps li'), status = $('.status'), titleblock = $('.titleblock');
const stNum = $('.st-num'), stName = $('.st-name'), stPct = $('.st-pct'), stBar = $('.status-bar i');
const scrimL = $('.scrim-light'), scrimD = $('.scrim-dark'), nav = $('.nav');
let lastDark = -1, shadowT = -1, shadowFrames = 3;
const mixC = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c, a = 1) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
function setTheme(d) {
  const r = document.documentElement.style;
  const f = mixC([31, 28, 25], [241, 236, 227], d);
  r.setProperty('--jf', rgb(f));
  r.setProperty('--jm', rgb(f, 0.66));
  r.setProperty('--jl', rgb(f, 0.24));
  r.setProperty('--jacc', rgb(mixC([148, 112, 47], [230, 200, 143], d)));
  r.setProperty('--jinv', rgb(mixC([239, 233, 221], [11, 12, 14], d)));
}
const STAGE = ['Drawing', 'Plan', 'Foundation', 'Structure', 'Envelope', 'Interiors', 'Details', 'Landscape', 'Handover'];
const labelEls = H.roomLabels.map((o) => o.element);

/* ===================================================================
   RENDER LOOP
=================================================================== */
const timer = new THREE.Timer();
timer.connect(document);
const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
const v3 = new THREE.Vector3();
const FAUCET = new THREE.Vector3(5.4, 1.5, -2.15);
const MOB_CLOSE = new THREE.Vector3(0.9, 1.0, 3.0);
const off = new THREE.Vector3();
let tNow = 0, lastStage = -1;
const lastO = new Map();
const setOpacity = (key, list, val) => {
  if (lastO.get(key) === val) return;
  lastO.set(key, val);
  for (const o of list) { o.element.style.opacity = val; o.visible = val > 0.01; }
};

function frame(ts) {
  timer.update(ts);
  const dt = Math.min(timer.getDelta(), 0.05);
  const time = timer.getElapsed();

  // scroll → time (extra smoothing on top of Lenis)
  const target = scrollToT(window.scrollY);
  tNow += (target - tNow) * Math.min(1, dt * 5.5);
  if (Math.abs(target - tNow) < 1e-4) tNow = target;
  tl.time(Math.min(tNow, 9));

  // atmosphere & materials
  world.setAtmosphere(P);
  construct.uRevealY.value = P.reveal;
  construct.uPoche.value = P.poche;
  H.aoMat.opacity = (1 - P.paper) * (TIER === 0 ? 0.5 : 0.32) * (1 - P.dusk * 0.4);
  groundU.uLawn.value = P.lawn;
  H.planMat.opacity = 0.85 * P.plan;
  setOpacity('rooms', H.roomLabels, Math.round(P.plan * 100) / 100);
  setOpacity('callouts', H.callouts, Math.round(P.callouts * 100) / 100);
  setOpacity('ilabels', H.ilabels, Math.round(P.ilabels * 100) / 100);
  titleblock.style.opacity = P.plan;

  H.ff.position.y = 3.65 + P.explode * 6.2;
  H.roof.position.y = 6.95 + P.explode * 12.5;

  const L = P.lights;
  M.bulb.emissiveIntensity = L * 6;
  M.shade.emissiveIntensity = L * 1.6;
  M.led.emissiveIntensity = L * 5 + P.night * 2;
  const flick = 0.85 + Math.sin(time * 9.3) * 0.08 + Math.sin(time * 23.1) * 0.06;
  M.fire.emissiveIntensity = (0.6 + L * 3.5) * flick;
  for (const l of H.lights) l.intensity = l.userData.base * L;
  if (H.fireLight) H.fireLight.intensity *= flick;
  flames.forEach((f, i) => { f.scale.y = 0.75 + Math.sin(time * 7 + i * 1.7) * 0.25; });
  Ld.waterMat.uniforms.uTime.value = time;
  Ld.waterMat.uniforms.uNight.value = P.night;
  Ld.poolLight.intensity = P.night * 10;

  for (const o of growers) o.visible = o.scale.x > 2e-3 && o.scale.y > 2e-3 && o.scale.z > 2e-3;

  // camera
  mouse.sx += (mouse.x - mouse.sx) * 0.05;
  mouse.sy += (mouse.y - mouse.sy) * 0.05;
  const aspect = window.innerWidth / window.innerHeight;
  const mob = isMobile();
  // tall phone screens: pull further back once the model starts to rise
  const maxMult = mob ? THREE.MathUtils.lerp(2.3, 2.7, gsap.utils.clamp(0, 1, tNow - 1.6)) : 2.3;
  const mult = 1 + (THREE.MathUtils.clamp(1.45 / aspect, 1, maxMult) - 1) * cam.w;
  const drift = Math.max(0, 1 - tNow * 2);
  v3.set(cam.tx, cam.ty, cam.tz);
  off.set(cam.px - cam.tx, cam.py - cam.ty, cam.pz - cam.tz).multiplyScalar(mult);
  // phones: the close-up frames the tap from the front, inside the kitchen
  if (mob) { v3.lerp(FAUCET, 1 - cam.w); off.lerp(MOB_CLOSE, 1 - cam.w); }
  camera.position.set(
    v3.x + off.x + Math.sin(time * 0.25) * 0.8 * drift,
    v3.y + off.y,
    v3.z + off.z + Math.cos(time * 0.2) * 0.6 * drift,
  );
  camera.lookAt(v3);
  const dist = camera.position.distanceTo(v3);
  camera.translateX(mouse.sx * dist * 0.018);
  camera.translateY(-mouse.sy * dist * 0.012);
  camera.lookAt(v3);
  const W = window.innerWidth, Hh = window.innerHeight;
  if (mob) camera.setViewOffset(W, Hh, 0, Hh * (cam.w < 0.5 ? 0.12 : 0.15), W, Hh);
  else camera.setViewOffset(W, Hh, -W * THREE.MathUtils.lerp(0.22, 0.13, gsap.utils.clamp(0, 1, (tNow - 0.4) / 0.8)), 0, W, Hh);

  // chapter text
  chapters.forEach((c, i) => {
    const f = tNow - i;
    let o;
    if (i === 0) o = 1 - gsap.utils.clamp(0, 1, (f - 0.45) / 0.3);
    else if (i === chapters.length - 1) o = gsap.utils.clamp(0, 1, (f + 0.05) / 0.22);
    else o = Math.min(gsap.utils.clamp(0, 1, (f + 0.02) / 0.22), 1 - gsap.utils.clamp(0, 1, (f - 0.72) / 0.18));
    if (i === 0 && !introDone) return;
    const el = inners[i];
    const y = (1 - o) * (f < 0.5 ? 30 : -30);
    if (el._o !== o) { el._o = o; el.style.opacity = o; el.style.transform = `translate3d(0, ${y}px, 0)`; el.style.pointerEvents = o > 0.5 ? 'auto' : 'none'; }
  });

  // HUD
  const stage = Math.min(8, Math.floor(tNow + 0.25));
  if (stage !== lastStage) {
    lastStage = stage;
    stNum.textContent = String(stage).padStart(2, '0');
    stName.textContent = STAGE[stage];
    hudItems.forEach((li) => {
      const i = +li.dataset.i;
      li.classList.toggle('active', i === stage);
      li.classList.toggle('done', i < stage);
    });
  }
  const pct = gsap.utils.clamp(0, 1, (tNow - 0.4) / 8.1);
  stPct.textContent = Math.round(pct * 100);
  stBar.style.transform = `scaleX(${pct})`;
  const inJourney = window.scrollY < journeyEnd - window.innerHeight * 1.05;
  hud.classList.toggle('on', introDone && tNow > 0.6 && inJourney);
  status.classList.toggle('on', introDone && tNow > 0.6 && inJourney);
  const scrimAmt = introDone ? 1 : 0;
  const dark = Math.round(gsap.utils.clamp(0, 1, (P.dusk - 0.25) / 0.6) * 50) / 50;
  scrimL.style.opacity = scrimAmt * (1 - dark);
  scrimD.style.opacity = scrimAmt * dark;
  if (dark !== lastDark) { lastDark = dark; setTheme(dark); }
  nav.classList.toggle('solid', window.scrollY > journeyEnd - window.innerHeight * 0.9);

  // render (skip when the content sections fully cover the canvas)
  if (window.scrollY < journeyEnd) {
    if (Math.abs(tNow - shadowT) > 1e-5 || shadowFrames > 0) { renderer.shadowMap.needsUpdate = true; shadowT = tNow; shadowFrames = Math.max(0, shadowFrames - 1); }
    renderer.render(scene, camera);
    if (introDone) world.adapt(dt * 1000);
    if (P.plan > 0.01 || P.callouts > 0.01 || P.ilabels > 0.01) labelRenderer.render(scene, camera);
  }
}

/* ===================================================================
   INTRO
=================================================================== */
let introDone = false;
function intro() {
  const t = gsap.timeline({ defaults: { ease: 'expo.out' } });
  t.to('#loader', { clipPath: 'inset(0 0 100% 0)', duration: 1.2, ease: 'expo.inOut' })
    .set('#loader', { display: 'none' })
    .add(() => { document.body.classList.remove('is-loading'); lenis.start(); }, '-=0.3');
  H.gfWalls.forEach((w, i) => t.to(w.scale, { x: 1, duration: 1.1, ease: 'power3.inOut' }, 0.55 + i * 0.11));
  t.to(P, { plan: 1, duration: 1.6, ease: 'power2.out' }, 1.0)
    .to('.hero-title .ln > span', { y: 0, duration: 1.4, stagger: 0.12 }, 0.75)
    .to('.chapter-hero .eyebrow, .chapter-hero .hero-sub, .chapter-hero .hero-actions', { opacity: 1, y: 0, duration: 1.2, stagger: 0.1 }, 1.05)
    .to('.scroll-hint', { opacity: 1, duration: 1 }, 1.8)
    .add(() => { introDone = true; }, 1.2);
}

/* ===================================================================
   PAGE INTERACTIONS
=================================================================== */
window.addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
});

// custom cursor
const cursor = $('.cursor');
const cpos = { x: -100, y: -100, tx: -100, ty: -100 };
window.addEventListener('pointermove', (e) => { cpos.tx = e.clientX; cpos.ty = e.clientY; });
gsap.ticker.add(() => {
  cpos.x += (cpos.tx - cpos.x) * 0.22; cpos.y += (cpos.ty - cpos.y) * 0.22;
  cursor.style.transform = `translate3d(${cpos.x}px, ${cpos.y}px, 0)`;
});
document.addEventListener('pointerover', (e) => cursor.classList.toggle('hover', !!e.target.closest('a, button, .hud-steps li, input, select, textarea')));

// navigation
$$('[data-chapter]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goChapter(+a.dataset.chapter); }));
$$('[data-scroll-to]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); lenis.scrollTo(0, { duration: 2.5 }); }));
hudItems.forEach((li) => li.addEventListener('click', () => goChapter(+li.dataset.i)));
$$('a[href^="#"]:not([data-chapter]):not([data-scroll-to])').forEach((a) => a.addEventListener('click', (e) => {
  const el = $(a.getAttribute('href'));
  if (el) { e.preventDefault(); lenis.scrollTo(el, { duration: 2, offset: -40 }); }
}));

// service-card spotlight
$$('.svc').forEach((c) => c.addEventListener('pointermove', (e) => {
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', `${e.clientX - r.left}px`);
  c.style.setProperty('--my', `${e.clientY - r.top}px`);
}));

// reveals & counters
ScrollTrigger.batch('.reveal', {
  start: 'top 88%',
  onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1.2, stagger: 0.09, ease: 'expo.out', overwrite: true }),
});
$$('[data-count]').forEach((el) => {
  const o = { v: 0 };
  ScrollTrigger.create({
    trigger: el, start: 'top 85%', once: true,
    onEnter: () => gsap.to(o, { v: +el.dataset.count, duration: 2, ease: 'power3.out', onUpdate: () => { el.textContent = Math.round(o.v); } }),
  });
});
gsap.fromTo('.footer-word', { yPercent: 30 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });

// form (front-end only)
$('.form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  let ok = true;
  for (const n of ['name', 'phone']) {
    const inp = f.elements[n];
    const bad = !inp.value.trim();
    inp.classList.toggle('invalid', bad);
    if (bad) ok = false;
  }
  const note = $('.form-note', f);
  if (!ok) { note.textContent = 'Please add your name and phone number.'; return; }
  note.textContent = 'Thank you. We’ll be in touch within two working days.';
  f.reset();
});
$('.yr').textContent = new Date().getFullYear();

/* ===================================================================
   BOOT
=================================================================== */
let lastW = window.innerWidth, lastH = window.innerHeight;
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  // ignore the small height jumps from mobile browser toolbars
  if (w === lastW && Math.abs(h - lastH) < 140 && isMobile()) return;
  lastW = w; lastH = h;
  world.resize();
  measure();
  ScrollTrigger.refresh();
}
const menuBtn = $('.menu-btn');
const setMenu = (open) => {
  document.body.classList.toggle('menu-open', open);
  menuBtn.setAttribute('aria-expanded', open);
  $('.mmenu').setAttribute('aria-hidden', !open);
  if (open) lenis.stop(); else lenis.start();
};
menuBtn.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
$$('.mmenu a').forEach((a) => a.addEventListener('click', () => setMenu(false), { capture: true }));
window.addEventListener('resize', onResize);

async function boot() {
  const pct = $('.loader-pct'), bar = $('.loader-bar i');
  const prog = { v: 0 };
  const show = () => { pct.textContent = String(Math.round(prog.v)).padStart(3, '0'); bar.style.transform = `scaleX(${prog.v / 100})`; };
  const p1 = gsap.to(prog, { v: 70, duration: 1.4, ease: 'power2.out', onUpdate: show });

  measure();
  tl.time(0);
  world.setAtmosphere(P);
  try { await Promise.all([document.fonts.ready, renderer.compileAsync(scene, camera)]); } catch (e) { /* compile fallback */ }
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  await p1;
  await gsap.to(prog, { v: 100, duration: 0.5, ease: 'power2.inOut', onUpdate: show });
  measure();
  renderer.setAnimationLoop(frame);
  intro();
}
boot();
