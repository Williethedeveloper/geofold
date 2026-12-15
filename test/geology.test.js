import assert from 'node:assert/strict';
import {
  ground,
  parameters,
  topo,
  foldF,
  bedding,
  unitIndexAt,
  hingeLine,
  sectionLine,
  maxSectionOffset,
  compass,
} from '../src/geology.js';

const rad = (d) => (d * Math.PI) / 180;
const base = { amp: 0, wavelength: 14, axisAz: 0, plunge: 0, tiltDip: 0, tiltAz: 0 };
const near = (a, b, tol = 1e-3, msg = '') =>
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
let n = 0;
const test = (name, fn) => {
  fn();
  n++;
  console.log('ok -', name);
};

test('plane dipping 30° east -> strike 000, dip 30, dip direction 090', () => {
  const b = bedding(1, 2, { ...base, tiltDip: rad(30), tiltAz: rad(90) });
  near(b.dip, 30, 0.01);
  assert.ok(angDiff(b.dipDir, 90) < 0.01);
  assert.ok(angDiff(b.strike, 0) < 0.01);
});

test('plane dipping 45° south -> strike 090 (right-hand rule)', () => {
  const b = bedding(0, 0, { ...base, tiltDip: rad(45), tiltAz: rad(180) });
  near(b.dip, 45, 0.01);
  assert.ok(angDiff(b.strike, 90) < 0.01);
});

test('plunge of 20° toward NE gives a plane dipping 20° toward 045', () => {
  const b = bedding(0, 0, { ...base, plunge: rad(20), axisAz: rad(45) });
  near(b.dip, 20, 0.01);
  assert.ok(angDiff(b.dipDir, 45) < 0.01);
});

test('anticline: limbs dip away from the axis, crest is flat', () => {
  const p = { ...base, amp: 2, axisAz: 0 };
  assert.ok(angDiff(bedding(2, 0, p).dipDir, 90) < 0.01);
  assert.ok(angDiff(bedding(-2, 0, p).dipDir, 270) < 0.01);
  assert.ok(bedding(0, 0, p).dip < 0.01);
});

test('syncline: limbs dip toward the axis', () => {
  const p = { ...base, amp: -2, axisAz: 0 };
  assert.ok(angDiff(bedding(2, 0, p).dipDir, 270) < 0.01);
  assert.ok(angDiff(bedding(-2, 0, p).dipDir, 90) < 0.01);
});

test('flat layers: unit at (0,0,0) is G; anticline core is older than the flank', () => {
  assert.equal(unitIndexAt(0, 0, 0, base), 6);
  const p = { ...base, amp: 2 };
  assert.ok(unitIndexAt(0, 0, 0, p) < unitIndexAt(7, 0, 0, p));
});

test('hingeLine: pure plunge', () => {
  const h = hingeLine({ ...base, plunge: rad(20), axisAz: rad(45) });
  near(h.plunge, 20, 0.01);
  near(h.trend, 45, 0.01);
});

test('hingeLine: tilt along the axis adds to plunge, opposite tilt reverses it', () => {
  const same = hingeLine({ ...base, axisAz: rad(90), tiltDip: rad(10), tiltAz: rad(90) });
  near(same.plunge, 10, 0.01);
  near(same.trend, 90, 0.01);
  const opp = hingeLine({ ...base, axisAz: rad(90), tiltDip: rad(10), tiltAz: rad(270) });
  near(opp.plunge, 10, 0.01);
  near(opp.trend, 270, 0.01);
  const perp = hingeLine({ ...base, axisAz: rad(90), tiltDip: rad(10), tiltAz: rad(0) });
  near(perp.plunge, 0, 0.01);
});

test('hingeLine agrees with foldF along the axis direction', () => {
  const p = {
    amp: 1.3,
    wavelength: 12,
    axisAz: rad(135),
    plunge: rad(10),
    tiltDip: rad(6),
    tiltAz: rad(200),
  };
  const h = hingeLine(p);
  const dx = Math.sin(p.axisAz) * 5,
    dy = Math.cos(p.axisAz) * 5; // same u, different v
  const slope = (foldF(1 + dx, 2 + dy, p) - foldF(1, 2, p)) / 5;
  const along = angDiff(h.trend, 135) < 1 ? -1 : 1; // descending toward the trend
  near(slope, along * Math.tan(rad(h.plunge)), 1e-6);
});

test('sectionLine: E-W through the centre', () => {
  const s = sectionLine(rad(90), 0);
  near(s.ax, -10, 1e-6);
  near(s.bx, 10, 1e-6);
  near(s.ay, 0, 1e-6);
  near(s.len, 20, 1e-6);
});

test('sectionLine: positive offset is to the right of A->B (south when heading east)', () => {
  const s = sectionLine(rad(90), 3);
  near(s.ay, -3, 1e-6);
  near(s.by, -3, 1e-6);
});

test('sectionLine: diagonal through the centre has length 20*sqrt(2)', () => {
  near(sectionLine(rad(45), 0).len, 20 * Math.SQRT2, 1e-6);
});

test('maxSectionOffset keeps the chord inside the block', () => {
  near(maxSectionOffset(0), 9.5, 1e-9);
  assert.ok(sectionLine(rad(30), maxSectionOffset(rad(30))).len > 0.5);
});

test('compass', () => {
  assert.equal(compass(0), 'N');
  assert.equal(compass(350), 'N');
  assert.equal(compass(100), 'E');
  assert.equal(compass(135), 'SE');
});

const model = { amp: 1.8, wavelength: 10, sign: 1, axis: 45, plunge: 0, tiltDip: 0, tiltAz: 135 };
const at = (time) => parameters({ ...model, time });
test('deposition adds beds in order and starts flat', () => {
  const z = (t) => ground(2, 3, 1.7, at(t));
  assert.ok(z(0) < z(0.1) && z(0.1) < z(0.25));
  near(z(0.25), ground(-5, -1, 1.7, at(0.25)));
  near(bedding(3, 4, at(0.25)).dip, 0);
});
test('folding and uplift carry an intact upper bed', () => {
  for (const t of [0.25, 0.4, 0.5, 0.7, 0.75])
    for (const x of [-7, -4, 0, 4, 7]) {
      const p = at(t);
      near(ground(x, 0, 1.7, p) - foldF(x, 0, p), 4);
    }
  near(ground(2, 3, 1.7, at(0.75)) - ground(2, 3, 1.7, at(0.5)), 1.5);
  near(bedding(2, 3, at(0.5)).dip, bedding(2, 3, at(0.75)).dip);
});
test('erosion lowers the surface to the same elevation used by the map', () => {
  for (let x = -10; x <= 10; x++)
    for (let y = -10; y <= 10; y++) {
      const z = (t) => ground(x, y, 1.7, at(t));
      assert.ok(z(0.75) >= z(0.9) && z(0.9) >= z(1));
      near(z(1), topo(x, y, 1.7));
      near(topo(x, y, 0), 0);
      assert.ok(Number.isFinite(z(1)));
    }
});
test('lesson sample sites are on opposite limbs and on the A–B section', () => {
  const p = at(1);
  const a = bedding(-1.77, 1.77, p),
    b = bedding(1.77, -1.77, p);
  near(a.dip, b.dip);
  assert.equal(compass(a.dipDir), 'NW');
  assert.equal(compass(b.dipDir), 'SE');
  const sl = sectionLine(rad(135), 0);
  near(sl.nx * -1.77 + sl.ny * 1.77, 0);
});
test('changing fold type reverses the relative ages in the core', () => {
  for (const sign of [1, -1]) {
    const p = parameters({ ...model, sign });
    const unit = (x, y) => unitIndexAt(x, y, ground(x, y, 1.7, p), p);
    for (const d of [3.54, -3.54]) assert.ok(sign * (unit(d, -d) - unit(0, 0)) > 0);
  }
});
console.log(`\n${n} tests passed`);
