import {
  UNITS,
  BLOCK_HALF as H,
  BLOCK_DEPTH as DEPTH,
  S0,
  foldF,
  ground,
  unitFromS,
  unitIndexAt,
  bedding,
  sectionLine,
  compass,
} from './geology.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const RGB = UNITS.map((u) => hex(u.color));
const HIDDEN = [222, 226, 231];
const LIGHT = (() => {
  const v = [-0.4, -0.6, 0.7];
  const l = Math.hypot(...v);
  return v.map((a) => a / l);
})();
const MAP_N = 560;
const GRID = [-8, -4, 0, 4, 8];
const RED = '#ae3423';
const pad3 = (v) => String(Math.round(v) % 360).padStart(3, '0');

/**
 * 2D geological map + cross-section panels.
 * get()        -> { p, relief, vis[], sec:{az,off}, probe, symbols, mode }
 * onProbe(x,y) -> user clicked/dragged on the map in Probe mode
 * onSection(ax,ay,bx,by) -> user dragged a section line on the map
 * onHover({x,y,z}|null)  -> user hovers on the section (to show a marker in 3D)
 */
export function createViews2D({ mapCanvas, secCanvas, mapInfo, secInfo, get, onProbe, onSection, onHover }) {
  const mapBase = document.createElement('canvas');
  mapBase.width = mapBase.height = MAP_N;
  const mapImg = mapBase.getContext('2d').createImageData(MAP_N, MAP_N);
  const mapIdx = new Uint8Array(MAP_N * MAP_N);
  const mapShade = new Float32Array(MAP_N * MAP_N);
  const secBase = document.createElement('canvas');

  let secGeom = null; // { sl, zTop, span }
  let secLayout = null; // pixel layout of the last section draw
  let secStatic = '';
  let hover = null; // { x, y, z, f }
  let dirtyMap = true,
    dirtySec = true,
    raf = 0;
  const MAP_HELP = 'Select an outcrop to measure strike and dip.';
  mapInfo.textContent = MAP_HELP;

  /* ------------------------------ base renders ------------------------------ */
  function renderMapBase(S) {
    const { p, relief, vis } = S,
      N = MAP_N,
      e = 0.05;
    for (let j = 0; j < N; j++) {
      const y = H - (2 * H * (j + 0.5)) / N;
      for (let i = 0; i < N; i++) {
        const x = -H + (2 * H * (i + 0.5)) / N;
        const k = j * N + i;
        mapIdx[k] = unitIndexAt(x, y, ground(x, y, relief, p), p);
        let sh = 1;
        if (relief > 0 && p.time >= 1) {
          const tx = (ground(x + e, y, relief, p) - ground(x - e, y, relief, p)) / (2 * e);
          const ty = (ground(x, y + e, relief, p) - ground(x, y - e, relief, p)) / (2 * e);
          const nl = (-tx * LIGHT[0] - ty * LIGHT[1] + LIGHT[2]) / Math.hypot(tx, ty, 1);
          sh = 0.65 + (0.35 * Math.max(nl, 0)) / LIGHT[2];
        }
        mapShade[k] = sh;
      }
    }
    const d = mapImg.data;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          u = mapIdx[k];
        const c = vis[u] ? RGB[u] : HIDDEN;
        let f = mapShade[k];
        if ((i < N - 1 && mapIdx[k + 1] !== u) || (j < N - 1 && mapIdx[k + N] !== u)) f *= 0.4;
        const o = k * 4;
        d[o] = c[0] * f;
        d[o + 1] = c[1] * f;
        d[o + 2] = c[2] * f;
        d[o + 3] = 255;
      }
    }
    mapBase.getContext('2d').putImageData(mapImg, 0, 0);
  }

  function renderSecBase(S) {
    const { p, relief, vis } = S;
    const sl = sectionLine(S.sec.az, S.sec.off);
    let zTop = -DEPTH;
    for (let i = 0; i <= 300; i++) {
      const t = sl.tmin + (sl.len * i) / 300;
      zTop = Math.max(zTop, ground(sl.px + t * sl.dx, sl.py + t * sl.dy, relief, p) + 0.25);
    }
    const span = zTop + DEPTH;
    const PW = 860,
      PH = Math.max(40, Math.min(500, Math.round((PW * span) / sl.len)));
    secBase.width = PW;
    secBase.height = PH;
    const g = secBase.getContext('2d');
    const img = g.createImageData(PW, PH);
    const idx = new Uint8Array(PW * PH).fill(255); // 255 = air
    for (let i = 0; i < PW; i++) {
      const t = sl.tmin + ((i + 0.5) / PW) * sl.len;
      const x = sl.px + t * sl.dx,
        y = sl.py + t * sl.dy;
      const zt = ground(x, y, relief, p),
        F = foldF(x, y, p);
      for (let j = 0; j < PH; j++) {
        const z = zTop - ((j + 0.5) / PH) * span;
        if (z > zt) continue; // still in the air
        idx[j * PW + i] = unitFromS(z - F + S0);
      }
    }
    const d = img.data;
    for (let j = 0; j < PH; j++) {
      for (let i = 0; i < PW; i++) {
        const k = j * PW + i,
          u = idx[k],
          o = k * 4;
        if (u === 255) {
          d[o + 3] = 0;
          continue;
        }
        const c = vis[u] ? RGB[u] : HIDDEN;
        let f = 1;
        const r = i < PW - 1 ? idx[k + 1] : u,
          b = j < PH - 1 ? idx[k + PW] : u;
        if ((r !== u && r !== 255) || (b !== u && b !== 255)) f = 0.4;
        d[o] = c[0] * f;
        d[o + 1] = c[1] * f;
        d[o + 2] = c[2] * f;
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    secGeom = { sl, zTop, span };
    const deg = (S.sec.az * 180) / Math.PI;
    secStatic = `A → B azimuth ${pad3(deg)}° (${compass(deg)}), length ${sl.len.toFixed(1)} units, vertical exaggeration 1×`;
    if (!hover) secInfo.textContent = secStatic;
  }

  /* ------------------------------ drawing helpers ------------------------------ */
  function haloText(g, text, x, y, fill, u) {
    g.lineWidth = 3 * u;
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.strokeText(text, x, y);
    g.fillStyle = fill;
    g.fillText(text, x, y);
  }
  function strokeBoth(g, color, w, u) {
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = (w + 2.5) * u;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = w * u;
    g.stroke();
  }
  // Standard geological symbol: long line = strike, short tick = dip direction, number = dip.
  function drawSymbol(g, X, Y, b, len, color, u) {
    g.save();
    g.lineCap = 'round';
    g.beginPath();
    if (b.dip < 1.5) {
      const r = len * 0.28;
      g.arc(X, Y, r, 0, 2 * Math.PI);
      g.moveTo(X - r, Y);
      g.lineTo(X + r, Y);
      g.moveTo(X, Y - r);
      g.lineTo(X, Y + r);
      strokeBoth(g, color, 1.5, u);
    } else {
      const sk = (b.strike * Math.PI) / 180,
        dd = (b.dipDir * Math.PI) / 180;
      const sx = (Math.sin(sk) * len) / 2,
        sy = (-Math.cos(sk) * len) / 2;
      const tx = Math.sin(dd) * len * 0.35,
        ty = -Math.cos(dd) * len * 0.35;
      g.moveTo(X - sx, Y - sy);
      g.lineTo(X + sx, Y + sy);
      g.moveTo(X, Y);
      g.lineTo(X + tx, Y + ty);
      strokeBoth(g, color, 1.5, u);
      g.font = `${Math.round(10 * u)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      haloText(
        g,
        String(Math.round(b.dip)),
        X + Math.sin(dd) * len * 0.75,
        Y - Math.cos(dd) * len * 0.75,
        color,
        u,
      );
    }
    g.restore();
  }

  /* ------------------------------ map ------------------------------ */
  function drawMap(S) {
    const c = mapCanvas;
    if (!c.clientWidth) return;
    const g = c.getContext('2d');
    const W = c.width,
      Hh = c.height,
      u = W / c.clientWidth;
    const px = (x, y) => [((x + H) / (2 * H)) * W, ((H - y) / (2 * H)) * Hh];
    g.clearRect(0, 0, W, Hh);
    g.imageSmoothingEnabled = true;
    g.drawImage(mapBase, 0, 0, W, Hh);

    if (S.symbols && c.clientWidth >= 260) {
      for (const gy of GRID)
        for (const gx of GRID) {
          const [X, Y] = px(gx, gy);
          drawSymbol(g, X, Y, bedding(gx, gy, S.p), 22 * u, '#111', u);
        }
    }

    // section line + labels
    const sl = sectionLine(S.sec.az, S.sec.off);
    const [ax, ay] = px(sl.ax, sl.ay),
      [bx, by] = px(sl.bx, sl.by);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    strokeBoth(g, RED, 2, u);
    g.font = `bold ${Math.round(15 * u)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    haloText(g, 'A', ax + sl.dx * 12 * u, ay - sl.dy * 12 * u, RED, u);
    haloText(g, 'B', bx - sl.dx * 12 * u, by + sl.dy * 12 * u, RED, u);

    // probe
    if (S.probe) {
      const [X, Y] = px(S.probe.x, S.probe.y);
      drawSymbol(g, X, Y, bedding(S.probe.x, S.probe.y, S.p), 30 * u, RED, u);
      g.beginPath();
      g.arc(X, Y, 3.5 * u, 0, 2 * Math.PI);
      g.fillStyle = RED;
      g.fill();
    }

    // hover (from the section panel)
    if (hover) {
      const [X, Y] = px(hover.x, hover.y);
      g.beginPath();
      g.arc(X, Y, 6 * u, 0, 2 * Math.PI);
      g.lineWidth = 2.5 * u;
      g.strokeStyle = '#000';
      g.stroke();
      g.lineWidth = 1.2 * u;
      g.strokeStyle = '#ffd400';
      g.stroke();
    }

    // Avoid overlapping A or B on a corner-to-corner section.
    g.save();
    if ((ax < 50 * u && ay < 55 * u) || (bx < 50 * u && by < 55 * u)) g.translate(W - 40 * u, 0);
    // north arrow and frame
    g.beginPath();
    g.moveTo(20 * u, 44 * u);
    g.lineTo(20 * u, 18 * u);
    g.moveTo(20 * u, 18 * u);
    g.lineTo(15 * u, 26 * u);
    g.moveTo(20 * u, 18 * u);
    g.lineTo(25 * u, 26 * u);
    strokeBoth(g, '#1b2a3a', 2, u);
    g.font = `bold ${Math.round(14 * u)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    haloText(g, 'N', 20 * u, 10 * u, '#1b2a3a', u);
    g.restore();
    g.lineWidth = 1 * u;
    g.strokeStyle = '#1b2a3a';
    g.strokeRect(0.5, 0.5, W - 1, Hh - 1);
  }

  /* ------------------------------ section ------------------------------ */
  function drawSec(S) {
    const c = secCanvas;
    if (!c.clientWidth || !secGeom) return;
    const g = c.getContext('2d');
    const W = c.width,
      Hh = c.height,
      u = W / c.clientWidth;
    const { sl, zTop, span } = secGeom;
    g.clearRect(0, 0, W, Hh);

    const m = (c.clientWidth < 260 ? 16 : c.clientWidth < 450 ? 25 : 48) * u,
      aw = W - 2 * m,
      ah = Hh - 2 * m;
    const scale = Math.min(aw / sl.len, ah / span);
    const sw = sl.len * scale,
      sh = span * scale;
    const x0 = m + (aw - sw) / 2,
      y0 = m + (ah - sh) / 2;
    secLayout = { x0, y0, sw, sh, scale, zTop, sl };

    g.imageSmoothingEnabled = true;
    g.drawImage(secBase, x0, y0, sw, sh);

    // outline: ground surface + block sides + base
    const ztAt = (f) => {
      const t = sl.tmin + f * sl.len;
      return ground(sl.px + t * sl.dx, sl.py + t * sl.dy, S.relief, S.p);
    };
    const Yof = (z) => y0 + (zTop - z) * scale;
    g.beginPath();
    for (let k = 0; k <= 200; k++) {
      const f = k / 200,
        X = x0 + f * sw,
        Y = Yof(ztAt(f));
      if (k === 0) g.moveTo(X, Y);
      else g.lineTo(X, Y);
    }
    g.lineWidth = 1.8 * u;
    g.strokeStyle = '#1b2a3a';
    g.stroke();
    g.beginPath();
    g.moveTo(x0, Yof(ztAt(0)));
    g.lineTo(x0, y0 + sh);
    g.lineTo(x0 + sw, y0 + sh);
    g.lineTo(x0 + sw, Yof(ztAt(1)));
    g.lineWidth = 1.2 * u;
    g.strokeStyle = '#1b2a3a';
    g.stroke();

    g.font = `bold ${Math.round(15 * u)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = RED;
    g.fillText('A', x0 - 9 * u, y0 + 10 * u);
    g.fillText('B', x0 + sw + 9 * u, y0 + 10 * u);

    if (c.clientWidth > 260 && sh > 50 * u) {
      g.save();
      g.fillStyle = '#506b7d';
      g.strokeStyle = '#79909d';
      g.lineWidth = u;
      g.font = Math.round(11 * u) + 'px Inter, sans-serif';
      const divisions = c.clientWidth < 480 ? 4 : 8;
      for (let i = 0; i <= divisions; i++) {
        const x = x0 + (i * sw) / divisions;
        g.beginPath();
        g.moveTo(x, y0 + sh);
        g.lineTo(x, y0 + sh + 5 * u);
        g.stroke();
        g.fillText(((sl.len * i) / divisions).toFixed(1), x, y0 + sh + 16 * u);
      }
      g.textAlign = 'right';
      for (let z = -DEPTH; z < zTop - 0.8; z += Math.max(2, Math.ceil((25 * u) / scale))) {
        const y = Yof(z);
        g.beginPath();
        g.moveTo(x0, y);
        g.lineTo(x0 - 5 * u, y);
        g.stroke();
        g.fillText(String(z), x0 - 8 * u, y);
      }
      if (c.clientWidth >= 450) {
        g.textAlign = 'center';
        g.fillText('Distance from A (model units)', x0 + sw / 2, y0 + sh + 36 * u);
        g.translate(x0 - 39 * u, y0 + sh / 2);
        g.rotate(-Math.PI / 2);
        g.fillText('Elevation', 0, 0);
      }
      g.restore();
    }

    // probe, if it lies close to the section line
    if (S.probe) {
      const q = S.probe;
      const dist = q.x * sl.nx + q.y * sl.ny - S.sec.off;
      if (Math.abs(dist) < 0.75) {
        const f = (q.x * sl.dx + q.y * sl.dy - sl.tmin) / sl.len;
        g.beginPath();
        g.arc(x0 + f * sw, Yof(ground(q.x, q.y, S.relief, S.p)), 4.5 * u, 0, 2 * Math.PI);
        g.fillStyle = RED;
        g.fill();
        g.lineWidth = 1.5 * u;
        g.strokeStyle = '#fff';
        g.stroke();
      }
    }

    // hover cursor
    if (hover) {
      const X = x0 + hover.f * sw,
        Y = Yof(hover.z);
      g.beginPath();
      g.moveTo(X, y0);
      g.lineTo(X, y0 + sh);
      g.setLineDash([4 * u, 3 * u]);
      g.lineWidth = 1 * u;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(X, Y, 5 * u, 0, 2 * Math.PI);
      g.lineWidth = 2.5 * u;
      g.strokeStyle = '#000';
      g.stroke();
      g.lineWidth = 1.2 * u;
      g.strokeStyle = '#ffd400';
      g.stroke();
    }
  }

  /* ------------------------------ scheduling ------------------------------ */
  function flush() {
    const S = get();
    if (!mapCanvas.clientWidth && !secCanvas.clientWidth) return;
    if (dirtyMap && mapCanvas.clientWidth) {
      renderMapBase(S);
      dirtyMap = false;
    }
    if (dirtySec && secCanvas.clientWidth) {
      renderSecBase(S);
      dirtySec = false;
    }
    drawMap(S);
    drawSec(S);
  }
  function schedule() {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        flush();
      });
  }
  function fit(c) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(c.clientWidth * dpr),
      h = Math.round(c.clientHeight * dpr);
    if (w && h && (c.width !== w || c.height !== h)) {
      c.width = w;
      c.height = h;
    }
  }
  const ro = new ResizeObserver(() => {
    fit(mapCanvas);
    fit(secCanvas);
    schedule();
  });
  ro.observe(mapCanvas);
  ro.observe(secCanvas);

  /* ------------------------------ map interaction ------------------------------ */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function mapXY(e) {
    const r = mapCanvas.getBoundingClientRect();
    return {
      x: clamp(-H + ((e.clientX - r.left) / r.width) * 2 * H, -H, H),
      y: clamp(H - ((e.clientY - r.top) / r.height) * 2 * H, -H, H),
    };
  }
  function showMapInfo(pt) {
    const S = get();
    const z = ground(pt.x, pt.y, S.relief, S.p);
    const un = UNITS[unitIndexAt(pt.x, pt.y, z, S.p)];
    mapInfo.textContent = `E ${pt.x.toFixed(1)}, N ${pt.y.toFixed(1)} · Unit ${un.id} (${un.lith}) · elevation ${z.toFixed(1)}`;
  }
  let drag = null;
  mapCanvas.addEventListener('pointerdown', (e) => {
    const pt = mapXY(e),
      S = get();
    mapCanvas.setPointerCapture(e.pointerId);
    if (S.mode !== 'section') {
      drag = S.mode === 'pin' ? null : { kind: 'probe' };
      onProbe(pt.x, pt.y);
    } else drag = { kind: 'sec', x: pt.x, y: pt.y };
  });
  mapCanvas.addEventListener('pointermove', (e) => {
    const pt = mapXY(e);
    showMapInfo(pt);
    if (!drag) return;
    if (drag.kind === 'probe') onProbe(pt.x, pt.y);
    else onSection(drag.x, drag.y, pt.x, pt.y);
  });
  const endDrag = () => {
    drag = null;
  };
  mapCanvas.addEventListener('pointerup', endDrag);
  mapCanvas.addEventListener('pointercancel', endDrag);
  mapCanvas.addEventListener('pointerleave', () => {
    if (!drag) mapInfo.textContent = MAP_HELP;
  });

  /* ------------------------------ section interaction ------------------------------ */
  function clearHover() {
    if (!hover) return;
    hover = null;
    secInfo.textContent = secStatic;
    onHover(null);
    schedule();
  }
  secCanvas.addEventListener('pointermove', (e) => {
    if (!secLayout) return;
    const r = secCanvas.getBoundingClientRect();
    const cx = ((e.clientX - r.left) / r.width) * secCanvas.width;
    const cy = ((e.clientY - r.top) / r.height) * secCanvas.height;
    const { x0, y0, sw, scale, zTop, sl } = secLayout;
    const f = (cx - x0) / sw;
    if (f < 0 || f > 1) {
      clearHover();
      return;
    }
    const t = sl.tmin + f * sl.len;
    const x = sl.px + t * sl.dx,
      y = sl.py + t * sl.dy;
    const z = zTop - (cy - y0) / scale;
    const S = get();
    if (z > ground(x, y, S.relief, S.p) || z < -DEPTH) {
      clearHover();
      return;
    }
    hover = { x, y, z, f };
    const un = UNITS[unitIndexAt(x, y, z, S.p)];
    secInfo.textContent = `Unit ${un.id} (${un.lith}) · ${t - sl.tmin > 0 ? (t - sl.tmin).toFixed(1) : '0.0'} units from A · depth ${(ground(x, y, S.relief, S.p) - z).toFixed(1)} below ground`;
    onHover({ x, y, z });
    schedule();
  });
  secCanvas.addEventListener('pointerleave', clearHover);

  return {
    invalidate({ map = false, sec = false } = {}) {
      if (map) dirtyMap = true;
      if (sec) dirtySec = true;
      schedule();
    },
  };
}
