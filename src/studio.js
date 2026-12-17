import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { hydrate } from './icons.js';
import { openRebuild } from './rebuild.js';
import { openBeds } from './beds.js';
import { openMap } from './map-lab.js';
import './studio.css';

export function disposeGroup(group) {
  const geometries = new Set(),
    mats = new Set();
  group.traverse((n) => {
    if (n.geometry) geometries.add(n.geometry);
    if (n.material) for (const m of [n.material].flat()) mats.add(m);
  });
  group.clear();
  geometries.forEach((g) => g.dispose());
  mats.forEach((m) => {
    m.map?.dispose();
    m.dispose();
  });
}

export function openStudio(kind, state, initial = {}) {
  const modal = document.createElement('dialog');
  modal.className = 'studio';
  const layers = kind === 'beds',
    rebuild = kind === 'rebuild';
  if (rebuild) modal.classList.add('rebuild');
  modal.innerHTML = `<div class="labFrame">
  <div class="labHead"><i data-icon="${rebuild ? 'Mountain' : layers ? 'Layers' : 'Map'}"></i><h2 id="labTitle">${rebuild ? 'Rebuild an anticline' : layers ? 'Formation explorer' : 'Map to 3D'}</h2>
  <button class="secondary" id="exportFrame" title="Save current view"><i data-icon="Download"></i><span>Save image</span></button>
  <button class="close" id="exitLab" title="Back to GeoFold"><i data-icon="X"></i></button></div>
  <div class="labStage">
  <canvas id="labCanvas" aria-label="Interactive 3D view. Drag to orbit and use scroll to zoom."></canvas>
  <div class="labName"><h3 id="labTag"></h3><strong id="labName"></strong></div>
  <div class="labTools surface"><button id="labReset" title="Reset camera"><i data-icon="RotateCcw"></i></button><button id="labTop" title="View from above"><i data-icon="Map"></i></button><button id="labZoom" title="Zoom in"><i data-icon="Plus"></i></button><button id="labOut" title="Zoom out"><i data-icon="Minus"></i></button></div>
  <div id="labFoot"></div>
  </div>
  <div class="labControls"></div></div>`;
  modal.setAttribute('aria-labelledby', 'labTitle');
  const $ = (id) => modal.querySelector('#' + id);
  document.body.append(modal);
  hydrate(modal);
  modal.showModal();
  $('exitLab').onclick = () => modal.close();
  const canvas = $('labCanvas');
  const options = { antialias: true, alpha: true, preserveDrawingBuffer: true };
  const context = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
  if (!context) {
    if (rebuild) {
      modal.querySelector('.labTools').hidden = true;
      canvas.setAttribute('aria-label', 'Geological plan view');
      openRebuild({ $, modal, canvas, controls: modal.querySelector('.labControls') }, initial);
      modal.addEventListener('close', () => modal.remove());
    } else {
      modal.close();
      modal.remove();
    }
    return modal;
  }
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...options });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const camera = new THREE.OrthographicCamera(-20, 20, 20, -20, 0.1, 500);
  camera.up.set(0, 0, 1);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minZoom = 0.5;
  orbit.maxZoom = 8;
  orbit.maxPolarAngle = Math.PI * 0.93;
  const scene = new THREE.Scene(),
    group = new THREE.Group();
  const sunlight = new THREE.DirectionalLight('#fff4df', 1.65);
  sunlight.position.set(-15, -23, 37);
  const fill = new THREE.DirectionalLight('#dfefff', 0.65);
  fill.position.set(30, 11, 5);
  scene.add(group, sunlight, fill, new THREE.AmbientLight(0xffffff, 1.35));
  let frame = 0,
    size = 32,
    height = 26,
    direction = new THREE.Vector3(26, -50, 29);
  function draw() {
    if (frame || !modal.open) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (modal.open) renderer.render(scene, camera);
    });
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const k = Math.max(size / w, height / h) / 2;
    camera.left = -w * k;
    camera.right = w * k;
    camera.top = h * k;
    camera.bottom = -h * k;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    draw();
  }
  function face(dir = direction) {
    camera.position.copy(dir).normalize().multiplyScalar(100);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    orbit.target.set(0, 0, 0);
    orbit.update();
    draw();
  }
  function fit(width, high, dir) {
    size = width;
    height = high;
    if (dir) {
      direction = new THREE.Vector3(...dir);
      face();
    }
    resize();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  orbit.addEventListener('change', draw);
  $('labReset').onclick = () => face();
  $('labTop').onclick = () => face(new THREE.Vector3(0, -0.001, 1));
  for (const [id, f] of [
    ['labZoom', 1.2],
    ['labOut', 1 / 1.2],
  ])
    $(id).onclick = () => {
      camera.zoom = THREE.MathUtils.clamp(camera.zoom * f, 0.5, 8);
      camera.updateProjectionMatrix();
      draw();
    };
  $('exportFrame').onclick = () => {
    renderer.render(scene, camera);
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const g = out.getContext('2d');
    g.fillStyle = '#edf3f6';
    g.fillRect(0, 0, out.width, out.height);
    g.drawImage(canvas, 0, 0);
    g.fillStyle = '#183948';
    g.font = 'bold ' + Math.max(13, out.width * 0.024) + 'px sans-serif';
    g.fillText('GeoFold   /   ' + $('labName').textContent, 18, out.height - 16, out.width - 36);
    const a = document.createElement('a');
    a.href = out.toDataURL();
    a.download = 'GeoFold-' + kind + '.png';
    a.click();
  };
  let down;
  const ray = new THREE.Raycaster();
  canvas.onpointerdown = (e) => (down = [e.clientX, e.clientY]);
  canvas.onpointerup = (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      { x: (2 * (e.clientX - r.left)) / r.width - 1, y: 1 - (2 * (e.clientY - r.top)) / r.height },
      camera,
    );
    const hit = ray.intersectObject(group, true).find((h) => h.object.visible && h.object.userData.pick);
    hit?.object.userData.pick(hit);
  };
  modal.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    ro.disconnect();
    orbit.dispose();
    disposeGroup(group);
    renderer.dispose();
    renderer.forceContextLoss();
    modal.remove();
  });
  face();
  resize();
  const ui = {
    $,
    modal,
    controls: modal.querySelector('.labControls'),
    group,
    camera,
    canvas,
    orbit,
    draw,
    fit,
    clear: () => disposeGroup(group),
  };
  if (rebuild) openRebuild(ui, initial);
  else if (layers) openBeds(ui, state, initial);
  else openMap(ui);
  return modal;
}
