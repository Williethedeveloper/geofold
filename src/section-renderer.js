import { Matrix4, Vector3 } from 'three';
import { rocks } from './reconstruction.js';

const palette = rocks.map(([, hex]) =>
  hex
    .slice(1)
    .match(/../g)
    .map((k) => parseInt(k, 16)),
);

// Software rendering for the reconstruction lab on WebGL-disabled classroom devices.
// Reuse the actual scene, orthographic camera and orbit controller. Interpolating
// signed height at each pixel gives sharp contacts even on long section triangles.
export function sectionRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = new Matrix4(),
    local = new Matrix4(),
    point = new Vector3();
  let w, h, image, depth;
  function setSize(width, height) {
    const ratio = Math.min(1.5, Math.sqrt(640000 / (width * height)));
    w = canvas.width = Math.round(width * ratio);
    h = canvas.height = Math.round(height * ratio);
    image = ctx.createImageData(w, h);
    depth = new Float32Array(w * h);
  }
  function project(mesh) {
    const pos = mesh.geometry.attributes.position;
    local.multiplyMatrices(view, mesh.matrixWorld);
    const xyz = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(local);
      xyz[3 * i] = ((point.x + 1) * w) / 2;
      xyz[3 * i + 1] = ((1 - point.y) * h) / 2;
      xyz[3 * i + 2] = point.z;
    }
    return xyz;
  }
  function drawPanel(mesh) {
    const xyz = project(mesh);
    const { position, normal, distanceAbove } = mesh.geometry.attributes;
    const indices = mesh.geometry.index.array;
    const p = position.array,
      n = normal.array,
      t = distanceAbove.array;
    const uniforms = mesh.material.uniforms;
    const fault = uniforms.fault.value,
      gap = uniforms.gap.value;
    const rgba = image.data;
    for (let tri = 0; tri < indices.length; tri += 3) {
      const i = indices[tri],
        j = indices[tri + 1],
        k = indices[tri + 2];
      const a = 3 * i,
        b = 3 * j,
        c = 3 * k;
      const ax = xyz[a],
        ay = xyz[a + 1],
        bx = xyz[b],
        by = xyz[b + 1],
        cx = xyz[c],
        cy = xyz[c + 1];
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      // Panels have outward winding. Canvas Y increases downwards.
      if (det >= -1e-7) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
      const da = (by - cy) / det,
        db = (cy - ay) / det;
      for (let y = y0; y <= y1; y++) {
        let u = da * (x0 - cx) + ((cx - bx) * (y - cy)) / det;
        let v = db * (x0 - cx) + ((ax - cx) * (y - cy)) / det;
        for (let x = x0; x <= x1; x++, u += da, v += db) {
          const r = 1 - u - v;
          if (u < -0.00001 || v < -0.00001 || r < -0.00001) continue;
          const index = y * w + x,
            z = u * xyz[a + 2] + v * xyz[b + 2] + r * xyz[c + 2];
          if (z >= depth[index]) continue;
          depth[index] = z;
          const d = u * t[i] + v * t[j] + r * t[k];
          const east = u * p[a] + v * p[b] + r * p[c],
            north = u * p[a + 1] + v * p[b + 1] + r * p[c + 1];
          const nx = u * n[a] + v * n[b] + r * n[c],
            ny = u * n[a + 1] + v * n[b + 1] + r * n[c + 1],
            nz = u * n[a + 2] + v * n[b + 2] + r * n[c + 2];
          let color = palette[d < 0 ? 0 : d < gap ? 1 : 2];
          let light = 0.84 - 0.32 * nx - 0.16 * ny + 0.18 * nz;
          light += 0.026 * Math.sin(d * 30) + 0.018 * Math.sin(d * 52);
          if (Math.abs(d) < 0.023 || Math.abs(d - gap) < 0.023) light *= 0.62;
          if (nz > 0.1) {
            if (
              !uniforms.clipped.value &&
              (Math.abs(east - Math.round(east)) < 0.016 || Math.abs(north - Math.round(north)) < 0.016)
            )
              light += 0.17;
            if (Math.abs(north) < 0.035 && Math.cos(east * 14) > 0) color = [245, 255, 255];
          }
          if (Math.abs(east - fault - 0.25 * north) < 0.04) color = [103, 27, 38];
          rgba[4 * index] = light * color[0];
          rgba[4 * index + 1] = light * color[1];
          rgba[4 * index + 2] = light * color[2];
          rgba[4 * index + 3] = 255;
        }
      }
    }
  }
  function render(scene, camera) {
    if (!image) return;
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    image.data.fill(0);
    depth.fill(Infinity);
    scene.traverseVisible((obj) => {
      if (obj.isMesh && obj.geometry.hasAttribute('distanceAbove')) drawPanel(obj);
    });
    ctx.putImageData(image, 0, 0);
    scene.traverseVisible((obj) => {
      if (!obj.isLineSegments && !obj.isMesh) return;
      if (obj.geometry.hasAttribute('distanceAbove')) return;
      const xyz = project(obj);
      ctx.save();
      ctx.beginPath();
      if (obj.isLineSegments) {
        for (let i = 0; i < xyz.length; i += 6) {
          ctx.moveTo(xyz[i], xyz[i + 1]);
          ctx.lineTo(xyz[i + 3], xyz[i + 4]);
        }
        ctx.strokeStyle = obj.type === 'GridHelper' ? '#498ba437' : '#9c3735';
        if (obj.type === 'GridHelper') ctx.globalCompositeOperation = 'destination-over';
        ctx.stroke();
      } else {
        for (const i of [0, 3, 9, 6]) ctx.lineTo(xyz[i], xyz[i + 1]);
        ctx.closePath();
        ctx.fillStyle = '#fa65544f';
        ctx.fill();
      }
      ctx.restore();
    });
  }
  return { setSize, render };
}
