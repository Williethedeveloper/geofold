import * as THREE from 'three';
import { hydrate, icon } from './icons.js';
import { reconstruction, settings, readModel, constrain, rocks, depth } from './reconstruction.js';
import { makeScene } from './rebuild-scene.js';

const steps = [
  [
    'Point & dip',
    'Fit one limb',
    'Set the westward dip at A. A single reading constrains a local plane but leaves the rest of the fold uncertain.',
  ],
  [
    'Fold',
    'Build the arch',
    'The second limb dips east. Adjust either reading to see where the two limbs meet.',
  ],
  [
    'Layer',
    'Add sandstone',
    'Change the vertical interval between contacts. The new bed follows the older limestone.',
  ],
  [
    'Fault',
    'Cut the beds',
    'The red plane cuts every bed. Lower the eastern block and follow the offset across the section.',
  ],
  [
    'Terrain',
    'Reveal the outcrops',
    'Drag A or B along the dotted line. Watch the contacts move across the hills and compare the section below.',
  ],
];
const nextSteps = ['Add east limb', 'Add sandstone', 'Add fault', 'Clip to terrain', 'Start again'];

function section(field, model) {
  const scale = field.clipped
    ? 8
    : Math.min(
        8,
        39 /
          Math.max(
            1,
            ...field.pieces.flatMap((east) =>
              field.bounds(0, east).map((x) => -field.bottom(field.contact(x, 0, east))),
            ),
          ),
      );
  const X = (x) => ((x + 10) * 30 + 12).toFixed(2),
    Y = (z) => (48 - scale * z).toFixed(2);
  let drawing = '';
  for (const east of field.pieces) {
    const [l, r] = field.bounds(0, east);
    const columns = Array.from({ length: 161 }, (_, i) => {
      const x = l + ((r - l) * i) / 160;
      const z = field.contact(x, 0, east),
        roof = field.roof(x, 0, z),
        lower = field.bottom(z);
      return [X(x), Y(lower), Y(Math.min(roof, z)), Y(Math.min(roof, z + field.gap)), Y(roof)];
    });
    const trace = (k) => columns.map((c) => c[0] + ',' + c[k]);
    for (let i = 0; i < 3; i++) {
      if (i === 1 && !field.gap) continue;
      const points = [...trace(i + 1), ...trace(i + 2).reverse()].join(' ');
      drawing += `<polygon points="${points}" fill="${rocks[i][1]}" stroke="#233e504f" stroke-width="1"/>`;
    }
  }
  if (field.fault) drawing += `<path d="M${X(field.faultX(0))} 9v79" stroke="#982e31" stroke-width="2.5"/>`;
  for (const [x, name] of [
    [field.a, 'A'],
    [field.b, 'B'],
  ]) {
    if (x > field.right) continue;
    const y = Y(field.contact(x, 0));
    drawing += `<path d="M${X(x)} 8V${y}" stroke="#113745" stroke-dasharray="2 3"/>
      <circle cx="${X(x)}" cy="${y}" r="5" fill="white" stroke="#104458" stroke-width="2"/>
      <text x="${X(x)}" y="12" stroke="white" stroke-width="4" paint-order="stroke" fill="#154350" font-weight="700" text-anchor="middle" font-size="15">${name} · ${model['dip' + name]}° ${name === 'A' ? 'W' : 'E'}</text>`;
  }
  return drawing;
}

// A north-up raster keeps the entire exercise available on devices without WebGL.
function drawPlan(canvas, field) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = 500),
    h = (canvas.height = 300);
  const img = ctx.createImageData(w, h);
  const colors = rocks.map(([, hex]) =>
    hex
      .slice(1)
      .match(/../g)
      .map((k) => parseInt(k, 16)),
  );
  for (let j = 0; j < h; j++) {
    const y = depth - (j * 2 * depth) / h;
    for (let i = 0; i < w; i++) {
      const x = (i * 20) / w - 10;
      if (x < field.left || x > field.right) continue;
      const z = field.roof(x, y);
      const relief = field.clipped
        ? field.terrain(x - 0.035, y + 0.035) - z
        : field.contact(x - 0.035, y + 0.035) - z + field.gap + 0.88;
      const tint = Math.max(0.48, Math.min(1.35, 0.96 - relief * 8));
      const c =
        field.fault && Math.abs(x - field.faultX(y)) < 0.045 ? [85, 23, 34] : colors[field.unit(x, y, z)];
      const k = (j * w + i) * 4;
      for (let n = 0; n < 3; n++) img.data[k + n] = c[n] * tint;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = 'white';
  ctx.beginPath();
  ctx.moveTo(((field.left + 10) * w) / 20, h / 2);
  ctx.lineTo(((field.right + 10) * w) / 20, h / 2);
  ctx.stroke();
}

function slider(key, minStep = 1) {
  const [label, min, max, step] = settings[key];
  return `<label class="buildSlider" data-since="${minStep}">${label}<output for="rb-${key}"></output>
  <input id="rb-${key}" type="range" min="${min}" max="${max}" step="${step}" data-setting="${key}"></label>`;
}
export function openRebuild(ui, params) {
  const { $, modal, canvas, controls, group, camera, orbit } = ui;
  const stage = modal.querySelector('.labStage');
  const drawScene = group && makeScene(group);
  let model = readModel(params),
    active = 'A',
    field,
    timer,
    drag,
    frame = 0;
  const undo = [];
  const foot = $('labFoot');
  foot.innerHTML = `<div class="buildCaption"><b>W–E section</b><span>2 km · schematic</span>
    <span class="buildKey">${rocks.map(([name, tint], i) => `<span data-since="${i === 1 ? 3 : 1}"><i style="background:${tint}"></i>${name}</span>`).join('')}</span>
  </div><svg viewBox="0 0 624 90" preserveAspectRatio="none" role="img" aria-label="West to east geological cross-section with apparent dips at contact stations"></svg>`;
  const slice = foot.querySelector('svg');
  controls.innerHTML = `<div class="buildBar"><h3>Reconstruction</h3>
    <button id="rbPlay"></button></div>
    <div class="buildSteps">${steps.map(([name, title], i) => `<button data-build-step="${i + 1}" title="${title}"><b>${i + 1}</b>${name}</button>`).join('')}</div>
    <p id="rbPrompt" aria-live="polite"></p>
    <div class="buildActions"><button id="rbBack" class="secondary" title="Previous step"><i data-icon="ArrowLeft"></i></button>
    <button id="rbNext" class="primary"></button></div>
    <div class="buildHeading"><h3>Contact stations</h3><button id="rbUndo" title="Undo last edit"><i data-icon="Undo2"></i>Undo</button></div>
    <div class="labTabs" id="rbStations">
      <button data-station="A">A · West</button><button data-station="B">B · East</button>
    </div>
    <div data-point="A">${slider('west')}${slider('dipA')}${slider('zA')}</div>
    <div data-point="B">${slider('east')}${slider('dipB')}${slider('zB')}</div>
    <div data-since="2"><h3 class="buildSub">Fold & layers</h3>${slider('plunge', 2)}${slider('thickness', 3)}</div>
    <div data-since="4"><h3 class="buildSub">Fault & terrain</h3>${slider('offset', 4)}${slider('drop', 4)}${slider('erosion', 5)}</div>
    <div class="buildActions bottom"><button id="rbReset" class="secondary"><i data-icon="RotateCcw"></i>Reset</button>
      <button id="rbCopy" class="secondary"><i data-icon="Share2"></i>Copy link</button></div>
    <input id="rbURL" readonly hidden aria-label="Model link">
    <details class="rbInfo"><summary>How this model works</summary>
      <p>Synthetic measurements, with north along the fold axis. A and B mark station positions on a west–east traverse. The white dots in section are the actual contacts.</p>
      <p>Set distances from the centre and elevations above or below the datum before faulting. The curve fits both elevations and apparent dips. It plunges north at a constant angle. Sandstone thickness is measured vertically.</p>
      <p>A vertical fault lowers the east block. Set downthrow to zero to remove the fault. The last step cuts the beds at the synthetic land surface. Positive erosion lowers that surface.</p>
      <p>These steps show one possible interpretation of sparse observations. Real subsurface geometry requires independent evidence.</p>
    </details>`;
  hydrate(controls);
  const pins = ['A', 'B'].map((name) => {
    const b = document.createElement('button');
    b.className = 'buildPin';
    b.textContent = name;
    b.title = 'Select or drag station ' + name + ' east or west';
    b.setAttribute('aria-label', b.title);
    stage.append(b);
    return b;
  });
  if (!camera) {
    modal.classList.add('planOnly');
    $('exportFrame').onclick = () => {
      const link = document.createElement('a');
      link.download = 'GeoFold-plan.png';
      link.href = canvas.toDataURL();
      link.click();
    };
  }
  function project(x, z) {
    let u = (x + 10) / 20,
      v = 0.5;
    if (camera) {
      const p = new THREE.Vector3(x, 0, z).add(group.position).project(camera);
      u = (1 + p.x) / 2;
      v = (1 - p.y) / 2;
    }
    const width = camera ? canvas.clientWidth : Math.min(canvas.clientWidth, (canvas.clientHeight * 5) / 3);
    return [
      canvas.offsetLeft + canvas.clientWidth / 2 + width * (u - 0.5),
      canvas.offsetTop + canvas.clientHeight * v,
    ];
  }
  function place() {
    if (!field) return;
    camera?.updateMatrixWorld();
    pins.forEach((pin, i) => {
      const x = i ? field.b : field.a;
      const [left, top] = project(x, field.roof(x, 0));
      pin.hidden =
        x > field.right || left < 0 || left > stage.clientWidth || top < 20 || top > foot.offsetTop - 12;
      pin.style.left = left + 'px';
      pin.style.top = top + 'px';
    });
  }
  function render() {
    frame = 0;
    field = reconstruction(model);
    if (drawScene) {
      drawScene(field);
      ui.draw();
    } else drawPlan(canvas, field);
    slice.innerHTML = section(field, model);
    place();
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  const watcher = new ResizeObserver(place);
  watcher.observe(canvas);
  orbit?.addEventListener('change', place);
  ui.fit?.(26.2, 18.6, [21, -50, 35]);

  const sliders = [...controls.querySelectorAll('[data-setting]')];
  function numbers() {
    for (const input of sliders) {
      const k = input.dataset.setting,
        value = model[k];
      input.value = value;
      input.style.setProperty('--v', (100 * (value - input.min)) / (input.max - input.min) + '%');
      input.previousElementSibling.value = value + settings[k][5];
      input.setAttribute('aria-valuetext', value + settings[k][5]);
    }
    $('rbUndo').disabled = !undo.length;
    $('rbURL').hidden = true;
  }
  function select(name) {
    active = name;
    for (const b of controls.querySelectorAll('[data-station]')) {
      const chosen = b.dataset.station === active;
      b.classList.toggle('chosen', chosen);
      b.setAttribute('aria-pressed', chosen);
      b.disabled = model.step === 1 && !chosen;
    }
    for (const row of controls.querySelectorAll('[data-point]')) row.hidden = row.dataset.point !== active;
    for (const b of pins) b.setAttribute('aria-pressed', b.textContent === active);
  }
  function playLabel() {
    $('rbPlay').replaceChildren(
      icon(timer ? 'Pause' : 'Play'),
      timer ? 'Pause' : model.step === 5 ? 'Play build' : 'Play',
    );
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    playLabel();
  }
  function stepTo(step) {
    model.step = step;
    if (step === 1) active = 'A';
    const [, name, caption] = steps[step - 1];
    $('labTag').textContent =
      `${camera ? 'Synthetic field model' : '2D plan · WebGL unavailable'}  /  ${step} of 5`;
    $('labName').textContent = name;
    $('rbPrompt').textContent = caption;
    $('rbBack').disabled = step === 1;
    $('rbNext').replaceChildren(nextSteps[step - 1], icon(step === 5 ? 'RotateCcw' : 'ArrowRight'));
    for (const b of controls.querySelectorAll('[data-build-step]')) {
      b.setAttribute('aria-pressed', +b.dataset.buildStep === step);
      b.classList.toggle('done', +b.dataset.buildStep < step);
    }
    for (const row of modal.querySelectorAll('[data-since]')) row.hidden = step < +row.dataset.since;
    select(active);
    numbers();
    playLabel();
    schedule();
  }
  function choose(step) {
    stop();
    stepTo(step);
  }
  const pending = () => ({ ...model });
  function remember(previous) {
    if (Object.keys(model).every((k) => model[k] === previous[k])) return;
    undo.push(previous);
    if (undo.length > 40) undo.shift();
    $('rbUndo').disabled = false;
  }
  $('rbPlay').onclick = () => {
    if (timer) return stop();
    if (model.step === 5) stepTo(1);
    timer = setInterval(() => {
      stepTo(model.step + 1);
      if (model.step === 5) stop();
    }, 4200);
    playLabel();
  };
  $('rbNext').onclick = () => choose((model.step % 5) + 1);
  $('rbBack').onclick = () => choose(model.step - 1);
  for (const b of controls.querySelectorAll('[data-build-step]'))
    b.onclick = () => choose(+b.dataset.buildStep);
  for (const b of controls.querySelectorAll('[data-station]'))
    b.onclick = () => {
      stop();
      select(b.dataset.station);
    };
  $('rbReset').onclick = () => {
    const previous = pending();
    model = readModel();
    remember(previous);
    active = 'A';
    $('labReset').click();
    choose(5);
  };
  $('rbUndo').onclick = () => {
    if (!undo.length) return;
    model = undo.pop();
    choose(model.step);
  };
  for (const input of sliders) {
    const key = input.dataset.setting;
    let before;
    input.oninput = () => {
      if (timer) stop();
      before ??= pending();
      model[key] = constrain(key, input.valueAsNumber);
      numbers();
      schedule();
    };
    input.onchange = () => {
      if (before) remember(before);
      before = null;
    };
  }
  for (const pin of pins) {
    const west = pin.textContent === 'A',
      key = west ? 'west' : 'east';
    pin.onclick = () => {
      stop();
      select(pin.textContent);
    };
    pin.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      stop();
      select(pin.textContent);
      const previous = pending();
      model[key] = constrain(key, model[key] + (west ? -1 : 1) * (e.key === 'ArrowLeft' ? -5 : 5));
      remember(previous);
      numbers();
      schedule();
    };
    pin.onpointerdown = (e) => {
      if (drag || e.button !== 0) return;
      stop();
      select(pin.textContent);
      const [x, y] = project(0, 0),
        [x1, y1] = project(1, 0);
      const dx = x1 - x,
        dy = y1 - y;
      if (dx * dx + dy * dy < 4) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx, dy, previous: pending() };
      pin.setPointerCapture(e.pointerId);
    };
    pin.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return;
      const { x, y, dx, dy, previous } = drag;
      const shift = ((e.clientX - x) * dx + (e.clientY - y) * dy) / (dx * dx + dy * dy);
      model[key] = constrain(key, previous[key] + (west ? -100 : 100) * shift);
      numbers();
      schedule();
    };
    pin.onlostpointercapture =
      pin.onpointerup =
      pin.onpointercancel =
        (e) => {
          if (drag?.id !== e.pointerId) return;
          remember(drag.previous);
          drag = null;
        };
  }
  let copyTimer;
  $('rbCopy').hidden = !location.protocol.startsWith('http');
  $('rbCopy').onclick = async () => {
    stop();
    const url = new URL(location.href);
    url.hash = '/rebuild?' + new URLSearchParams(model);
    try {
      await navigator.clipboard.writeText(url.href);
      $('rbCopy').replaceChildren(icon('Check'), 'Copied');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => $('rbCopy').replaceChildren(icon('Share2'), 'Copy link'), 2000);
    } catch {
      $('rbURL').value = url.href;
      $('rbURL').hidden = false;
      $('rbURL').select();
    }
  };
  modal.addEventListener('close', () => {
    clearTimeout(copyTimer);
    clearInterval(timer);
    cancelAnimationFrame(frame);
    orbit?.removeEventListener('change', place);
    watcher.disconnect();
  });
  stepTo(model.step);
}
