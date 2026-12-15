import * as THREE from 'three';
import {
  UNITS,
  LOWER_BOUNDS,
  BLOCK_DEPTH,
  S0,
  foldF,
  ground,
  parameters,
  compass,
  hingeLine,
} from './geology.js';
import { hydrate } from './icons.js';

// The first and last classes extend past the display limits of the original block.
// For the restored stack we show their nominal thicknesses.
export function interval(i, offset, ceiling = null) {
  const low = LOWER_BOUNDS[i] + offset - S0,
    high = low + UNITS[i].t;
  if (ceiling === null) return [low, high];
  return [
    i === 0 ? -BLOCK_DEPTH : Math.max(-BLOCK_DEPTH, low),
    i === UNITS.length - 1 ? ceiling : Math.min(high, ceiling),
  ];
}

export function foldParts(state) {
  const span = state.wavelength * 0.5,
    border = span * 0.24;
  const sign = state.sign;
  return [
    {
      name: compass(state.axis - 90) + ' limb',
      min: -span,
      max: -border,
      detail:
        'Trace this flank towards the hinge. In an untilted upright ' +
        (sign > 0 ? 'anticline it dips away from the core.' : 'syncline it dips towards the core.'),
    },
    {
      name: 'Hinge zone',
      min: -border,
      max: border,
      detail:
        'The beds bend most sharply here. The dashed line follows the hinge of a reference bed. The blue plane links the model hinges.',
    },
    {
      name: compass(state.axis + 90) + ' limb',
      min: border,
      max: span,
      detail:
        'Compare the dip on this flank with the opposite limb. Plunge and regional tilt can change both dip directions.',
    },
  ];
}

function bedMesh(grid, nx, ny, unit, restored) {
  const stride = nx + 1,
    count = grid.length,
    positions = new Float32Array(count * 6),
    indices = [];
  const present = new Uint8Array(count);
  let total = 0;
  grid.forEach(({ x, y, f, z }, i) => {
    let [a, b] = interval(unit, f, restored ? null : z);
    if (b > a + 0.0001) {
      present[i] = 1;
      total++;
    } else a = b = Math.min(z, Math.max(-BLOCK_DEPTH, (a + b) / 2));
    positions.set([x, y, a], i * 3);
    positions.set([x, y, b], (i + count) * 3);
  });
  if (!total) return null;
  const edge = (i, j) => {
    if (present[i] || present[j]) indices.push(i, j, j + count, i, j + count, i + count);
  };
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const a = y * stride + x,
        b = a + 1,
        c = a + stride,
        d = c + 1;
      for (const [u, v, w] of [
        [a, b, c],
        [b, d, c],
      ]) {
        if (present[u] || present[v] || present[w]) indices.push(u, w, v, u + count, v + count, w + count);
      }
      if (y === 0) edge(a, b);
      if (x === nx - 1) edge(b, d);
      if (y === ny - 1) edge(d, c);
      if (x === 0) edge(c, a);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({
      color: UNITS[unit].color,
      roughness: 0.85,
      side: THREE.DoubleSide,
      flatShading: true,
    }),
  );
}

export function openBeds(ui, state, initial) {
  const { $, controls, group, draw, fit, clear } = ui;
  const params = parameters(state),
    parts = foldParts(state);
  let structures = !!initial.part || initial.structure,
    selected = structures
      ? ['left', 'hinge', 'right'].indexOf(initial.part)
      : UNITS.findIndex((u) => u.id === initial.layer);
  let rows = [],
    meshes = [],
    markers = [];
  $('labName').textContent = state.name;
  controls.innerHTML = `<div class="labTabs"><button id="byBed">Rock layers</button><button id="byPart">Fold structure</button></div>
  <label class="row">Separation<output id="gapText"></output><input aria-label="Separation" id="gap" type="range" min="0" max="100" value="58"></label>
  <label class="check" id="rebuildRow">Restore eroded beds<input type="checkbox" id="restoreBeds" checked></label>
  <label class="check" id="axisRow">Hinge line &amp; axial plane<input id="axes" type="checkbox" checked></label>
  <label class="check">Isolate selection<input type="checkbox" id="isolate"></label>
  <div class="partNav"><button id="older" title="Previous part"><i data-icon="ArrowLeft"></i></button><button id="every">Show all</button><button id="younger" title="Next part"><i data-icon="ArrowRight"></i></button></div>
  <div id="partList"></div><p class="small" id="bedHint"></p>`;
  hydrate(controls);
  $('isolate').checked = selected >= 0;
  function highlight() {
    const gap = Number($('gap').value) / 100;
    $('gapText').textContent = $('gap').value + '%';
    $('gap').style.setProperty('--v', $('gap').value + '%');
    const solo = $('isolate').checked && selected >= 0;
    $('isolate').disabled = selected < 0;
    rows.forEach(({ el, index }) => {
      el.classList.toggle('chosen', index === selected);
      el.setAttribute('aria-pressed', index === selected);
    });
    const min = new THREE.Vector3(),
      bounds = new THREE.Box3();
    group.position.set(0, 0, 0);
    group.updateMatrixWorld(true);
    for (const { m, index } of meshes) {
      m.visible = !solo || index === selected;
      m.material.color.set(UNITS[m.userData.unit].color);
      if (selected >= 0 && selected !== index) m.material.color.lerp(new THREE.Color('#d9e1e2'), 0.68);
      if (structures) m.position.set((index - 1) * gap * 4, 0, 0);
      else m.position.set(0, 0, (index - 5.5) * gap * 2.5);
      if (m.visible) bounds.expandByObject(m);
    }
    for (const marker of markers) marker.visible = $('axes').checked && (!solo || selected === 1);
    if (!bounds.isEmpty()) {
      group.position.sub(bounds.getCenter(min));
      const size = bounds.getSize(min);
      fit(
        Math.max(19, Math.hypot(size.x, size.y) + 3),
        Math.max(17, size.z + (structures ? size.y * 0.38 + 4 : 4)),
      );
    }
    const tag = structures ? 'Fold structure' : 'Rock layers';
    $('labTag').textContent =
      tag +
      ' · ' +
      (structures ? 'One wavelength' : $('restoreBeds').checked ? 'Restored stack' : 'Eroded block');
    const info = $('labFoot');
    if (selected < 0)
      info.textContent = structures
        ? 'Select either limb or the hinge zone. The gaps separate parts of one continuous fold.'
        : 'Select a bed on the model or in the list to follow it across the fold.';
    else if (structures) info.textContent = parts[selected].detail;
    else {
      const u = UNITS[selected];
      info.textContent =
        'Unit ' +
        u.id +
        ' · ' +
        u.lith +
        '  /  ' +
        u.t.toFixed(1) +
        ' model units of nominal vertical thickness. ' +
        (selected ? 'Younger than ' + UNITS[selected - 1].id + '. ' : 'Oldest in the sequence. ') +
        (selected < 11 ? 'Older than ' + UNITS[selected + 1].id + '.' : 'Youngest in the sequence.');
    }
    draw();
  }
  function choose(index) {
    selected = index;
    if (index < 0) $('isolate').checked = false;
    highlight();
  }
  function rebuild() {
    clear();
    group.position.set(0, 0, 0);
    meshes = [];
    markers = [];
    rows = [];
    $('byBed').classList.toggle('chosen', !structures);
    $('byPart').classList.toggle('chosen', structures);
    $('axisRow').hidden = !structures;
    $('rebuildRow').hidden = structures;
    $('partList').replaceChildren();
    const restored = structures || $('restoreBeds').checked;
    const c = Math.cos(params.axisAz),
      s = Math.sin(params.axisAz);
    for (let j = 0; j < (structures ? 3 : 1); j++) {
      const grid = [],
        nx = structures ? 48 : 88,
        ny = structures ? 26 : 88;
      for (let v = 0; v <= ny; v++)
        for (let u = 0; u <= nx; u++) {
          const x = structures
            ? parts[j].min + ((parts[j].max - parts[j].min) * u) / nx
            : -10 + (20 * u) / nx;
          const y = structures ? -5 + (10 * v) / ny : -10 + (20 * v) / ny;
          const X = structures ? x * c + y * s : x,
            Y = structures ? -x * s + y * c : y;
          grid.push({ x, y, f: foldF(X, Y, params), z: ground(X, Y, state.relief, params) });
        }
      UNITS.forEach((_, i) => {
        const m = bedMesh(grid, nx, ny, i, restored);
        if (!m) return;
        const index = structures ? j : i;
        m.userData = { unit: i, pick: () => choose(index) };
        meshes.push({ m, index });
        group.add(m);
      });
    }
    if (structures) {
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 11),
        new THREE.MeshBasicMaterial({
          color: 0x1289a9,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      plane.rotation.y = Math.PI / 2;
      plane.position.z = foldF(0, 0, params) - 0.8;
      const points = [-5.4, 5.4].map((t) => new THREE.Vector3(0, t, foldF(s * t, c * t, params) + 0.45));
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineDashedMaterial({
          color: 0x06566b,
          dashSize: 0.34,
          gapSize: 0.13,
          depthTest: false,
          transparent: true,
        }),
      );
      line.computeLineDistances();
      line.renderOrder = 12;
      group.add(plane, line);
      markers = [plane, line];
    }
    const list = structures ? [0, 1, 2] : UNITS.map((_, i) => 11 - i);
    list.forEach((index) => {
      const el = document.createElement('button'),
        u = UNITS[index];
      const absent = !meshes.some((m) => m.index === index);
      el.innerHTML = structures
        ? '<b>0' + (index + 1) + '</b>' + parts[index].name
        : '<span class="sw" style="background:' +
          u.color +
          '"></span><b>' +
          u.id +
          '</b>' +
          u.lith +
          '<small>' +
          (absent ? 'Absent' : u.t.toFixed(1)) +
          '</small>';
      el.disabled = absent;
      el.onclick = () => choose(index);
      rows.push({ index, el });
      $('partList').append(el);
    });
    const hinge = hingeLine(params);
    $('bedHint').textContent = structures
      ? Math.abs(params.amp) < 0.001
        ? 'This stage has flat beds. Advance to folding to see the hinge.'
        : 'Looking along the model axis. Hinge plunge ' +
          Math.round(hinge.plunge) +
          '°' +
          (hinge.plunge > 0.5 ? ' towards ' + compass(hinge.trend) : '') +
          '. The zone boundaries are illustrative.'
      : restored
        ? 'Youngest first. Restoring the complete stack shows all twelve original bed intervals, including material outside the present block.'
        : 'Only beds present in the block at this stage are selectable. The basal and top units extend to the model boundaries.';
    if (!meshes.some((m) => m.index === selected)) choose(-1);
    fit(33, 32, structures ? [9, -55, 16] : [-39, -51, 4]);
    highlight();
  }
  for (const [id, d] of [
    ['older', -1],
    ['younger', 1],
  ])
    $(id).onclick = () => {
      const options = rows.filter((r) => !r.el.disabled);
      if (!options.length) return;
      const k = options.findIndex((r) => r.index === selected);
      choose(
        options[k < 0 ? (d > 0 ? 0 : options.length - 1) : (k + d + options.length) % options.length].index,
      );
    };
  $('byBed').onclick = () => {
    structures = false;
    selected = -1;
    rebuild();
  };
  $('byPart').onclick = () => {
    structures = true;
    selected = -1;
    rebuild();
  };
  $('restoreBeds').onchange = rebuild;
  $('gap').oninput = $('isolate').onchange = $('axes').onchange = highlight;
  $('every').onclick = () => choose(-1);
  rebuild();
}
