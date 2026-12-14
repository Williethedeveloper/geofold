import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  UNITS, BLOCK_HALF as H, BLOCK_DEPTH as DEPTH,
  topo, unitIndexAt, bedding, compass, sectionLine, maxSectionOffset, hingeLine,
} from './geology.js';
import { createMaterials } from './material.js';
import { createViews2D } from './views2d.js';

/* ------------------------------ helpers & state ------------------------------ */
const $ = id => document.getElementById(id);
const rad = d => (d * Math.PI) / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad3 = v => String(Math.round(v) % 360).padStart(3, '0');

const state = {
  sign: 1, amp: 1.5, wavelength: 14, axis: 45, plunge: 8,
  tiltDip: 0, tiltAz: 135, relief: 0,
  clipOn: false, clipFlip: false, secAz: 90, secOff: 0,
  measure: false, probe: null, symbols: true, mapMode: 'probe',
  vis: UNITS.map(() => true),
};
const sliders = {};
const foldParams = () => ({
  amp: state.sign * state.amp, wavelength: state.wavelength,
  axisAz: rad(state.axis), plunge: rad(state.plunge),
  tiltDip: rad(state.tiltDip), tiltAz: rad(state.tiltAz),
});

/* ------------------------------ three.js setup ------------------------------ */
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe6ee);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
camera.up.set(0, 0, 1);                       // Z-up: x = east, y = north
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.95;

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);

const { uniforms, blockMat, capMat } = createMaterials();

function makeLabel(text, x, y, z, color = '#1b2a3a') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 90px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sp.scale.set(2, 2, 1); sp.position.set(x, y, z);
  sp.renderOrder = 13;
  return sp;
}
function makeMarker(color) {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color, depthTest: false }));
  const l = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 2)]),
    new THREE.LineBasicMaterial({ color, depthTest: false }));
  s.renderOrder = l.renderOrder = 12;
  g.add(s, l); g.visible = false;
  return g;
}
function clearGroup(g) {
  g.children.forEach(o => { o.geometry?.dispose(); o.material?.dispose(); });
  g.clear();
}

const topMesh = new THREE.Mesh(new THREE.BufferGeometry(), blockMat);
const sideMesh = new THREE.Mesh(new THREE.BufferGeometry(), blockMat);
const capMesh = new THREE.Mesh(new THREE.BufferGeometry(), capMat);
const sectionLine3D = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff2d2d }));
const labelA = makeLabel('A', 0, 0, 0, '#d01010');
const labelB = makeLabel('B', 0, 0, 0, '#d01010');
const measureGroup = new THREE.Group();
const probeMarker = makeMarker(0xd01010);
const hoverMarker = makeMarker(0xffd400);
scene.add(topMesh, sideMesh, capMesh, sectionLine3D, labelA, labelB, measureGroup, probeMarker, hoverMarker);

scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-H - 2, -H, 0.1), 5, 0x1b2a3a, 1.2, 0.7));
scene.add(makeLabel('N', -H - 2, -H + 6.4, 0.1));

/* ------------------------------ geometry ------------------------------ */
const SEG = 160;
const newB = () => ({ pos: [], nor: [], idx: [] });
const toGeometry = b => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setIndex(b.idx);
  return g;
};
const setGeo = (mesh, g) => { mesh.geometry.dispose(); mesh.geometry = g; };

function linePts(x0, y0, x1, y1, n = SEG) {
  const a = [];
  for (let i = 0; i <= n; i++) { const t = i / n; a.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]); }
  return a;
}

// vertical wall from z = -DEPTH up to the topography along a map-view path
function addStrip(b, pts, normal) {
  const base = b.pos.length / 3;
  pts.forEach(([x, y], i) => {
    b.pos.push(x, y, -DEPTH, x, y, topo(x, y, state.relief));
    b.nor.push(...normal, ...normal);
    if (i > 0) {
      const a = base + (i - 1) * 2, c = base + i * 2;
      b.idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  });
}

function buildSides() {
  const b = newB();
  addStrip(b, linePts(-H, -H, H, -H), [0, -1, 0]);
  addStrip(b, linePts(H, -H, H, H), [1, 0, 0]);
  addStrip(b, linePts(H, H, -H, H), [0, 1, 0]);
  addStrip(b, linePts(-H, H, -H, -H), [-1, 0, 0]);
  const k = b.pos.length / 3;
  b.pos.push(-H, -H, -DEPTH, H, -H, -DEPTH, H, H, -DEPTH, -H, H, -DEPTH);
  for (let i = 0; i < 4; i++) b.nor.push(0, 0, -1);
  b.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  return toGeometry(b);
}

function buildTop() {
  const M = 120, b = newB(), e = 0.05, r = state.relief;
  for (let j = 0; j <= M; j++) {
    for (let i = 0; i <= M; i++) {
      const x = -H + (2 * H * i) / M, y = -H + (2 * H * j) / M;
      const tx = (topo(x + e, y, r) - topo(x - e, y, r)) / (2 * e);
      const ty = (topo(x, y + e, r) - topo(x, y - e, r)) / (2 * e);
      const l = Math.hypot(tx, ty, 1);
      b.pos.push(x, y, topo(x, y, r));
      b.nor.push(-tx / l, -ty / l, 1 / l);
    }
  }
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const a = j * (M + 1) + i, bb = a + 1, c = a + M + 1, d = c + 1;
      b.idx.push(a, bb, c, bb, d, c);
    }
  }
  return toGeometry(b);
}

/* ------------------------------ section (any angle) ------------------------------ */
function updateSection() {
  const S = sectionLine(rad(state.secAz), state.secOff);
  const f = state.clipFlip ? -1 : 1;
  // the side where dot(m, p) > d is removed; the cut face looks toward +m
  uniforms.uClipOn.value = state.clipOn ? 1 : 0;
  uniforms.uClipN.value.set(f * S.nx, f * S.ny, 0);
  uniforms.uClipD.value = f * state.secOff;

  const pts = linePts(S.ax, S.ay, S.bx, S.by);
  capMesh.visible = state.clipOn;
  if (state.clipOn) {
    const b = newB();
    addStrip(b, pts, [f * S.nx, f * S.ny, 0]);
    setGeo(capMesh, toGeometry(b));
  }
  const lp = pts.map(([x, y]) => new THREE.Vector3(x, y, topo(x, y, state.relief) + 0.05));
  setGeo(sectionLine3D, new THREE.BufferGeometry().setFromPoints(lp));
  labelA.position.set(S.ax - S.dx * 1.2, S.ay - S.dy * 1.2, topo(S.ax, S.ay, state.relief) + 0.8);
  labelB.position.set(S.bx + S.dx * 1.2, S.by + S.dy * 1.2, topo(S.bx, S.by, state.relief) + 0.8);
}

function setSection(azDeg, off) {
  azDeg = ((Math.round(azDeg) % 360) + 360) % 360;
  const mo = maxSectionOffset(rad(azDeg));
  state.secAz = azDeg;
  state.secOff = clamp(off, -mo, mo);
  for (const k of ['secAz', 'secOff']) {
    if (sliders[k]) { sliders[k].input.value = state[k]; sliders[k].refresh(); }
  }
  updateSection();
  views.invalidate({ sec: true });
}

// called while the user drags a line on the map
function onSectionDrawn(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  if (Math.hypot(dx, dy) < 0.6) return;
  const azDeg = Math.round((((Math.atan2(dx, dy) * 180) / Math.PI) + 360) % 360);
  const az = rad(azDeg);
  const off = ax * Math.cos(az) - ay * Math.sin(az);
  if (!state.clipOn) { state.clipOn = true; $('clipOn').checked = true; }
  setSection(azDeg, Math.round(off * 4) / 4);
}

/* ------------------------------ terrain / fold updates ------------------------------ */
function rebuildTerrain() {
  setGeo(topMesh, buildTop());
  setGeo(sideMesh, buildSides());
  updateSection();
}
function updateFoldUniforms() {
  const p = foldParams();
  uniforms.uAmp.value = p.amp; uniforms.uWave.value = p.wavelength;
  uniforms.uAxis.value = p.axisAz; uniforms.uPlunge.value = p.plunge;
  uniforms.uTiltDip.value = p.tiltDip; uniforms.uTiltAz.value = p.tiltAz;
}
function refreshAll() {
  updateFoldUniforms();
  rebuildTerrain();
  updateProbe();
  views.invalidate({ map: true, sec: true });
}
const onFold = () => { updateFoldUniforms(); updateProbe(); views.invalidate({ map: true, sec: true }); };
const onRelief = () => { rebuildTerrain(); updateProbe(); views.invalidate({ map: true, sec: true }); };
const onSecSlider = () => setSection(state.secAz, state.secOff);

/* ------------------------------ camera views ------------------------------ */
function viewMap() { camera.position.set(0, -0.01, 48); controls.target.set(0, 0, 0); controls.update(); }
function view3D() { camera.position.set(-17, -27, 19); controls.target.set(0, 0, -2); controls.update(); }

/* ------------------------------ strike & dip probe (shared by map and 3D) ------------------------------ */
const measureOut = $('measureOut');

function setProbe(x, y) {
  state.probe = { x: clamp(x, -H, H), y: clamp(y, -H, H) };
  updateProbe();
  views.invalidate({});
}

function updateProbe() {
  clearGroup(measureGroup);
  if (!state.probe) {
    probeMarker.visible = false;
    measureOut.textContent = 'Click the map (Probe mode), or switch on the 3D click probe and click the top surface.';
    return;
  }
  const { x, y } = state.probe;
  const p = foldParams();
  const z = topo(x, y, state.relief);
  const b = bedding(x, y, p);
  const unit = UNITS[unitIndexAt(x, y, z, p)];
  measureOut.innerHTML =
    (b.dip < 0.5
      ? 'Bedding is <b>horizontal</b>'
      : `Strike/dip: <b>${pad3(b.strike)}° / ${Math.round(b.dip)}° ${compass(b.dipDir)}</b><br>Dip direction: ${pad3(b.dipDir)}°`) +
    `<br>Unit ${unit.id}: ${unit.lith}<br><span class="muted">E ${x.toFixed(1)}, N ${y.toFixed(1)}</span>`;

  probeMarker.position.set(x, y, z);
  probeMarker.visible = true;

  const pt = new THREE.Vector3(x, y, z);
  const n = new THREE.Vector3(...b.normal);
  const origin = pt.clone().addScaledVector(n, 0.04);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.3, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthTest: false }));
  disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  disc.position.copy(origin);
  disc.renderOrder = 10;
  measureGroup.add(disc);

  const sk = rad(b.strike), dd = rad(b.dipDir), dp = rad(b.dip);
  const strikeVec = new THREE.Vector3(Math.sin(sk), Math.cos(sk), 0).multiplyScalar(1.6);
  const dipVec = new THREE.Vector3(Math.sin(dd) * Math.cos(dp), Math.cos(dd) * Math.cos(dp), -Math.sin(dp));
  const mat = () => new THREE.LineBasicMaterial({ color: 0x000000, depthTest: false });
  const l1 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin.clone().sub(strikeVec), origin.clone().add(strikeVec)]), mat());
  const l2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin.clone(), origin.clone().add(dipVec)]), mat());
  l1.renderOrder = l2.renderOrder = 11;
  measureGroup.add(l1, l2);
}

function setHover(pt) {
  if (!pt) { hoverMarker.visible = false; return; }
  hoverMarker.position.set(pt.x, pt.y, pt.z);
  hoverMarker.visible = true;
}

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downXY = null;
canvas.addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; });
canvas.addEventListener('pointercancel', () => { downXY = null; });
canvas.addEventListener('pointerup', e => {
  if (!downXY) return;
  const moved = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
  downXY = null;
  if (!state.measure || moved > 4) return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(topMesh).find(h =>
    !(state.clipOn && uniforms.uClipN.value.dot(h.point) > uniforms.uClipD.value));
  if (hit) setProbe(hit.point.x, hit.point.y);
});

const btnMeasure = $('btnMeasure');
btnMeasure.addEventListener('click', () => {
  state.measure = !state.measure;
  btnMeasure.classList.toggle('active', state.measure);
  btnMeasure.textContent = `3D click probe: ${state.measure ? 'ON' : 'OFF'}`;
  canvas.style.cursor = state.measure ? 'crosshair' : '';
});

/* ------------------------------ 2D panels ------------------------------ */
const views = createViews2D({
  mapCanvas: $('mapC'), secCanvas: $('secC'), mapInfo: $('mapInfo'), secInfo: $('secInfo'),
  get: () => ({
    p: foldParams(), relief: state.relief, vis: state.vis,
    sec: { az: rad(state.secAz), off: state.secOff },
    probe: state.probe, symbols: state.symbols, mode: state.mapMode,
  }),
  onProbe: setProbe,
  onSection: onSectionDrawn,
  onHover: setHover,
});

function setMapMode(mode) {
  state.mapMode = mode;
  $('modeProbe').classList.toggle('active', mode === 'probe');
  $('modeSec').classList.toggle('active', mode === 'section');
}
$('modeProbe').addEventListener('click', () => setMapMode('probe'));
$('modeSec').addEventListener('click', () => setMapMode('section'));
$('symOn').addEventListener('change', e => { state.symbols = e.target.checked; views.invalidate({}); });
$('twoDOn').addEventListener('change', e => {
  $('work').classList.toggle('no2d', !e.target.checked);
  setTimeout(resize, 0);
});

/* ------------------------------ UI: sliders ------------------------------ */
const foldKeys = ['amp', 'wavelength', 'axis', 'plunge', 'tiltDip', 'tiltAz'];
const signSel = $('signSel');
const deg = v => `${v}°`;
const bearing = v => `${pad3(v)}° (${compass(v)})`;

const SLIDER_DEFS = [
  { key: 'amp', label: 'Amplitude', min: 0.3, max: 3, step: 0.1, fmt: v => v.toFixed(1), parent: 'foldControls', on: onFold },
  { key: 'wavelength', label: 'Wavelength', min: 8, max: 24, step: 1, fmt: v => v, parent: 'foldControls', on: onFold },
  { key: 'axis', label: 'Axis trend (plunge direction)', min: 0, max: 355, step: 5, fmt: bearing, parent: 'foldControls', on: onFold },
  { key: 'plunge', label: 'Plunge', min: 0, max: 25, step: 1, fmt: deg, parent: 'foldControls', on: onFold },
  { key: 'tiltDip', label: 'Regional tilt', min: 0, max: 20, step: 1, fmt: deg, parent: 'foldControls', on: onFold },
  { key: 'tiltAz', label: 'Tilt direction', min: 0, max: 355, step: 5, fmt: bearing, parent: 'foldControls', on: onFold },
  { key: 'relief', label: 'Topographic relief', min: 0, max: 2, step: 0.1, fmt: v => (v === 0 ? 'flat' : v.toFixed(1)), parent: 'terrainControls', on: onRelief },
  { key: 'secAz', label: 'Section direction (A → B)', min: 0, max: 359, step: 1, fmt: bearing, parent: 'sectionControls', on: onSecSlider },
  { key: 'secOff', label: 'Shift section to the right of A → B', min: -14, max: 14, step: 0.25, fmt: v => v.toFixed(2), parent: 'sectionControls', on: onSecSlider },
];

function addSlider(def) {
  const row = document.createElement('label');
  row.className = 'row';
  row.innerHTML = `<span>${def.label}</span><output></output><input type="range" min="${def.min}" max="${def.max}" step="${def.step}">`;
  const input = row.querySelector('input'), out = row.querySelector('output');
  const s = {
    input, locked: false,
    refresh() { out.textContent = s.locked ? '?' : def.fmt(state[def.key]); },
  };
  input.value = state[def.key];
  input.addEventListener('input', () => {
    state[def.key] = parseFloat(input.value);
    s.refresh();
    def.on();
  });
  $(def.parent).appendChild(row);
  s.refresh();
  sliders[def.key] = s;
}
SLIDER_DEFS.forEach(addSlider);

signSel.addEventListener('change', () => { state.sign = parseInt(signSel.value); onFold(); });

const clipOnEl = $('clipOn'), clipFlipEl = $('clipFlip');
clipOnEl.addEventListener('change', () => { state.clipOn = clipOnEl.checked; updateSection(); });
clipFlipEl.addEventListener('change', () => { state.clipFlip = clipFlipEl.checked; updateSection(); });

$('secEW').addEventListener('click', () => setSection(90, 0));
$('secNS').addEventListener('click', () => setSection(0, 0));
$('secPerp').addEventListener('click', () => setSection(state.axis + 90, 0));
$('secPar').addEventListener('click', () => setSection(state.axis, 0));
$('btnMap').addEventListener('click', viewMap);
$('btn3D').addEventListener('click', view3D);

function syncUI() {
  for (const k in sliders) { sliders[k].input.value = state[k]; sliders[k].refresh(); }
  signSel.value = String(state.sign);
  clipOnEl.checked = state.clipOn;
  clipFlipEl.checked = state.clipFlip;
  $('symOn').checked = state.symbols;
}

/* ------------------------------ shareable link ------------------------------ */
const SHARE_KEYS = ['sign', 'amp', 'wavelength', 'axis', 'plunge', 'tiltDip', 'tiltAz', 'relief', 'secAz', 'secOff'];
function loadHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  for (const k of SHARE_KEYS) {
    if (!q.has(k)) continue;
    const v = parseFloat(q.get(k));
    if (Number.isFinite(v)) state[k] = v;
  }
  for (const k of ['clipOn', 'clipFlip']) if (q.has(k)) state[k] = q.get(k) === '1';
  state.sign = state.sign < 0 ? -1 : 1;
  SLIDER_DEFS.forEach(d => { state[d.key] = clamp(state[d.key], d.min, d.max); });
}
function flash(btn, text) {
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;   // remember the original label
  btn.textContent = text;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1600);
}
$('btnLink').addEventListener('click', async () => {
  const btn = $('btnLink');
  if (quiz) { flash(btn, 'Finish the challenge first'); return; }
  const q = new URLSearchParams();
  SHARE_KEYS.forEach(k => q.set(k, state[k]));
  q.set('clipOn', state.clipOn ? '1' : '0');
  q.set('clipFlip', state.clipFlip ? '1' : '0');
  const url = `${location.origin}${location.pathname}#${q}`;
  try { await navigator.clipboard.writeText(url); flash(btn, 'Link copied ✔'); }
  catch { window.prompt('Copy this link:', url); }
});

/* ------------------------------ UI: legend ------------------------------ */
const legend = $('legend');
for (let i = UNITS.length - 1; i >= 0; i--) {
  const u = UNITS[i];
  const row = document.createElement('div');
  row.className = 'item';
  row.innerHTML = `<label><input type="checkbox" checked><span class="sw" style="background:${u.color}"></span>${u.id} – ${u.lith}</label>`;
  row.querySelector('input').addEventListener('change', e => {
    state.vis[i] = e.target.checked;
    uniforms.uVis.value[i] = e.target.checked ? 1 : 0;
    views.invalidate({ map: true, sec: true });
  });
  legend.appendChild(row);
}

/* ------------------------------ UI: challenge ------------------------------ */
const qBody = $('quizBody'), qType = $('qType'), qPlunge = $('qPlunge');
const qResult = $('qResult'), qLevel = $('qLevel'), qHint = $('qHint');
qPlunge.innerHTML = '<option value="none">Does not plunge</option>' +
  [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<option value="${a}">Plunges toward ${compass(a)}</option>`).join('');

let quiz = null, hintN = 0;
const score = { right: 0, total: 0 };
const HINTS = [
  'Hint 1: find the oldest and youngest units on the map (A is oldest). Which one is in the centre of the structure?',
  'Hint 2: use the probe on both sides of the centre. Do the beds dip toward the centre or away from it?',
  'Hint 3: look for where the bands close around the centre. An anticline closes in the direction it plunges. A syncline opens in the direction it plunges.',
  'Hint 4: draw a section across the structure (Draw section on the map) and look at the profile of the beds.',
];

function lockFold(on) {
  $('foldControls').classList.toggle('locked', on);
  signSel.disabled = on;
  $('secPerp').disabled = $('secPar').disabled = on;   // these would reveal the axis direction
  foldKeys.forEach(k => { sliders[k].input.disabled = on; sliders[k].locked = on; sliders[k].refresh(); });
}

function randomFold(level) {
  const pick = a => a[Math.floor(Math.random() * a.length)];
  return {
    sign: Math.random() < 0.5 ? 1 : -1,
    axis: 45 * Math.floor(Math.random() * 8),
    plunge: Math.random() < 0.3 ? 0 : pick([8, 12, 16, 20]),
    amp: Math.round((1.2 + Math.random() * 1.3) * 10) / 10,
    wavelength: 10 + Math.floor(Math.random() * 8),
    tiltDip: level === 'easy' ? 0 : pick([3, 5, 8]),
    tiltAz: 45 * Math.floor(Math.random() * 8),
    relief: level === 'hard' ? pick([0.8, 1.2, 1.6]) : 0,
  };
}

// Reject cases whose answer would be ambiguous for a student:
//  - effective plunge of only 1-4 degrees (hard to see)
//  - plunge direction close to the boundary between two 45-degree answer options
function isAmbiguous(h) {
  if (h.plunge >= 1 && h.plunge < 4) return true;
  if (h.plunge >= 4) {
    const r = ((h.trend % 45) + 45) % 45;
    if (Math.abs(r - 22.5) < 6) return true;
  }
  return false;
}

$('newQuiz').addEventListener('click', () => {
  let c, h;
  do {
    c = randomFold(qLevel.value);
    h = hingeLine({ plunge: rad(c.plunge), axisAz: rad(c.axis), tiltDip: rad(c.tiltDip), tiltAz: rad(c.tiltAz) });
  } while (isAmbiguous(h));

  quiz = { sign: c.sign, hinge: h, tilted: c.tiltDip > 0 };
  Object.assign(state, c, { clipOn: false, symbols: false, probe: null });
  hintN = 0;
  syncUI(); refreshAll(); lockFold(true);
  qResult.hidden = true; qResult.textContent = '';
  qBody.hidden = false; qHint.hidden = false;
  viewMap();
});

qHint.addEventListener('click', () => {
  qResult.hidden = false;
  qResult.textContent = HINTS[Math.min(hintN++, HINTS.length - 1)];
});

$('qCheck').addEventListener('click', () => {
  if (!quiz) return;
  const h = quiz.hinge, plunges = h.plunge >= 1;
  const typeOK = parseInt(qType.value) === quiz.sign;
  const want = plunges ? String((Math.round(h.trend / 45) * 45) % 360) : 'none';
  const plungeOK = qPlunge.value === want;
  const name = quiz.sign > 0 ? 'anticline' : 'syncline';
  const why = quiz.sign > 0
    ? 'Oldest rocks crop out in the core and the beds dip away from the axis.'
    : 'Youngest rocks crop out in the core and the beds dip toward the axis.';
  const pl = plunges
    ? `${Math.round(h.plunge)}° toward ${compass(h.trend)}` +
      (quiz.tilted ? ' (fold plunge combined with the regional tilt). ' : '. ') +
      (quiz.sign > 0 ? 'An anticline closes (noses) in the direction it plunges.' : 'A syncline opens in the direction it plunges.')
    : 'Outcrop bands run straight and parallel, so there is no plunge.';
  score.total++;
  if (typeOK && plungeOK) score.right++;
  $('score').textContent = `${score.right}/${score.total} correct`;
  qResult.hidden = false;
  qResult.innerHTML =
    `${typeOK ? '✔' : '✘'} <b>${name}</b>: ${why}<br>${plungeOK ? '✔' : '✘'} Plunge: ${pl}<br>` +
    '<span class="muted">Controls are now unlocked so you can explore.</span>';
  lockFold(false);
  quiz = null;
  qHint.hidden = true;
});

/* ------------------------------ start ------------------------------ */
loadHash();
setSection(state.secAz, state.secOff);
syncUI();
refreshAll();
resize();
view3D();

(function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
})();