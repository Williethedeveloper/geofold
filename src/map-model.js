import * as THREE from 'three';
import { classes, heightField, sample, unitAt } from './cartography.js';

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
function rasterData(image, w, h, aspect = w / h) {
  const scale = Math.min(1, 1536 / Math.max(w, h));
  if (!image || w < 2 || h < 2 || Math.min(w / h, h / w) < 0.04)
    throw Error('Use an image with a shorter side at least 4% of its longer side.');
  const layer = canvas(Math.max(2, Math.round(w * scale)), Math.max(2, Math.round(h * scale)));
  const g = layer.getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'white';
  g.fillRect(0, 0, layer.width, layer.height);
  g.drawImage(image, 0, 0, layer.width, layer.height);
  const small = canvas(256, 256),
    ctx = small.getContext('2d');
  ctx.drawImage(layer, 0, 0, 256, 256);
  const pixels = ctx.getImageData(0, 0, 256, 256).data;
  const grey = {
    w: 256,
    h: 256,
    data: Float32Array.from(
      { length: 256 * 256 },
      (_, i) => 0.2126 * pixels[4 * i] + 0.7152 * pixels[4 * i + 1] + 0.0722 * pixels[4 * i + 2],
    ),
  };
  return { layer, aspect, grey, samples: [], features: [], keys: [] };
}
export async function readImage(file) {
  const img = await createImageBitmap(file);
  try {
    return rasterData(img, img.width, img.height);
  } finally {
    img.close();
  }
}
export async function readTiff(file) {
  const { fromArrayBuffer } = await import('geotiff');
  const tif = await fromArrayBuffer(await file.arrayBuffer()),
    image = await tif.getImage();
  const w = image.getWidth(),
    h = image.getHeight();
  if (w < 2 || h < 2 || w * h > 40000000) throw Error('Crop the TIFF to 40 megapixels or fewer.');
  const scale = Math.min(1, 1024 / Math.max(w, h)),
    W = Math.max(2, Math.round(w * scale)),
    H = Math.max(2, Math.round(h * scale));
  const layer = canvas(W, H),
    ctx = layer.getContext('2d'),
    img = ctx.createImageData(W, H);
  const one =
    image.getSamplesPerPixel() === 1 && image.fileDirectory.getValue('PhotometricInterpretation') !== 3;
  const data = one
    ? await image.readRasters({ samples: [0], interleave: true, width: W, height: H })
    : await image.readRGB({ width: W, height: H, interleave: true });
  let low = Infinity,
    high = -Infinity,
    dem;
  if (one) {
    const no = image.getGDALNoData();
    const heights = Float32Array.from(data, (n) => (!Number.isFinite(n) || n === no ? NaN : n));
    let missing = 0;
    for (const n of heights)
      if (Number.isFinite(n)) {
        low = Math.min(low, n);
        high = Math.max(high, n);
      } else missing++;
    if (!Number.isFinite(low)) throw Error('The TIFF has no valid elevation samples.');
    for (let k = 0; k < heights.length; k++) if (!Number.isFinite(heights[k])) heights[k] = low;
    dem = { data: heights, w: W, h: H, missing };
  }
  for (let k = 0; k < W * H; k++) {
    const value = one ? (dem.data[k] - low) / (high - low || 1) : 0;
    const rgb = one
      ? [65 + 150 * value, 117 + 90 * value, 115 + 44 * value]
      : [data[k * 3], data[k * 3 + 1], data[k * 3 + 2]];
    img.data.set([...rgb, 255], 4 * k);
  }
  ctx.putImageData(img, 0, 0);
  return { ...rasterData(layer, W, H), dem };
}

function paintVectors(m, hidden, c) {
  const g = c.getContext('2d'),
    w = c.width,
    h = c.height;
  g.fillStyle = '#dce6cd';
  g.fillRect(0, 0, w, h);
  const features = m.features.filter((f) => !hidden.has(f.kind));
  const order = ['geology', 'other', 'forest', 'contour', 'water', 'fault', 'road', 'building'];
  features.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const f of features) {
    const { kind, colour, type } = f;
    g.fillStyle = colour;
    g.strokeStyle = colour;
    g.lineWidth = 2;
    g.beginPath();
    for (const path of f.paths) {
      path.forEach(([x, y], k) => (k === 0 ? g.moveTo(x * w, y * h) : g.lineTo(x * w, y * h)));
      if (type === 'Polygon') g.closePath();
    }
    if (type === 'Point') {
      const [x, y] = f.paths[0][0];
      g.beginPath();
      g.arc(x * w, y * h, kind === 'contour' ? 3 : 6, 0, 2 * Math.PI);
      g.fill();
    } else if (type === 'Polygon') {
      g.fill('evenodd');
      g.strokeStyle = '#183d443d';
      g.stroke();
    } else {
      if (kind === 'road') {
        g.lineWidth = 14;
        g.strokeStyle = '#a58140';
        g.stroke();
        g.strokeStyle = '#fcf1c9';
      }
      if (kind === 'fault') g.setLineDash([15, 5]);
      g.lineWidth = { water: 18, road: 10, contour: 1.7, fault: 5 }[kind] || 4;
      g.stroke();
      g.setLineDash([]);
    }
  }
}

export function colourMask(m, field, hidden) {
  const grid = canvas(field.w, field.h),
    g = grid.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(m.layer, 0, 0, grid.width, grid.height);
  const p = g.getImageData(0, 0, grid.width, grid.height).data;
  const labels = new Array(field.w * field.h);
  if (!m.keys.length) return labels;
  for (let i = 0; i < labels.length; i++) {
    let best = Infinity;
    for (const key of m.keys) {
      if (hidden.has(key.kind)) continue;
      const d =
        (p[i * 4] - key.rgb[0]) ** 2 + (p[i * 4 + 1] - key.rgb[1]) ** 2 + (p[i * 4 + 2] - key.rgb[2]) ** 2;
      if (d <= key.tolerance ** 2 && d < best) {
        best = d;
        labels[i] = key;
      }
    }
  }
  return labels;
}
function rockBase(group, points, bottom) {
  const pos = [],
    indices = [];
  points.forEach(([x, y, z], i) => {
    pos.push(x, y, bottom, x, y, z);
    if (i) {
      const k = i * 2;
      indices.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  group.add(
    new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: '#a7a08b', side: THREE.DoubleSide, flatShading: true }),
    ),
  );
}
function extrude(f, group, xy, zAt, units, onPick) {
  const shape = new THREE.Shape(f.paths[0].map((p) => new THREE.Vector2(...xy(...p))));
  for (const ring of f.paths.slice(1))
    shape.holes.push(new THREE.Path(ring.map((p) => new THREE.Vector2(...xy(...p)))));
  let bottom = Infinity,
    roof = -Infinity;
  for (const p of f.paths[0]) {
    const z = zAt(...p);
    bottom = Math.min(bottom, z);
    roof = Math.max(roof, z);
  }
  const metres = f.height > 0 ? f.height : 8;
  const depth = Math.min(9, metres * units) + roof - bottom + 0.05;
  const mesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: f.colour }),
  );
  mesh.position.z = bottom - 0.05;
  mesh.userData.pick = () =>
    onPick(f.name + ' · ' + metres + ' m ' + (f.height > 0 ? 'from feature attributes' : 'assumed height'));
  group.add(mesh);
}
function scatter(group, cells) {
  for (const kind of ['forest', 'building']) {
    const items = cells.filter((i) => i.kind === kind);
    if (!items.length) continue;
    const geometry =
      kind === 'forest'
        ? new THREE.ConeGeometry(0.086, 0.27, 6).rotateX(Math.PI / 2)
        : new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: kind === 'forest' ? '#347759' : '#bc6b4e' }),
      items.length,
    );
    items.forEach(({ x, y, z, w, h, d }, i) => {
      const mat = new THREE.Matrix4();
      if (kind === 'building') mat.makeScale(w, h, d);
      mat.setPosition(x, y, z + (kind === 'forest' ? 0.12 : d * 0.5));
      mesh.setMatrixAt(i, mat);
    });
    group.add(mesh);
  }
}

export function buildMap(ui, m, settings) {
  const { hidden, source, scale } = settings;
  const { group, clear, $, fit, draw } = ui;
  const field = heightField(m, source, 180);
  const span = field.high - field.low;
  const units = 24 / Math.max(m.width || 1000, m.height || 1000);
  const W = 24 * Math.min(1, m.aspect),
    H = 24 * Math.min(1, 1 / m.aspect);
  const xy = (u, v) => [(u - 0.5) * W, (0.5 - v) * H];
  const offset = (n) => (span ? ((n - field.low) / span - 0.5) * scale : 0);
  const zAt = (u, v) => offset(sample(field, u, v));
  const path = [];
  const { w, h } = field;
  // Keep dense fault overlays within the browser's geometry budget.
  const traceCount = m.features.reduce(
    (n, f) => n + (f.kind === 'fault' && f.type === 'LineString' ? f.paths[0].length : 0),
    0,
  );
  const maxSegments = Math.max(1, Math.floor(300000 / Math.max(traceCount, 1)));
  const layer = canvas(Math.round((1344 * W) / 24), Math.round((1344 * H) / 24)),
    g = layer.getContext('2d');
  if (m.layer) g.drawImage(m.layer, 0, 0, layer.width, layer.height);
  else paintVectors(m, hidden, layer);
  const overlay = m.layer ? colourMask(m, field, hidden) : [];
  const spots = [];
  const geometry = new THREE.PlaneGeometry(W, H, w - 1, h - 1);
  const pos = geometry.attributes.position;
  const pick = (message) => ($('labFoot').textContent = message);
  const top = (i, j) => [...xy(i / (w - 1), j / (h - 1)), pos.getZ(i + j * w)];
  let matched = 0;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = i + j * w,
        key = overlay[k],
        z = offset(field.data[k]);
      pos.setZ(k, z);
      if (!key) continue;
      matched++;
      const [x, y] = xy(i / (w - 1), j / (h - 1));
      if (key.kind === 'building' || (key.kind === 'forest' && k % 4 === 0)) {
        spots.push({
          kind: key.kind,
          x,
          y,
          z,
          w: (W / (w - 1)) * 1.01,
          h: (H / (h - 1)) * 1.01,
          d: key.height,
        });
      }
      if (key.kind === 'water' || key.kind === 'road' || key.kind === 'fault' || key.kind === 'geology') {
        g.fillStyle = classes[key.kind][1] + 'aa';
        g.fillRect(
          (i * layer.width) / w,
          (j * layer.height) / h,
          Math.ceil(layer.width / w),
          Math.ceil(layer.height / h),
        );
        if (key.kind === 'fault') pos.setZ(k, z + 0.09);
      }
    }
  geometry.computeVertexNormals();
  const tex = new THREE.CanvasTexture(layer);
  tex.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, side: THREE.DoubleSide });
  const surface = new THREE.Mesh(geometry, material);
  surface.userData.pick = (hit) => {
    const { x: u, y } = hit.uv,
      v = 1 - y,
      raw = sample(field, u, v);
    const key = overlay[Math.round(v * (h - 1)) * w + Math.round(u * (w - 1))];
    const feature = key ? classes[key.kind][0] : hidden.has('geology') ? null : unitAt(m.features, u, v);
    pick(
      (feature ? feature + ' · ' : '') +
        'Map X ' +
        (u * 100).toFixed(1) +
        '% · Y ' +
        ((1 - v) * 100).toFixed(1) +
        '%' +
        (source === 'flat'
          ? ' · no elevation supplied'
          : (source === 'grey' ? ' · relative brightness ' : ' · elevation ') + raw.toFixed(1)),
    );
  };
  clear();
  group.add(surface);
  for (let i = 0; i < w; i++) path.push(top(i, 0));
  for (let j = 1; j < h; j++) path.push(top(w - 1, j));
  for (let i = w - 2; i >= 0; i--) path.push(top(i, h - 1));
  for (let j = h - 2; j >= 0; j--) path.push(top(0, j));
  const bottom = -(span ? scale / 2 : 0) - 1.3;
  rockBase(group, path, bottom);
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: '#716b5d' }),
  );
  base.position.z = bottom;
  group.add(base);
  for (const f of m.features) {
    if (hidden.has(f.kind)) continue;
    if (f.kind === 'building' && f.type === 'Polygon') extrude(f, group, xy, zAt, units, pick);
    if (f.kind === 'fault' && f.type === 'LineString') {
      const pts = [];
      for (let j = 1; j < f.paths[0].length; j++) {
        const [x, y] = f.paths[0][j - 1],
          [a, b] = f.paths[0][j];
        const steps = Math.min(maxSegments, Math.max(1, Math.ceil(Math.hypot(a - x, b - y) * 140)));
        for (let k = 0; k <= steps; k++) {
          const u = x + ((a - x) * k) / steps,
            v = y + ((b - y) * k) / steps;
          pts.push(new THREE.Vector3(...xy(u, v), zAt(u, v) + 0.07));
        }
      }
      const trace = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: f.colour }),
      );
      group.add(trace);
    }
  }
  if (!m.layer && !hidden.has('forest')) {
    const data = g.getImageData(0, 0, layer.width, layer.height).data;
    for (let j = 2; j < h - 2; j += 2)
      for (let i = 2; i < w - 2; i += 2) {
        const u = (i + Math.sin(j * i) * 0.66) / (w - 1),
          v = (j + Math.cos(i * j) * 0.66) / (h - 1);
        const k = (Math.floor(u * layer.width) + Math.floor(v * layer.height) * layer.width) * 4;
        if (data[k] === 112 && data[k + 1] === 165 && data[k + 2] === 113) {
          const [x, y] = xy(u, v);
          spots.push({ kind: 'forest', x, y, z: zAt(u, v) });
        }
      }
  }
  scatter(group, spots);
  fit(36, Math.max(24, 16 + scale), settings.reset ? [27, -47, 38] : null);
  draw();
  return { field, matched };
}
