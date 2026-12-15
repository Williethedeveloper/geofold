// Synthetic relief on a regular grid. The same heights drive the block, sections and probes.
const N = 768,
  stride = N + 1;
let seed = 1287;
const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
const values = Float32Array.from({ length: 256 * 256 }, () => random() - 0.5);
const smooth = (t) => t * t * (3 - 2 * t);
const clip = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, f) => a + (b - a) * f;
const mix = (a, b, f) => a.map((v, i) => lerp(v, b[i], clip(f)));
function noise(x, y) {
  const a = Math.floor(x),
    b = Math.floor(y),
    dx = smooth(x - a),
    dy = smooth(y - b);
  const i = a & 255,
    j = (a + 1) & 255,
    k = (b & 255) << 8,
    l = ((b + 1) & 255) << 8;
  return lerp(lerp(values[k + i], values[k + j], dx), lerp(values[l + i], values[l + j], dx), dy);
}

const height = new Float32Array(stride * stride);
const stream = new Float32Array(stride * stride);
let ready = false;
function generate() {
  for (let j = 0; j <= N; j++) {
    const y = (20 * j) / N - 10;
    const bend =
      -0.9 +
      0.27 * y +
      1.4 * Math.sin(y * 0.67 + 1) +
      0.39 * Math.sin(y * 1.34 - 1) +
      0.12 * Math.sin(y * 2.3);
    for (let i = 0; i <= N; i++) {
      const x = (20 * i) / N - 10,
        k = j * stride + i;
      const d = Math.abs(x - bend + 0.13 * noise(0.9 * x, 0.9 * y) + 0.05 * noise(3 * x, 3 * y));
      stream[k] =
        d / (0.138 + 0.037 * Math.sin(0.97 * y) + 0.028 * Math.cos(y * 0.34) + 0.038 * noise(x * 2, y * 2));
      const warp = noise(0.39 * x, 0.37 * y);
      let a = x * 0.42 - y * 0.22 + warp * 0.83,
        b = x * 0.14 + y * 0.32,
        r = 0;
      for (let s = 1; s > 0.004; s *= 0.49) {
        r += s * (0.34 - Math.abs(noise(a, b)));
        const t = a;
        a = 1.74 * a + 1.21 * b + 151.3;
        b = 1.74 * b - 1.21 * t + 83.5;
      }
      const ridge = 0.5 + 0.5 * Math.sin(0.98 * x - 0.46 * y + 1.3 + 1.95 * warp);
      const rise = 0.72 + 0.26 * Math.tanh(y * 0.23) + 0.14 * Math.sin(y * 0.72 + x * 0.22);
      const h = (0.21 + 0.92 * r + ridge ** 1.55 * (0.52 + 0.62 * r)) * rise;
      const valley = smooth(clip((d - 0.14) / 4.5)) ** 0.55;
      height[k] = -0.41 + Math.max(0.03, h) * valley + 0.04 * (1 + warp) * smooth(clip((d - 0.14) / 0.6));
    }
  }
  ready = true;
}

export function topo(x, y, relief) {
  if (!relief) return 0;
  if (!ready) generate();
  const u = clip(x / 20 + 0.5) * N,
    v = clip(y / 20 + 0.5) * N;
  const i = Math.min(N - 1, Math.floor(u)),
    j = Math.min(N - 1, Math.floor(v)),
    k = j * stride + i;
  return (
    relief *
    lerp(
      lerp(height[k], height[k + 1], u - i),
      lerp(height[k + stride], height[k + stride + 1], u - i),
      v - j,
    )
  );
}

// Hillshade, exposed rock, riparian vegetation and a meandering drainage channel.
export function landTexture() {
  if (!ready) generate();
  const data = new Uint8Array(N * N * 4);
  const sample = (i, j) => height[Math.max(0, Math.min(N, i)) + stride * Math.max(0, Math.min(N, j))];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * stride + i,
        out = (j * N + i) * 4,
        h = height[k],
        d = stream[k];
      const gradient = (x, y) =>
        (sample(i + x, j + y) - sample(i - x, j - y)) * 13 +
        (sample(i + 4 * x, j + 4 * y) - sample(i - 4 * x, j - 4 * y)) * 3;
      const dx = gradient(1, 0),
        dy = gradient(0, 1),
        slope = Math.hypot(dx, dy);
      const sun = (dx * 0.67 + dy * 0.38 + 0.65) / Math.hypot(slope, 1);
      let shade = 0.7 + 0.54 * Math.max(-0.5, sun);
      for (let t = 5; t < 100; t += 8) {
        if (sample(i - t, j - Math.round(t * 0.55)) > h + 0.014 * t) {
          shade *= 0.74;
          break;
        }
      }
      const grain = random() - 0.5,
        brush = noise(i * 0.18, j * 0.18),
        tuft = noise(0.052 * i, 0.052 * j);
      const patch = grain * 0.29 + brush * 0.34 + tuft * 0.33 + noise(0.015 * i, 0.015 * j) * 0.72;
      let c = mix([48, 88, 53], [171, 182, 91], 0.38 + patch + h * 0.33);
      c = mix(c, [193, 177, 126], (h - 0.55) * 0.95 + patch * 0.57);
      c = mix(c, [169, 157, 133], (slope - 1.04) * 0.75 + patch * 0.42);
      c = mix(c, [48, 99, 65], (1 - d / 7) * 0.8 + brush * 0.4);
      c = mix(c, [215, 200, 147], (1.6 - d) * 2.1);
      if (d < 1) {
        c = mix([34, 131, 159], [111, 203, 205], 0.17 + 0.51 * d + tuft * 0.33);
        shade = 1.13;
      }
      const f = shade * (1 + grain * 0.2 + brush * 0.16);
      for (let t = 0; t < 3; t++)
        data[out + t] = Math.max(0, Math.min(255, c[t] * f + (1 - shade) * [4, 12, 25][t]));
      data[out + 3] = 255;
    }
  return { data, size: N };
}

export function stoneTexture() {
  const size = 512,
    data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const o = (j * size + i) * 4;
      data[o] =
        127 + noise(i * 0.04, j * 0.16) * 95 + noise(i * 0.125, j * 0.5) * 70 + (random() - 0.5) * 100;
      data[o + 1] =
        127 + noise(i * 0.048, j * 0.048) * 105 + noise(i * 0.29, j * 0.25) * 60 + (random() - 0.5) * 77;
      data[o + 2] = random() * 255;
      data[o + 3] = 255;
    }
  return { data, size };
}
