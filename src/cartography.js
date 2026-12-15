// Map coordinates are normalised to the displayed raster (u right, v down).
export const classes = {
  water: ['Water', '#439ebe'],
  forest: ['Vegetation', '#70a571'],
  road: ['Road', '#d5a149'],
  building: ['Building', '#b65b44'],
  geology: ['Geological unit', '#d9a891'],
  fault: ['Fault / contact', '#9b3146'],
  contour: ['Elevation', '#8d7555'],
  other: ['Other', '#909da3'],
};
export function numeric(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const f = parseFloat(v);
  return Number.isFinite(f) ? f : null;
}
function classify(p) {
  const type = [
    p.class,
    p.type,
    p.kind,
    p.layer,
    p.feature,
    p.natural,
    p.landuse,
    p.geology,
    p.fclass,
    p.name,
  ]
    .join(' ')
    .toLowerCase();
  if ((p.building && p.building !== 'no') || /building|house|structure/.test(type)) return 'building';
  if (p.highway || /highway|road|street|railway|path/.test(type)) return 'road';
  if (p.waterway || /lake|water|stream|river|reservoir|ocean|canal/.test(type)) return 'water';
  if (/forest|park|tree|wood|vegetation|grass/.test(type)) return 'forest';
  if (p.fault || /fault|contact|thrust|lineament|dyke|dike/.test(type)) return 'fault';
  if (
    p.lithology ||
    p.geology ||
    p.formation ||
    p.unit ||
    /geolog|strat|rock|sandstone|limestone|shale|outcrop/.test(type)
  )
    return 'geology';
  if (/contour|elevation|height/.test(type) || p.ele != null || p.elevation != null || p.contour != null)
    return 'contour';
  return 'other';
}
export function vectors(input) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    total = 0;
  const features = [],
    units = new Map();
  const palette = ['#e5bb7d', '#aec5bc', '#cc8467', '#99b3cf', '#bfadd7', '#d2c47c', '#c9959b', '#88b5b5'];
  function add(geom, p, depth = 0) {
    if (!geom) return;
    if (depth > 8) throw Error('Too many nested geometries.');
    const { type, coordinates: c } = geom;
    if (type === 'GeometryCollection') return geom.geometries.forEach((g) => add(g, p, depth + 1));
    if (type?.startsWith('Multi'))
      return c.forEach((coords) => add({ type: type.slice(5), coordinates: coords }, p, depth + 1));
    const paths = type === 'Polygon' ? c : type === 'LineString' ? [c] : type === 'Point' ? [[c]] : null;
    if (!paths?.length) return;
    if (features.length >= 10000) throw Error('Crop this map to 10,000 features or fewer.');
    for (const path of paths) {
      if (path.length < (type === 'Polygon' ? 3 : type === 'Point' ? 1 : 2))
        throw Error('A feature has too few coordinates.');
      for (const [x, y] of path) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e9 || Math.abs(y) > 1e9)
          throw Error('Check your coordinate pairs.');
        if (++total > 300000) throw Error('Simplify the map to fewer than 300,000 points.');
        minX = Math.min(x, minX);
        minY = Math.min(y, minY);
        maxX = Math.max(x, maxX);
        maxY = Math.max(y, maxY);
      }
    }
    const kind = classify(p);
    const name = String(
      p.name || p.formation || p.unit || p.lithology || p.geology || classes[kind][0],
    ).slice(0, 100);
    if (kind === 'geology' && !units.has(name)) units.set(name, palette[units.size % palette.length]);
    const colour = type === 'Polygon' ? p.fill || p.color || p.stroke : p.stroke || p.color || p.fill;
    features.push({
      type,
      paths,
      kind,
      name,
      colour:
        typeof colour === 'string' && /^#[a-f\d]{6}$/i.test(colour)
          ? colour
          : kind === 'geology'
            ? units.get(name)
            : classes[kind][1],
      height: numeric(p.height) ?? numeric(p['building:height']) ?? (numeric(p['building:levels']) || 0) * 3,
      elevation: numeric(p.ele ?? p.elevation ?? p.contour ?? p.z ?? p.ELEV ?? p.Contour),
    });
  }
  if (input.type === 'FeatureCollection') input.features.forEach((f) => add(f.geometry, f.properties || {}));
  else if (input.type === 'Feature') add(input.geometry, input.properties || {});
  else add(input, {});
  if (!total) throw Error('No GeoJSON points, lines or polygons were found.');
  const geographic = minX >= -180 && maxX <= 180 && minY >= -90 && maxY <= 90;
  const kx = geographic ? 111320 * Math.max(0.01, Math.cos(((minY + maxY) * Math.PI) / 360)) : 1,
    ky = geographic ? 110574 : 1;
  const w = (maxX - minX) * kx,
    h = (maxY - minY) * ky;
  const span = Math.max(w, h, 10);
  const width = Math.max(w, span * 0.26) + 0.1 * span,
    height = Math.max(h, span * 0.26) + 0.1 * span;
  const samples = [];
  for (const f of features) {
    f.paths = f.paths.map((path) =>
      path.map(([x, y, z]) => {
        const u = 0.5 + ((x - (maxX + minX) / 2) * kx) / width,
          v = 0.5 - ((y - (maxY + minY) / 2) * ky) / height;
        const level = f.elevation ?? numeric(z);
        if (level !== null) {
          if (Math.abs(level) > 1e6) throw Error('Check your elevation values and NoData flags.');
          samples.push([u, v, level]);
        }
        return [u, v];
      }),
    );
    if (f.kind === 'contour' && f.elevation !== null) {
      for (const path of f.paths)
        for (let i = 1; i < path.length; i++) {
          const [u, v] = path[i - 1],
            [a, b] = path[i];
          const n = Math.ceil(18 * Math.hypot(a - u, b - v));
          if (samples.length + n > 500000) throw Error('Simplify the contour lines before importing.');
          for (let j = 1; j < n; j++)
            samples.push([u + ((a - u) * j) / n, v + ((b - v) * j) / n, f.elevation]);
        }
    }
  }
  return { features, samples: thin(samples), width, height, geographic, aspect: width / height };
}
// Even–odd containment uses the same fill rule as the map and excludes polygon holes.
export function unitAt(features, u, v) {
  for (let i = features.length - 1; i >= 0; i--) {
    const f = features[i];
    if (f.type !== 'Polygon' || f.kind !== 'geology') continue;
    let inside = false;
    for (const ring of f.paths) {
      let [x0, y0] = ring.at(-1);
      for (const [x, y] of ring) {
        if (y > v !== y0 > v && u < ((x0 - x) * (v - y)) / (y0 - y) + x) inside = !inside;
        x0 = x;
        y0 = y;
      }
    }
    if (inside) return f.name;
  }
  return null;
}
export function thin(points, max = 500) {
  return points.length <= max
    ? points
    : Array.from({ length: max }, (_, i) => points[Math.floor((i * points.length) / max)]);
}
export function interpolate(samples, u, v, aspect = 1) {
  let sum = 0,
    weights = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i],
      dx = (p[0] - u) * aspect,
      dy = p[1] - v,
      d = dx * dx + dy * dy;
    if (d < 1e-14) return p[2];
    sum += p[2] / d;
    weights += 1 / d;
  }
  return weights ? sum / weights : 0;
}
export function sample(field, u, v) {
  const { data, w, h } = field;
  const x = Math.max(0, Math.min(w - 1, (w - 1) * u)),
    y = Math.max(0, Math.min(h - 1, (h - 1) * v));
  const i = Math.min(w - 2, Math.floor(x)),
    j = Math.min(h - 2, Math.floor(y)),
    k = i + w * j;
  const a = x - i,
    b = y - j;
  return (data[k] * (1 - a) + data[k + 1] * a) * (1 - b) + (data[k + w] * (1 - a) + data[k + w + 1] * a) * b;
}
export function heightField(model, source, steps = 150) {
  const { aspect } = model;
  const w = Math.max(2, Math.round(steps * Math.min(1, aspect))) + 1,
    h = Math.max(2, Math.round(steps * Math.min(1, 1 / aspect))) + 1;
  const data = new Float32Array(w * h);
  let low = Infinity,
    high = -Infinity;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = i / (w - 1),
        v = j / (h - 1);
      const z =
        source === 'points'
          ? interpolate(model.samples, u, v, aspect)
          : source === 'grey'
            ? sample(model.grey, u, v)
            : source === 'dem'
              ? sample(model.dem, u, v)
              : 0;
      data[j * w + i] = z;
      low = Math.min(low, z);
      high = Math.max(high, z);
    }
  return { data, w, h, low, high };
}

// Example features are invented for a classroom exercise, in a local metric plane.
export function exampleMap() {
  const features = [];
  const add = (type, kind, coordinates, properties = {}) =>
    features.push({ type: 'Feature', properties: { kind, ...properties }, geometry: { type, coordinates } });
  const area = (kind, points, p) => add('Polygon', kind, [[...points, points[0]]], p);
  area(
    'geology',
    [
      [0, 0],
      [690, 0],
      [645, 145],
      [510, 385],
      [410, 540],
      [350, 800],
      [0, 800],
    ],
    { name: 'Sandstone', fill: '#e5bb7d' },
  );
  area(
    'geology',
    [
      [690, 0],
      [645, 145],
      [510, 385],
      [410, 540],
      [350, 800],
      [1050, 800],
      [1050, 0],
    ],
    { name: 'Shale', fill: '#aec5bc' },
  );
  area(
    'forest',
    [
      [42, 270],
      [169, 194],
      [330, 275],
      [400, 360],
      [323, 620],
      [232, 752],
      [88, 696],
    ],
    { name: 'West woodland' },
  );
  area(
    'forest',
    [
      [775, 722],
      [740, 572],
      [963, 480],
      [1013, 748],
    ],
    { name: 'East woodland' },
  );
  for (const [x, y, z] of [
    [185, 444, 213],
    [928, 685, 152],
    [255, 68, 86],
    [905, 110, 103],
  ]) {
    add('Point', 'elevation', [x, y], { ele: z });
    for (let r = 55; r < 255; r += 70) {
      const coords = Array.from({ length: 41 }, (_, i) => [
        x + Math.cos((i * Math.PI) / 20) * r,
        y + Math.sin((i * Math.PI) / 20) * r * 1.1,
      ]).filter(([a, b]) => a >= 0 && a <= 1050 && b >= 0 && b <= 800);
      if (coords.length >= 5 && x === 185 && y === 444 && r < 185)
        add('LineString', 'contour', coords, { ele: z - r * 0.62 });
    }
  }
  const river = Array.from({ length: 70 }, (_, i) => [
    542 + 67 * Math.sin(i * 0.135) + 26 * Math.sin(i * 0.26),
    (800 * i) / 69,
    35 + (22 * i) / 69,
  ]);
  add('LineString', 'water', river, { name: 'River' });
  add(
    'LineString',
    'fault',
    [
      [150, 0],
      [332, 215],
      [430, 369],
      [540, 565],
      [725, 800],
    ],
    { name: 'Fault trace' },
  );
  add('LineString', 'road', [
    [5, 103],
    [235, 134],
    [475, 253],
    [693, 293],
    [841, 343],
    [1049, 366],
  ]);
  add('LineString', 'road', [
    [778, 80],
    [751, 318],
    [714, 625],
  ]);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 5; i++) {
      const x = 651 + i * 64,
        y = 178 + j * 82 + i * 7;
      if (i === 1 || j === 1) continue;
      area(
        'building',
        [
          [x, y],
          [x + 38, y],
          [x + 38, y + 34],
          [x, y + 34],
        ],
        { name: 'Building ' + (i + j * 5 + 1), height: 18 + ((i + j) % 4) * 10 },
      );
    }
  return vectors({ type: 'FeatureCollection', features });
}
