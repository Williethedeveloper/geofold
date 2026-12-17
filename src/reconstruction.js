import { topo } from './land.js';

// Coordinates are east, north, up. One scene unit represents 100 m on all axes.
// The two measured contact points are restored to their pre-fault positions.
export const extent = 10,
  depth = 6,
  base = -4.8;
export const settings = {
  west: ['West distance', 450, 750, 5, 580, ' m'],
  east: ['East distance', 450, 750, 5, 580, ' m'],
  dipA: ['Westward dip', 15, 42, 1, 30, '°'],
  dipB: ['Eastward dip', 15, 42, 1, 36, '°'],
  zA: ['Contact elevation', -130, -40, 5, -85, ' m'],
  zB: ['Contact elevation', -130, -40, 5, -85, ' m'],
  plunge: ['Northward plunge', 0, 10, 1, 5, '°'],
  thickness: ['Sandstone interval', 35, 175, 5, 105, ' m'],
  offset: ['Fault position east', 0, 350, 5, 205, ' m'],
  drop: ['East block downthrow', 0, 180, 5, 105, ' m'],
  erosion: ['Erosion depth', -80, 100, 5, 0, ' m'],
};
export const rocks = [
  ['Limestone', '#bf5570'],
  ['Sandstone', '#edb442'],
  ['Shale', '#3988b5'],
];
export function constrain(key, value) {
  const [, lo, hi, inc, defaultValue] = settings[key];
  return Number.isFinite(value) ? Math.min(hi, Math.max(lo, Math.round(value / inc) * inc)) : defaultValue;
}
export function readModel(params = new URLSearchParams()) {
  const model = { step: Math.min(5, Math.max(1, parseInt(params.get('step'), 10) || 5)) };
  for (const k in settings) model[k] = constrain(k, params.has(k) ? Number(params.get(k)) : NaN);
  return model;
}
const slope = (angle) => Math.tan((angle * Math.PI) / 180);
export function reconstruction(s) {
  const a = -s.west / 100,
    b = s.east / 100,
    span = b - a;
  const m = slope(s.dipA),
    n = -slope(s.dipB),
    plunge = slope(s.plunge);
  const z0 = s.zA / 100,
    z1 = s.zB / 100;
  const gap = s.step >= 3 ? s.thickness / 100 : 0;
  const fault = s.step >= 4 && s.drop > 0;
  const clipped = s.step === 5;
  const right = s.step === 1 ? -2.5 : extent;
  const left = s.step === 1 ? -extent : -extent;
  const faultX = (y) => s.offset / 100 + 0.25 * y;
  const isEast = (x, y) => fault && x >= faultX(y);
  // Cubic Hermite interpolation honours position and apparent dip at both stations.
  // Extrapolate with a taper to avoid excessively deep flanks outside the traverse.
  function profile(x) {
    if (s.step === 1) return z0 + (x - a) * m;
    if (x < a) return z0 + m * 2.4 * Math.tanh((x - a) / 2.4);
    if (x > b) return z1 + n * 2.4 * Math.tanh((x - b) / 2.4);
    const t = (x - a) / span,
      u = 1 - t;
    return z0 * u * u * (1 + 2 * t) + z1 * t * t * (1 + 2 * u) + span * t * u * (m * u - n * t);
  }
  function contact(x, y, east = isEast(x, y)) {
    return profile(x) - plunge * y - (fault && east ? s.drop / 100 : 0);
  }
  const terrain = (x, y) => topo(x, y, 1.2) - s.erosion / 100;
  function roof(x, y, z = contact(x, y)) {
    return clipped ? terrain(x, y) : z + gap + 0.88;
  }
  const bottom = (z) => (clipped ? base : z - 1.45);
  function unit(x, y, z = terrain(x, y)) {
    const d = z - contact(x, y);
    return d < 0 ? 0 : d < gap ? 1 : 2;
  }
  // Never span the fault with an interpolated triangle or section path.
  const pieces = fault ? [false, true] : [false];
  function bounds(y, east) {
    return [east ? faultX(y) : left, fault && !east ? faultX(y) : right];
  }
  return {
    a,
    b,
    profile,
    contact,
    terrain,
    unit,
    roof,
    bottom,
    gap,
    clipped,
    fault,
    faultX,
    pieces,
    bounds,
    left,
    right,
  };
}
