import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  BLOCK_HALF as H,
  BLOCK_DEPTH as DEPTH,
  ground,
  bedding,
  sectionLine,
  unitIndexAt,
} from './geology.js';
import { createMaterials } from './material.js';

const rad = (d) => (d * Math.PI) / 180;
const up = new THREE.Vector3(0, 0, 1);
const $ = (id) => document.getElementById(id);

export function createBlock(state, onHit) {
  const canvas = $('c');
  const options = { alpha: true, antialias: true };
  const context = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...options });
  const stillRatio = Math.min(window.devicePixelRatio, 2);
  const info = context.getExtension('WEBGL_debug_renderer_info');
  const software =
    info && /swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
  renderer.setPixelRatio(stillRatio);
  const scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-20, 20, 15, -15, 0.1, 220);
  camera.up.copy(up);
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.497;
  controls.minPolarAngle = 0.015;
  controls.minZoom = 0.55;
  controls.maxZoom = 5;
  // In Three r160 an orthographic update emits change even when the camera
  // hasn't moved. Rotate directly and draw on demand so the GPU rests at idle.
  controls.enableDamping = false;
  const { uniforms: u, blockMat, capMat, topMat } = createMaterials();
  const segment = 176;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, H * 2, segment, segment), topMat);
  scene.add(top);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, H * 2), blockMat);
  floor.geometry.translate(0, 0, -DEPTH);
  scene.add(floor);

  // Shared edge samples keep the cap and walls in contact with the landscape.
  const makeWall = (material = blockMat) => {
    const g = new THREE.PlaneGeometry(1, 1, segment, 1);
    const mesh = new THREE.Mesh(g, material);
    scene.add(mesh);
    return mesh;
  };
  const detailed = top.geometry,
    coarse = new THREE.PlaneGeometry(H * 2, H * 2, 64, 64);
  function playback(on) {
    if (!software) return;
    renderer.setPixelRatio(on ? 0.67 : stillRatio);
    top.geometry = on ? coarse : detailed;
    previousSurface = '';
    if (!on && p) update(p);
    resize();
  }
  const walls = [makeWall(), makeWall(), makeWall(), makeWall()],
    cap = makeWall(capMat);
  const line = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xf15c3a, depthTest: false }),
  );
  line.renderOrder = 9;
  scene.add(line);
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 coord;
      void main(){coord=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 coord;
      uniform vec3 uClipN;
      uniform float uClipD,uClipOn;
      void main(){
        vec2 q=coord-vec2(.25,.25);
        vec2 edge=max(abs(q)-vec2(9.6),vec2(0.));
        float d=max(length(edge),max(0.,dot(q,uClipN.xy)-uClipD)*uClipOn);
        float a=.32*exp(-d*d*.27)+.13*exp(-d*d*.07);
        gl_FragColor=vec4(.115,.185,.235,a);
      }`,
    }),
  );
  shade.position.z = -DEPTH - 0.32;
  scene.add(shade);

  const probeGroup = new THREE.Group(),
    hover = new THREE.Mesh(
      new THREE.SphereGeometry(0.14),
      new THREE.MeshBasicMaterial({ color: 0xffcd35, depthTest: false }),
    );
  hover.visible = false;
  hover.renderOrder = 12;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.86, 36),
    new THREE.MeshBasicMaterial({
      color: 0xffffee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    }),
  );
  const strike = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x143144, depthTest: false, transparent: true }),
  );
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.12),
    new THREE.MeshBasicMaterial({ color: 0xd84230, depthTest: false, transparent: true }),
  );
  probeGroup.add(disc, strike, dot);
  disc.renderOrder = 10;
  strike.renderOrder = 11;
  dot.renderOrder = 12;
  scene.add(probeGroup, hover);
  let pending = 0,
    p,
    sl;
  const surface = (x, y) => ground(x, y, state.relief, p);
  const removed = (x, y) =>
    state.clipOn && (state.clipFlip ? -1 : 1) * (x * sl.nx + y * sl.ny - state.secOff) > 0.001;

  const markers = $('markers');
  function label(text, x, y, z) {
    const d = document.createElement('div');
    d.textContent = text;
    d.anchor = new THREE.Vector3(x, y, z);
    markers.append(d);
  }
  function positionLabels() {
    const a = Math.atan2(camera.position.x - controls.target.x, controls.target.y - camera.position.y);
    $('compass').style.transform = 'rotate(' + a + 'rad)';
    $('compass')
      .querySelectorAll('text')
      .forEach((node) =>
        node.setAttribute(
          'transform',
          'rotate(' +
            (-a * 180) / Math.PI +
            ' ' +
            node.getAttribute('x') +
            ' ' +
            node.getAttribute('y') +
            ')',
        ),
      );
    for (const d of markers.children) {
      const s = d.anchor.clone().project(camera);
      d.style.left = (s.x + 1) * 50 + '%';
      d.style.top = (1 - s.y) * 50 + '%';
    }
  }
  function updateProbe() {
    markers.replaceChildren();
    if (state.clipOn) {
      label('A', sl.ax, sl.ay, surface(sl.ax, sl.ay));
      label('B', sl.bx, sl.by, surface(sl.bx, sl.by));
    }
    if (state.labels && p.amp !== 0) {
      const c = Math.cos(p.axisAz),
        s = Math.sin(p.axisAz);
      for (const k of [-1, 0, 1]) {
        const v = k * p.wavelength * 0.27;
        // Spread the callouts along strike when looking across the hinge.
        const a = Math.atan2(camera.position.x - controls.target.x, controls.target.y - camera.position.y);
        const along = Math.sin(p.axisAz + a) * Math.cos(p.axisAz + a) > 0 ? 3.4 : -3.4;
        const x = v * c + k * along * s,
          y = -v * s + k * along * c;
        if (removed(x, y)) continue;
        label(k ? 'Limb' : 'Hinge zone', x, y, surface(x, y));
      }
    }
    for (const pin of state.pins)
      if (!removed(pin.x, pin.y)) label(pin.text, pin.x, pin.y, surface(pin.x, pin.y));
    const pt = state.probe;
    probeGroup.visible = !!pt && !removed(pt.x, pt.y);
    if (probeGroup.visible) {
      const { x, y } = pt,
        b = bedding(x, y, p);
      probeGroup.position.set(x, y, surface(x, y));
      disc.quaternion.setFromUnitVectors(up, new THREE.Vector3(...b.normal));
      const k = rad(b.strike),
        d = rad(b.dipDir),
        f = rad(b.dip);
      const sv = new THREE.Vector3(Math.sin(k), Math.cos(k), 0);
      strike.visible = b.dip >= 0.5;
      strike.geometry.setFromPoints([
        sv.clone().negate(),
        sv,
        new THREE.Vector3(),
        new THREE.Vector3(Math.sin(d) * Math.cos(f), Math.cos(d) * Math.cos(f), -Math.sin(f)).multiplyScalar(
          0.75,
        ),
      ]);
    }
    request();
  }
  function updateWall(mesh, ax, ay, bx, by, nx, ny) {
    const g = mesh.geometry,
      { position, normal } = g.attributes,
      points = [];
    for (let i = 0; i <= segment; i++) {
      const t = i / segment,
        x = ax + (bx - ax) * t,
        y = ay + (by - ay) * t,
        z = surface(x, y),
        j = i + segment + 1;
      position.setXYZ(i, x, y, z);
      position.setXYZ(j, x, y, -DEPTH);
      normal.setXYZ(i, nx, ny, 0);
      normal.setXYZ(j, nx, ny, 0);
      if (mesh === cap) points.push(new THREE.Vector3(x, y, z + 0.02));
    }
    normal.needsUpdate = position.needsUpdate = true;
    g.computeBoundingSphere();
    if (mesh === cap) {
      line.geometry.setFromPoints(points);
      line.geometry.computeBoundingSphere();
    }
  }
  function section() {
    sl = sectionLine(rad(state.secAz), state.secOff);
    const f = state.clipFlip ? -1 : 1;
    u.uClipN.value.set(f * sl.nx, f * sl.ny, 0);
    u.uClipOn.value = state.clipOn ? 1 : 0;
    u.uClipD.value = f * state.secOff;
    cap.visible = line.visible = state.clipOn;
    if (cap.visible) updateWall(cap, sl.ax, sl.ay, sl.bx, sl.by, f * sl.nx, f * sl.ny);
    updateProbe();
  }

  let previousSurface = '';
  function update(params) {
    p = params;
    // Reframe tall intermediate stages smoothly, preserving the user's orbit and zoom.
    const rise = Math.min(1, state.time * 4, 4 * (1 - state.time));
    const extra = Math.max(0, p.amp + 14 * (Math.tan(p.plunge) + Math.tan(p.tiltDip)) - 3);
    const newHeight = 20.8 + rise * (4 + extra);
    if (fitHeight !== newHeight) {
      fitHeight = newHeight;
      fitOffset = rise * (2 + extra * 0.45);
      resize();
    }
    for (const k of ['amp', 'plunge', 'tiltDip', 'tiltAz', 'lift'])
      u['u' + k[0].toUpperCase() + k.slice(1)].value = p[k];
    u.uAxis.value = p.axisAz;
    u.uWave.value = p.wavelength;
    u.uCover.value = state.cover && state.relief > 0 ? Math.max(0, (state.time - 0.94) / 0.06) : 0;
    u.uVis.value = state.vis.map((v) => (v ? 1 : 0));
    const key = state.relief + ' ' + (state.time === 1 ? 'present' : JSON.stringify(p));
    if (key !== previousSurface) {
      previousSurface = key;
      const g = top.geometry,
        pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, surface(pos.getX(i), pos.getY(i)));
      pos.needsUpdate = true;
      g.computeVertexNormals();
      g.computeBoundingSphere();
      updateWall(walls[0], -H, -H, H, -H, 0, -1);
      updateWall(walls[1], H, -H, H, H, 1, 0);
      updateWall(walls[2], H, H, -H, H, -H, 0, 1);
      updateWall(walls[3], -H, H, -H, -H, -1, 0);
    }
    section();
  }

  function request() {
    if (!pending)
      pending = requestAnimationFrame(() => {
        pending = 0;
        if (!canvas.clientWidth) return;
        renderer.render(scene, camera);
        positionLabels();
      });
  }
  controls.addEventListener('change', request);
  let fitHeight = 20.8,
    fitOffset = 0;
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (
      canvas.width !== Math.floor(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(h * renderer.getPixelRatio())
    )
      renderer.setSize(w, h, false);
    const mobile = w < 650;
    const inset = state.inset && !mobile ? $('flat').offsetWidth : 0;
    const scale = Math.max(1, Math.min((w - inset - (mobile ? 49 : 95)) / 28.6, h / fitHeight));
    const x = Math.max(1, w / (2 * scale)),
      y = Math.max(1, h / (2 * scale)),
      shift = ((mobile ? 16 : 9) - inset / 2) / scale;
    camera.left = -x - shift;
    camera.right = x - shift;
    camera.top = y + fitOffset;
    camera.bottom = -y + fitOffset;
    camera.updateProjectionMatrix();
    request();
  }
  function view(az = 29, elev = 24) {
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.target.set(0, 0, -2.65);
    camera.position
      .set(
        Math.sin(rad(az)) * Math.cos(rad(elev)),
        -Math.cos(rad(az)) * Math.cos(rad(elev)),
        Math.sin(rad(elev)),
      )
      .multiplyScalar(57)
      .add(controls.target);
    controls.update();
    request();
  }
  function zoom(f) {
    camera.zoom = THREE.MathUtils.clamp(camera.zoom * f, controls.minZoom, controls.maxZoom);
    camera.updateProjectionMatrix();
    request();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const raycaster = new THREE.Raycaster();
  let down = null;
  canvas.addEventListener('pointerdown', (e) => {
    down = [e.clientX, e.clientY];
  });
  canvas.addEventListener('pointercancel', () => {
    down = null;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || e.button !== 0) return;
    down = null;
    const r = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 },
      camera,
    );
    const hit = raycaster
      .intersectObject(top)
      .find(({ point: q }) => !removed(q.x, q.y) && state.vis[unitIndexAt(q.x, q.y, q.z, p)]);
    onHit(hit?.point);
  });
  view();
  resize();
  return {
    update,
    section,
    updateProbe,
    view,
    zoom,
    resize,
    playback,
    hover(pt) {
      hover.visible = !!pt;
      if (pt) hover.position.copy(pt);
      request();
    },
  };
}
