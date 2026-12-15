import { topo } from './land.js';
export { topo };
// Scene units are arbitrary. x = east, y = north, z = up.
export const BLOCK_HALF = 10; // block spans -10..10 in x and y
export const BLOCK_DEPTH = 7; // block extends from topography down to z = -7
export const S0 = 8.5; // stratigraphic height at (0,0,0) when F = 0

// Generic, illustrative units, oldest first. Replace later with real formations.
export const UNITS = [
  { id: 'A', lith: 'Shale', t: 1.2, color: '#344d60' },
  { id: 'B', lith: 'Siltstone', t: 1.0, color: '#74959b' },
  { id: 'C', lith: 'Limestone', t: 1.6, color: '#e6c598' },
  { id: 'D', lith: 'Sandstone', t: 0.8, color: '#c36a41' },
  { id: 'E', lith: 'Shale', t: 1.4, color: '#577685' },
  { id: 'F', lith: 'Sandstone', t: 1.0, color: '#e9af61' },
  { id: 'G', lith: 'Mudstone', t: 1.8, color: '#a75238' },
  { id: 'H', lith: 'Limestone', t: 1.0, color: '#f0d6a7' },
  { id: 'I', lith: 'Shale', t: 1.2, color: '#779da0' },
  { id: 'J', lith: 'Sandstone', t: 1.4, color: '#d5874b' },
  { id: 'K', lith: 'Siltstone', t: 0.9, color: '#965b47' },
  { id: 'L', lith: 'Sandstone', t: 1.3, color: '#e3bd85' },
];

export const LOWER_BOUNDS = (() => {
  let s = 0;
  return UNITS.map((u) => {
    const b = s;
    s += u.t;
    return b;
  });
})();

/**
 * Fold function F(x,y): elevation offset of any bedding surface.
 * p = { amp, wavelength, axisAz, plunge, tiltDip, tiltAz }  (angles in radians)
 * axisAz = plunge direction of the fold axis (clockwise from north).
 * amp > 0 -> anticline at the map centre, amp < 0 -> syncline.
 */
export function foldF(x, y, p) {
  const ca = Math.cos(p.axisAz),
    sa = Math.sin(p.axisAz);
  const u = x * ca - y * sa; // horizontal, perpendicular to axis
  const v = x * sa + y * ca; // horizontal, along axis (toward plunge)
  let f = p.amp * Math.cos((2 * Math.PI * u) / p.wavelength) - v * Math.tan(p.plunge);
  f -= Math.tan(p.tiltDip) * (x * Math.sin(p.tiltAz) + y * Math.cos(p.tiltAz));
  return f + (p.lift ?? 0);
}

// A conceptual sequence in arbitrary model units. Time is normalised, not dated.
export function parameters(s) {
  const rad = Math.PI / 180;
  const time = s.time ?? 1;
  const deformation = Math.max(0, Math.min(1, 4 * time - 1));
  const lift = 1.5 * (Math.max(0, Math.min(1, 4 * time - 2)) - 1);
  return {
    amp: s.sign * s.amp * deformation,
    wavelength: s.wavelength,
    axisAz: s.axis * rad,
    plunge: s.plunge * rad * deformation,
    tiltDip: s.tiltDip * rad * deformation,
    tiltAz: s.tiltAz * rad,
    time,
    lift,
  };
}

export function ground(x, y, relief, p) {
  const t = p.time ?? 1;
  if (t >= 1) return topo(x, y, relief);
  if (t < 0.25) return -BLOCK_DEPTH + 1 + t * 4 * (BLOCK_DEPTH + 1.5);
  const folded = 4 + foldF(x, y, p);
  // Deep troughs can extend below the final erosion surface at large angles.
  // Extend the upper unit there so erosion always removes material.
  const target = topo(x, y, relief);
  const high = Math.max(folded, target + p.lift + 0.02);
  return high - Math.max(0, 4 * t - 3) * (high - target);
}

// Unit index from stratigraphic height s (youngest unit wins at its lower bound).
export function unitFromS(s) {
  for (let i = UNITS.length - 1; i > 0; i--) if (s >= LOWER_BOUNDS[i]) return i;
  return 0;
}

export function unitIndexAt(x, y, z, p) {
  return unitFromS(z - foldF(x, y, p) + S0);
}

// Bedding orientation from the gradient of F.
export function bedding(x, y, p) {
  const e = 0.01;
  const fx = (foldF(x + e, y, p) - foldF(x - e, y, p)) / (2 * e);
  const fy = (foldF(x, y + e, p) - foldF(x, y - e, p)) / (2 * e);
  const dip = (Math.atan(Math.hypot(fx, fy)) * 180) / Math.PI;
  const dipDir = ((Math.atan2(-fx, -fy) * 180) / Math.PI + 360) % 360; // direction beds descend
  const strike = (dipDir + 270) % 360; // right-hand rule
  const len = Math.hypot(fx, fy, 1);
  return { dip, dipDir, strike, normal: [-fx / len, -fy / len, 1 / len] };
}

export const compass = (az) =>
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((az % 360) + 360) % 360) / 45) % 8];

/**
 * Plunge of the fold hinge line, including the effect of regional tilt.
 * Along the axis direction, F changes with slope -(tan(plunge) + tan(tilt)*cos(tiltAz - axisAz)).
 * Returns plunge in degrees (>= 0) and the trend it plunges toward (degrees).
 */
export function hingeLine(p) {
  const k = Math.tan(p.plunge) + Math.tan(p.tiltDip) * Math.cos(p.tiltAz - p.axisAz);
  const plunge = (Math.atan(Math.abs(k)) * 180) / Math.PI;
  const trendRad = k >= 0 ? p.axisAz : p.axisAz + Math.PI;
  const trend = ((((trendRad * 180) / Math.PI) % 360) + 360) % 360;
  return { plunge, trend };
}

/**
 * A vertical section line across the block.
 * az  = azimuth (radians, clockwise from north) of the direction A -> B
 * off = signed distance of the line from the block centre, positive to the RIGHT of A -> B
 * The line is extended to the block edges. Points: P(t) = (px,py) + t*(dx,dy), t in [tmin,tmax].
 */
export function sectionLine(az, off, half = BLOCK_HALF) {
  const dx = Math.sin(az),
    dy = Math.cos(az);
  const nx = Math.cos(az),
    ny = -Math.sin(az); // right-hand normal
  const px = off * nx,
    py = off * ny;
  let tmin = -Infinity,
    tmax = Infinity;
  for (const [p0, d] of [
    [px, dx],
    [py, dy],
  ]) {
    if (Math.abs(d) < 1e-9) continue;
    const t1 = (-half - p0) / d,
      t2 = (half - p0) / d;
    tmin = Math.max(tmin, Math.min(t1, t2));
    tmax = Math.min(tmax, Math.max(t1, t2));
  }
  return {
    dx,
    dy,
    nx,
    ny,
    px,
    py,
    tmin,
    tmax,
    len: tmax - tmin,
    ax: px + tmin * dx,
    ay: py + tmin * dy,
    bx: px + tmax * dx,
    by: py + tmax * dy,
  };
}

// Largest |off| that still leaves a usable chord through the block.
export function maxSectionOffset(az, half = BLOCK_HALF) {
  return half * (Math.abs(Math.cos(az)) + Math.abs(Math.sin(az))) - 0.5;
}
