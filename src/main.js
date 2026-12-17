import './style.css';
import { geoGPT } from './assistant.js';
import { openStudio } from './studio.js';
import { hydrate, icon } from './icons.js';
import {
  UNITS,
  ground,
  unitIndexAt,
  bedding,
  compass,
  maxSectionOffset,
  hingeLine,
  parameters,
} from './geology.js';
import { createBlock } from './renderer.js';
import { createViews2D } from './views2d.js';

export function startStudio() {
  const $ = (id) => document.getElementById(id);
  const all = (sel) => Array.from(document.querySelectorAll(sel));
  const rad = (d) => (d * Math.PI) / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad3 = (v) => String(Math.round(v) % 360).padStart(3, '0');
  const pressed = (button, active) => {
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active);
  };
  const fill = (input) =>
    input.style.setProperty('--v', ((input.value - input.min) / (input.max - input.min)) * 100 + '%');
  const sites = [
    {
      name: 'Abakaliki Anticlinorium',
      detail: 'An upright anticline in a train of NE–SW trending folds.',
      sign: 1,
      amp: 1.8,
      wavelength: 10,
      axis: 45,
      plunge: 5,
      relief: 1.7,
    },
    {
      name: 'Afikpo Syncline',
      detail: 'A downfold with younger rocks in its core. Compare the limb dips.',
      sign: -1,
      amp: 2.1,
      wavelength: 15,
      axis: 45,
      plunge: 7,
      relief: 1,
    },
  ];
  const defaults = (site = 0) => ({
    ...sites[site],
    site,
    tiltDip: 0,
    tiltAz: 135,
    secAz: 135,
    secOff: 0,
    clipOn: false,
    clipFlip: false,
    probe: null,
    symbols: true,
    cover: true,
    labels: false,
    inset: false,
    time: 1,
    pins: [],
    vis: UNITS.map(() => true),
  });
  const state = defaults();
  let mode = 'explore',
    view = 'block',
    tool = 'orbit',
    currentStep = 0,
    saved = null,
    quiz = null;
  let playing = false,
    speed = 1,
    lastFrame = 0,
    frame = 0;
  let toastTimer;
  function toast(msg) {
    clearTimeout(toastTimer);
    $('toast').hidden = false;
    $('toast').textContent = msg;
    toastTimer = setTimeout(() => ($('toast').hidden = true), 2800);
  }
  function modal(title, html) {
    stop();
    $('dialogTitle').textContent = title;
    $('content').innerHTML = html;
    hydrate($('content'));
    if (!$('dialog').open) $('dialog').showModal();
  }
  const closeModal = () => $('dialog').close();
  $('closeDialog').onclick = closeModal;
  $('dialog').onclick = (e) => {
    if (e.target !== $('dialog')) return;
    const r = $('dialog').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeModal();
  };
  hydrate();

  const graphics = createBlock(state, (pt) => {
    if (tool !== 'probe' && tool !== 'pin') return;
    if (pt) pick(pt.x, pt.y);
    else toast('Choose a point on the upper surface of the block.');
  });
  // Map, section, field notes and challenges remain available without WebGL.
  const noop = () => {};
  const block = graphics || {
    view: noop,
    section: noop,
    resize: noop,
    update: noop,
    updateProbe: noop,
    zoom: noop,
    hover: noop,
    playback: noop,
  };
  if (!graphics) {
    document.querySelector('button[data-view=block]').hidden = true;
    document.querySelector('button[data-tool=orbit]').hidden = true;
    document.querySelector('button[data-tool=pin]').hidden = true;
    $('clipOn').parentElement.hidden = $('clipFlip').parentElement.hidden = true;
    toast('3D is unavailable in this browser. Map and section tools are ready.');
  }
  const views = createViews2D({
    mapCanvas: $('mapC'),
    secCanvas: $('secC'),
    mapInfo: $('mapInfo'),
    secInfo: $('secInfo'),
    get: () => ({
      p: parameters(state),
      relief: state.relief,
      vis: state.vis,
      sec: { az: rad(state.secAz), off: state.secOff },
      probe: state.probe,
      symbols: state.symbols,
      mode: tool === 'cut' ? 'section' : tool,
    }),
    onProbe: pick,
    onSection: drawSection,
    onHover: (pt) => block.hover(pt),
  });
  function refresh() {
    block.update(parameters(state));
    views.invalidate({ map: true, sec: true });
    showProbe();
    timeline();
  }

  function measure({ x, y }) {
    const p = parameters(state),
      z = ground(x, y, state.relief, p);
    const b = bedding(x, y, p),
      unit = UNITS[unitIndexAt(x, y, z, p)];
    const angles =
      b.dip < 0.5
        ? 'Horizontal bedding'
        : 'Strike ' + pad3(b.strike) + '° · Dip ' + Math.round(b.dip) + '° ' + compass(b.dipDir);
    const dip = b.dip < 0.5 ? 'Dip 0°' : 'Dip direction ' + pad3(b.dipDir) + '°';
    const xy = 'E ' + x.toFixed(2) + ' · N ' + y.toFixed(2) + ' · Z ' + z.toFixed(2);
    return { unit, angles, dip, xy };
  }
  function pick(x, y) {
    stop();
    if (tool === 'pin') return annotate(x, y);
    state.probe = { x, y };
    block.updateProbe();
    views.invalidate({});
    showProbe();
  }
  function showProbe() {
    $('read').hidden = !state.probe;
    if (state.probe) {
      const { unit, angles, dip, xy } = measure(state.probe);
      $('measureOut').innerHTML =
        '<strong><span class="sw" style="background:' +
        unit.color +
        '"></span>' +
        unit.id +
        ' · ' +
        unit.lith +
        '</strong>' +
        angles +
        '<br>' +
        dip +
        '<br><span class="muted">' +
        xy +
        '</span>';
    }
    $('toolPrompt').hidden =
      !!state.probe ||
      !(tool === 'pin' || (tool === 'probe' && view === 'block') || (tool === 'cut' && view === 'map'));
  }
  function clearProbe() {
    state.probe = null;
    block.updateProbe();
    views.invalidate({});
    showProbe();
  }
  $('closeRead').onclick = clearProbe;

  function setTool(next) {
    tool = next;
    clearProbe();
    all('[data-tool]').forEach((b) => pressed(b, b.dataset.tool === tool));
    $('c').classList.toggle('probing', tool === 'probe' || tool === 'pin');
    $('toolPrompt').textContent =
      tool === 'pin'
        ? 'Select a surface point to annotate'
        : tool === 'cut'
          ? 'Drag from A to B to draw a section'
          : 'Select an outcrop to measure strike and dip';
  }
  function setView(next) {
    view =
      !graphics && next === 'block' ? (mode === 'lesson' && currentStep !== 4 ? 'section' : 'map') : next;
    document.body.dataset.view = view;
    all('[data-view]')
      .filter((b) => b.tagName === 'BUTTON')
      .forEach((b) => pressed(b, b.dataset.view === view));
    $('c').hidden = $('markers').hidden = view !== 'block';
    $('flat').hidden = view === 'block' && !state.inset;
    $('flat').classList.toggle('inset', view === 'block');
    $('mapArea').hidden = view === 'section';
    $('secArea').hidden = view === 'map';
    $('coverRow').hidden = $('panelRow').hidden = view !== 'block';
    $('labelRow').hidden = view !== 'block' || mode === 'quiz';
    $('symRow').hidden = view === 'section' || (view === 'block' && !state.inset);
    $('display').hidden = view === 'section';
    $('sectionMenu').open = view === 'section' || state.clipOn;

    if (mode === 'explore' && innerWidth > 900) {
      $('panelBody').scrollTop =
        view === 'section' ? $('sectionMenu').offsetTop - $('panelBody').offsetTop : 0;
    }
    setTool(view === 'map' ? 'probe' : 'orbit');
    $('mapInfo').textContent = 'Select an outcrop to measure strike and dip.';
    layout2D();
    block.resize();
    views.invalidate({ map: true, sec: true });
  }
  function layout2D() {
    const box = $('mapArea');
    if (!box.clientWidth) return;
    const size = view === 'block' ? box.clientWidth : Math.min(box.clientWidth, box.clientHeight - 44);
    $('mapC').style.width = Math.max(40, size) + 'px';
  }
  new ResizeObserver(layout2D).observe($('mapArea'));
  all('button[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
  all('[data-tool]').forEach(
    (b) =>
      (b.onclick = () => {
        const next = b.dataset.tool;
        if (next === 'orbit' && view === 'map') {
          setView('block');
          return;
        }
        if (next === 'cut' && view === 'block') {
          state.clipOn = !state.clipOn;
          $('clipOn').checked = state.clipOn;
          $('sectionMenu').open = state.clipOn;
          if (state.clipOn) {
            if (innerWidth > 900) $('sectionMenu').scrollIntoView({ block: 'nearest' });
            orientCut();
          }
          block.section();
          setTool('orbit');
          return;
        }
        setTool(tool === next ? (view === 'map' ? 'probe' : 'orbit') : next);
      }),
  );
  $('plus').onclick = () => block.zoom(1.16);
  $('minus').onclick = () => block.zoom(1 / 1.16);
  $('home').onclick = () => block.view();
  $('compass').onclick = () => block.view(0, 27);
  function orientCut() {
    block.view(90 - state.secAz + (state.clipFlip ? 180 : 0), 18);
  }

  const deg = (v) => v + '°',
    bearing = (v) => pad3(v) + '° ' + compass(v);
  const defs = [
    ['amp', 'Amplitude', 0.3, 3, 0.1, (v) => v.toFixed(1), 'foldControls'],
    ['wavelength', 'Wavelength', 8, 24, 0.5, (v) => v, 'foldControls'],
    ['axis', 'Axis trend', 0, 355, 5, bearing, 'foldControls'],
    ['plunge', 'Plunge', 0, 25, 1, deg, 'foldControls'],
    ['relief', 'Topographic relief', 0, 2, 0.1, (v) => (v ? v.toFixed(1) : 'Flat'), 'terrainControls'],
    ['tiltDip', 'Regional tilt', 0, 20, 1, deg, 'terrainControls'],
    ['tiltAz', 'Tilt direction', 0, 355, 5, bearing, 'terrainControls'],
    ['secAz', 'Section direction', 0, 359, 1, bearing, 'sectionControls'],
    ['secOff', 'Section offset', -14, 14, 0.25, (v) => v.toFixed(2), 'sectionControls'],
  ];
  const sliders = {};
  for (const [key, title, min, max, step, format, parent] of defs) {
    const row = document.createElement('label');
    row.className = 'row';
    row.innerHTML =
      '<span>' +
      title +
      '</span><output></output><input aria-label="' +
      title +
      '" type="range" id="' +
      key +
      '" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '">';
    $(parent).append(row);
    const input = $(key);
    sliders[key] = () => {
      input.value = state[key];
      fill(input);
      row.querySelector('output').textContent = format(state[key]);
    };
    input.oninput = () => {
      state[key] = +input.value;
      sliders[key]();
      if (key.startsWith('sec')) setSection(state.secAz, state.secOff);
      else {
        if (key === 'axis' && !state.clipOn) setSection(state.axis + 90, 0);
        if (state.time < 0.5) {
          stop();
          state.time = 1;
        }
        refresh();
      }
    };
  }
  function setSection(az, off) {
    state.secAz = ((Math.round(az) % 360) + 360) % 360;
    const max = Math.floor(maxSectionOffset(rad(state.secAz)) * 4) / 4;
    $('secOff').min = -max;
    $('secOff').max = max;
    state.secOff = clamp(off, -max, max);
    sliders.secAz();
    sliders.secOff();
    block.section();
    views.invalidate({ sec: true });
  }
  function drawSection(ax, ay, bx, by) {
    const dx = bx - ax,
      dy = by - ay;
    if (Math.hypot(dx, dy) < 0.5) return;
    const az = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
    $('clipOn').checked = state.clipOn = true;
    state.clipFlip = $('clipFlip').checked = false;
    setSection(az, Math.round(4 * (ax * Math.cos(rad(az)) - ay * Math.sin(rad(az)))) / 4);
    $('toolPrompt').hidden = true;
    $('mapInfo').textContent = 'A–B saved. Choose Section or 3D model to see the cut.';
    orientCut();
  }
  $('secEW').onclick = () => setSection(90, 0);
  $('secNS').onclick = () => setSection(0, 0);
  $('secPerp').onclick = () => setSection(state.axis + 90, 0);
  $('secPar').onclick = () => setSection(state.axis, 0);
  $('draw').onclick = () => {
    setView('map');
    setTool('cut');
    if (innerWidth <= 900) $('stage').scrollIntoView({ block: 'center' });
  };
  const toggles = {
    cover: 'cover',
    labels: 'labels',
    symOn: 'symbols',
    twoDOn: 'inset',
    clipOn: 'clipOn',
    clipFlip: 'clipFlip',
  };
  for (const [id, key] of Object.entries(toggles))
    $(id).onchange = (e) => {
      state[key] = e.target.checked;
      if (key === 'inset') setView('block');
      if (key === 'cover' && state.cover && (!state.relief || state.time < 0.94))
        toast('Landscape cover appears with relief after erosion.');
      if (key === 'clipOn' || key === 'clipFlip') {
        if (state.clipOn && view === 'block') orientCut();
        clearProbe();
      }
      refresh();
    };
  all('[data-sign]').forEach(
    (b) =>
      (b.onclick = () => {
        state.sign = +b.dataset.sign;
        if (state.time <= 0.25) {
          stop();
          state.time = 1;
        }
        sync();
        refresh();
      }),
  );
  for (let i = UNITS.length - 1; i >= 0; i--) {
    const u = UNITS[i],
      row = document.createElement('button');
    row.innerHTML = '<span class="sw" style="background:' + u.color + '"></span>' + u.id + ' · ' + u.lith;
    row.append(icon('Eye'));
    row.onclick = () => {
      state.vis[i] = !state.vis[i];
      sync();
      refresh();
    };
    $('legend').append(row);
    if (i >= 3 && i < 8)
      $('swatches').insertAdjacentHTML('beforeend', '<span style="background:' + u.color + '"></span>');
  }
  function sync() {
    for (const f of Object.values(sliders)) f();
    for (const [id, key] of Object.entries(toggles)) $(id).checked = state[key];
    all('[data-sign]').forEach((b) => pressed(b, +b.dataset.sign === state.sign));
    all('#legend button').forEach((b, k) => {
      const vis = state.vis[UNITS.length - 1 - k];
      b.classList.toggle('off', !vis);
      b.setAttribute('aria-pressed', vis);
      b.lastElementChild.replaceWith(icon(vis ? 'Eye' : 'EyeOff'));
    });
    $('siteTitle').textContent = mode === 'quiz' ? 'Mystery fold' : state.name;
    $('location').textContent = mode === 'quiz' ? 'Structural geology' : 'Lower Benue Trough, Nigeria';
    $('siteBtn').disabled = mode === 'quiz';
    $('siteBtn').querySelector('svg').style.display = mode === 'quiz' ? 'none' : '';
    $('secPar').disabled = $('secPerp').disabled = !!quiz;
    setSection(state.secAz, state.secOff);
  }

  const phases = ['Deposition', 'Burial', 'Folding', 'Uplift', 'Erosion'];
  const ticks = phases.map((name, i) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.style.left = i * 25 + '%';
    b.onclick = () => {
      stop();
      state.time = i / 4;
      refresh();
    };
    $('timeline').querySelector('.ticks').append(b);
    return b;
  });
  function timeline() {
    $('time').value = state.time * 1000;
    fill($('time'));
    const current = Math.ceil(state.time * 4);
    ticks.forEach((b, i) => {
      b.classList.toggle('filled', i <= state.time * 4);
      b.classList.toggle('now', i === current);
    });
    const status =
      state.time === 1
        ? 'Present day'
        : state.time <= 0.25
          ? 'Depositing beds'
          : state.time <= 0.5
            ? 'Folding beds'
            : state.time <= 0.75
              ? 'Raising beds'
              : 'Eroding surface';
    $('phase').textContent = status;
    $('time').setAttribute('aria-valuetext', status);
  }
  function stop() {
    if (playing) block.playback(false);
    playing = false;
    cancelAnimationFrame(frame);
    $('play').replaceChildren(icon('Play'));
    $('play').title = 'Play geological history';
    $('play').setAttribute('aria-label', $('play').title);
  }
  function play(fromStart = false, until = 1) {
    if (playing && !fromStart) return stop();
    stop();
    if (fromStart || state.time === 1) state.time = 0;
    playing = true;
    block.playback(true);
    lastFrame = performance.now();
    $('play').replaceChildren(icon('Pause'));
    $('play').title = 'Pause geological history';
    $('play').setAttribute('aria-label', $('play').title);
    function tick(now) {
      if (!playing) return;
      const elapsed = now - lastFrame;
      if (elapsed >= 32) {
        lastFrame = now;
        state.time = Math.min(until, state.time + (Math.min(333, elapsed) * speed) / 20000);
        refresh();
      }
      if (state.time >= until) stop();
      else frame = requestAnimationFrame(tick);
    }
    refresh();
    frame = requestAnimationFrame(tick);
  }
  $('play').onclick = () => play();
  $('replay').onclick = () => play(true);
  $('time').oninput = (e) => {
    stop();
    state.time = +e.target.value / 1000;
    refresh();
  };
  $('speed').onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
    $('speed').textContent = speed + '×';
  };

  // Field book entries are snapshots. Returning to the model never changes an earlier reading.
  const STORE = 'geofold.fieldnotes.v1';
  let entries = [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (Array.isArray(saved)) entries = saved;
  } catch {}
  function countEntries() {
    $('count').hidden = entries.length === 0;
    $('count').textContent = entries.length;
  }
  function persist() {
    countEntries();
    try {
      localStorage.setItem(STORE, JSON.stringify(entries));
      return true;
    } catch {
      return false;
    }
  }
  function record(title, detail, point) {
    const id = Date.now();
    const xy = point ? measure(point).xy : '';
    entries.unshift({
      id,
      site: $('siteTitle').textContent,
      title,
      detail,
      xy,
      stage: Math.round(state.time * 100) + '%',
      date: new Date().toISOString(),
    });
    const stored = persist();
    toast(stored ? 'Saved to field notes' : 'Saved for this session. Export your notes before leaving.');
    return id;
  }
  $('saveProbe').onclick = () => {
    if (!state.probe) return;
    const { unit, angles, dip } = measure(state.probe);
    record('Unit ' + unit.id + ' · ' + unit.lith, angles + ' · ' + dip, state.probe);
  };
  function annotate(x, y) {
    modal(
      'Annotate outcrop',
      '<p id="pinDetail"></p><form id="pinForm"><label>Label<input id="pinText" type="text" maxlength="45" required placeholder="e.g. Southeast limb"></label><button class="primary full">Place pin &amp; save note</button></form>',
    );
    const { unit, angles } = measure({ x, y });
    const detail = 'Unit ' + unit.id + ' · ' + unit.lith + ' · ' + angles;
    $('pinDetail').textContent = detail;
    $('pinText').focus();
    $('pinForm').onsubmit = (e) => {
      e.preventDefault();
      const text = $('pinText').value.trim();
      if (!text) return;
      const id = record(text, detail, { x, y });
      state.pins.push({ x, y, text, id });
      closeModal();
      setView('block');
      if (state.clipOn) {
        state.clipOn = $('clipOn').checked = false;
        block.section();
      }
      block.updateProbe();
    };
  }
  function saveFile(name, blob) {
    const a = document.createElement('a');
    a.download = name;
    a.href = URL.createObjectURL(blob);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportEntries() {
    const escape = (v) =>
      '"' +
      String(v)
        .replace(/^([=+@\-\t\r])/, "'$1")
        .replaceAll('"', '""') +
      '"';
    const rows = [
      ['Model', 'History progress', 'Observation', 'Details', 'Model coordinates', 'Time (UTC)'],
      ...entries.map((e) => [e.site, e.stage, e.title, e.detail, e.xy, e.date]),
    ];
    saveFile(
      'GeoFold-field-notes.csv',
      new Blob(['\ufeff' + rows.map((r) => r.map(escape).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    );
  }
  function showNotes() {
    modal(
      'Field notes',
      '<p>Measurements and observations stay in this browser. Export a copy to take them to class.</p><form id="noteForm"><label>Observation<textarea id="note" placeholder="Describe the beds or explain your interpretation…" rows="3" maxlength="1200" required></textarea></label><div class="butrow"><button class="primary">Save observation</button><button id="export" type="button" class="secondary"><i data-icon="Download"></i>Export CSV</button></div></form><h3 id="noteHeading"></h3><div id="entries"></div>',
    );
    $('export').onclick = exportEntries;
    $('export').disabled = !entries.length;
    $('noteHeading').textContent = entries.length ? 'Notebook · ' + entries.length : 'No observations yet';
    $('noteForm').onsubmit = (e) => {
      e.preventDefault();
      const txt = $('note').value.trim();
      if (!txt) return;
      record('Observation', txt, state.probe);
      showNotes();
    };
    for (const item of entries) {
      const el = document.createElement('article');
      el.className = 'entry';
      el.innerHTML =
        '<div><strong></strong><small></small><small></small></div><button title="Delete note" aria-label="Delete note"></button>';
      el.querySelector('strong').textContent = item.title;
      el.querySelector('small').textContent = item.detail;
      el.querySelector('small:last-child').textContent = [item.site, item.stage, item.xy]
        .filter(Boolean)
        .join(' · ');
      const button = el.querySelector('button');
      button.append(icon('Trash2'));
      button.onclick = () => {
        if (button.dataset.confirm !== 'yes') {
          button.dataset.confirm = 'yes';
          button.textContent = 'Delete?';
          return;
        }
        entries = entries.filter((e) => e.id !== item.id);
        for (const obj of [state, saved]) if (obj) obj.pins = obj.pins.filter((p) => p.id !== item.id);
        block.updateProbe();
        persist();
        showNotes();
      };
      $('entries').append(el);
    }
  }
  $('notes').onclick = showNotes;
  countEntries();

  function resetPanels() {
    for (const d of all('details')) d.open = false;
    $('panelBody').scrollTop = 0;
    if (document.body.classList.contains('focus') && !document.body.classList.contains('present'))
      focusMode(false);
  }
  function resetSite(i) {
    undoPoint = null;
    stop();
    resetPanels();
    Object.assign(state, defaults(i));
    sync();
    setView('block');
    block.view();
    refresh();
  }
  $('siteBtn').onclick = () => {
    modal(
      'Choose a field model',
      '<p>Explore two conceptual examples inspired by the Lower Benue Trough in Nigeria. The folds, rock units and landscape are illustrative.</p>' +
        sites
          .map(
            (s, i) =>
              '<button class="siteOption" data-site="' +
              i +
              '"><i data-icon="Mountain"></i><span><strong>' +
              s.name +
              '</strong><small>' +
              s.detail +
              '</small></span></button>',
          )
          .join(''),
    );
    all('[data-site]').forEach(
      (b) =>
        (b.onclick = () => {
          closeModal();
          if (mode !== 'explore') setMode('explore');
          resetSite(+b.dataset.site);
        }),
    );
  };
  $('reset').onclick = () => {
    if (mode === 'lesson') goStep(0);
    else if (mode === 'quiz') newQuiz();
    else resetSite(state.site);
  };

  const lesson = [
    {
      title: 'Start with flat beds',
      t: 0.25,
      body: 'Sediments accumulate in horizontal layers. In this upright sequence, each new bed rests on an older one.',
      prompt: 'Which bed formed first? Trace it from one side of the block to the other.',
      action: 'Replay deposition',
    },
    {
      title: 'Fold the beds',
      t: 0.5,
      body: 'Shortening can bend a stack of beds. Follow the ochre sandstone as it rises through an arch and descends into a trough.',
      prompt: 'Predict which beds would appear in the centre of an eroded arch.',
      action: 'Show hinge and limbs',
    },
    {
      title: 'Lift the succession',
      t: 0.75,
      body: 'Uplift raises the folded beds together. Pick one rock contact and compare its height before and after uplift.',
      prompt: 'Does uplift alone change the angle of the beds?',
      action: 'Replay uplift',
    },
    {
      title: 'Erode the surface',
      t: 1,
      body: 'Erosion cuts across the beds. The landscape hides much of the geology, but the pattern of outcrops gives us clues.',
      prompt: 'Where would you look for older rock? Remove the landscape cover to check.',
      action: 'Reveal outcrops',
    },
    {
      title: 'Read both limbs',
      t: 1,
      body: 'The long line marks strike. The short tick points down dip. Measure an outcrop on each side of the central hinge and save both readings.',
      prompt: 'Do the beds dip towards each other or apart? Use the two readings as evidence.',
      action: 'Sample NW limb',
    },
    {
      title: 'Check your interpretation',
      t: 1,
      body: 'The section runs across the fold. The older beds in the centre and the outward dips identify an upright anticline.',
      prompt: 'Now compare the same section through a syncline. Which units occupy the core?',
      action: 'Compare a syncline',
    },
  ];
  function goStep(i, animate = false) {
    const prev = currentStep;
    stop();
    currentStep = i;
    resetPanels();
    const l = lesson[i];
    const left =
      animate && prev === i - 1 && i <= 3 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    Object.assign(state, defaults(), {
      plunge: 0,
      relief: i < 3 ? 0 : 1.7,
      time: left ? lesson[prev].t : l.t,
      clipOn: i === 5,
      cover: i === 3,
    });

    sync();
    setView(i === 4 ? 'map' : 'block');
    $('sectionMenu').open = false;
    if (i === 5) orientCut();
    else block.view(i < 3 ? -24 : 29, i < 3 ? 16 : 24);
    $('lesson').innerHTML =
      '<div class="eyeline">Step ' +
      (i + 1) +
      ' of ' +
      lesson.length +
      '</div>' +
      '<div class="lessonProgress">' +
      lesson
        .map(
          (s, k) =>
            '<button data-step="' +
            k +
            '" class="' +
            (k <= i ? 'done' : '') +
            '" title="' +
            s.title +
            '"></button>',
        )
        .join('') +
      '</div>' +
      '<h2>' +
      l.title +
      '</h2><p>' +
      l.body +
      '</p><button id="activity" class="secondary full">' +
      l.action +
      '</button>' +
      '<p class="callout">' +
      l.prompt +
      '</p><div class="butrow"><button id="back" class="secondary"><i data-icon="ArrowLeft"></i>Back</button><button class="primary" id="next">' +
      (i === lesson.length - 1 ? 'Challenge' : 'Next step') +
      '<i data-icon="ArrowRight"></i></button></div>';
    hydrate($('lesson'));
    all('[data-step]').forEach((b) => (b.onclick = () => goStep(+b.dataset.step)));
    $('back').disabled = i === 0;
    if (!graphics && [1, 3].includes(i)) $('activity').hidden = true;
    if (!graphics && i === 3) {
      $('lesson').querySelector('.callout').textContent =
        'Which rock units meet the erosion surface? Switch to Map and trace the bands.';
    }
    $('back').onclick = () => goStep(i - 1);
    $('next').onclick = () => (i === lesson.length - 1 ? setMode('quiz') : goStep(i + 1, true));
    let side = -1;
    $('activity').onclick = () => {
      stop();
      state.time = l.t;
      if (i === 0 || i === 2) {
        state.time = l.t - 0.25;
        play(false, l.t);
        return;
      }
      if (i === 1 || i === 3) {
        setView('block');
        if (i === 1) {
          state.labels = !state.labels;
          $('activity').textContent = state.labels ? 'Hide labels' : l.action;
        } else {
          state.cover = !state.cover;
          $('activity').textContent = state.cover ? l.action : 'Restore landscape';
        }
      }
      if (i === 4) {
        if (view !== 'map') setView('map');
        pick(side * 1.77, -side * 1.77);
        side *= -1;
        $('activity').textContent = side > 0 ? 'Sample SE limb' : l.action;
      }
      if (i === 5) {
        state.sign *= -1;
        $('activity').textContent = state.sign < 0 ? 'Return to anticline' : l.action;
        setView('block');
        state.clipOn = true;
        orientCut();
        $('sectionMenu').open = false;
      }
      sync();
      refresh();
    };
    refresh();
    if (left) play(false, l.t);
    $('panelBody').scrollTop = 0;
  }
  function randomFold(level) {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    return {
      sign: Math.random() < 0.5 ? 1 : -1,
      axis: 45 * Math.floor(Math.random() * 8),
      plunge: Math.random() < 0.3 ? 0 : pick([8, 12, 16, 20]),
      amp: Math.round((1.2 + Math.random() * 1.3) * 10) / 10,
      wavelength: 10 + Math.floor(Math.random() * 8),
      tiltDip: level === 'easy' ? 0 : pick([3, 5, 8]),
      tiltAz: 45 * Math.floor(Math.random() * 8),
      relief: level === 'hard' ? pick([0.8, 1.2, 1.6]) : 0,
    };
  }

  // Reject cases whose answer would be ambiguous for a student:
  //  - effective plunge of only 1-4 degrees (hard to see)
  //  - plunge direction close to the boundary between two 45-degree answer options
  function isAmbiguous(h) {
    if (h.plunge >= 1 && h.plunge < 4) return true;
    if (h.plunge >= 4) {
      const r = ((h.trend % 45) + 45) % 45;
      if (Math.abs(r - 22.5) < 6) return true;
    }
    return false;
  }

  const score = { right: 0, total: 0 };
  const hints = [
    'Read the layer key from bottom to top. Are rocks in the core older or younger than the rocks on either limb?',
    'Measure both limbs. The beds dip away from the hinge in a simple upright anticline and towards it in a syncline.',
    'Follow the hinge along its trend. In a plunging anticline on flat ground, the nose points down plunge. In a syncline, the nose points up plunge.',
    'Use the section controls to look across the fold and then along its axis. Check for changes in hinge elevation, especially on uneven ground.',
  ];
  $('qPlunge').innerHTML =
    '<option value="">Select a direction</option><option value="none">Horizontal hinge</option>' +
    [0, 45, 90, 135, 180, 225, 270, 315]
      .map((a) => '<option value="' + a + '">Towards ' + compass(a) + '</option>')
      .join('');
  function newQuiz() {
    stop();
    resetPanels();
    let c, h;
    do {
      c = randomFold($('qLevel').value);
      h = hingeLine(parameters(c));
    } while (isAmbiguous(h) || (h.plunge > 0.01 && h.plunge < 1));
    quiz = { sign: c.sign, h, hint: 0 };
    Object.assign(state, defaults(), c, { clipOn: false, secAz: 90, cover: false, symbols: false });
    $('qResult').hidden = true;
    $('qType').value = $('qPlunge').value = '';
    $('quizBody').hidden = false;
    $('qCheck').disabled = true;
    $('score').textContent = score.total
      ? score.right + ' / ' + score.total + ' correct'
      : 'Interpretation exercise';
    sync();
    setView('map');
    block.view();
    refresh();
  }
  $('newQuiz').onclick = $('qLevel').onchange = newQuiz;
  $('qHint').onclick = () => {
    $('qResult').hidden = false;
    $('qResult').textContent = hints[quiz.hint++ % hints.length];
  };
  $('qType').onchange = $('qPlunge').onchange = () =>
    ($('qCheck').disabled = !$('qType').value || !$('qPlunge').value);
  $('qCheck').onclick = () => {
    if (!quiz) return;
    const { sign, h } = quiz;
    const direction = h.plunge < 1 ? 'none' : String((Math.round(h.trend / 45) * 45) % 360);
    const typeOK = +$('qType').value === sign,
      dirOK = $('qPlunge').value === direction;
    const pass = typeOK && dirOK;
    score.total++;
    if (pass) score.right++;
    $('score').textContent = score.right + ' / ' + score.total + ' correct';
    $('qResult').hidden = false;
    $('qResult').innerHTML =
      '<strong>' +
      (pass
        ? 'Correct'
        : typeOK
          ? 'Right fold, check the plunge'
          : dirOK
            ? 'Right plunge, check the fold'
            : 'Review the evidence') +
      '</strong><br>' +
      (sign > 0
        ? 'Anticline. Look for older beds in the core and outward dips across the arch.'
        : 'Syncline. Look for younger beds in the core and inward dips across the trough.') +
      '<br>' +
      (direction === 'none'
        ? 'The hinge is horizontal.'
        : 'The hinge plunges ' + Math.round(h.plunge) + '° towards ' + compass(h.trend) + '.') +
      (state.tiltDip ? ' This includes the regional tilt.' : '') +
      '<br>Inspect the section across the axis to check your answer.';
    $('quizBody').hidden = true;
    quiz = null;
    setSection(state.axis + 90, 0);
    sync();
    setView('section');
    $('panelBody').scrollTop = 0;
  };
  function setMode(next) {
    if (next === mode) return;
    stop();
    resetPanels();
    if (mode === 'explore') saved = structuredClone(state);
    mode = next;
    quiz = null;
    document.body.dataset.mode = mode;
    all('nav button').forEach((b) => {
      pressed(b, b.dataset.mode === mode);
      $(b.dataset.mode).hidden = b.dataset.mode !== mode;
    });
    $('panelTitle').textContent = { lesson: 'Guided lesson', explore: 'Model controls', quiz: 'Challenge' }[
      mode
    ];
    $('panelHead').firstElementChild.replaceWith(
      icon({ lesson: 'BookOpen', explore: 'SlidersHorizontal', quiz: 'Trophy' }[mode]),
    );
    $('history').hidden = mode === 'quiz';
    if (mode === 'explore') {
      Object.assign(state, saved);
      saved = null;
      sync();
      setView('block');
      block.view();
      refresh();
    }
    if (mode === 'lesson') goStep(0);
    if (mode === 'quiz') newQuiz();
  }
  all('nav button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

  function focusMode(on) {
    document.body.classList.toggle('focus', on);
    $('expand').replaceChildren(icon(on ? 'Minimize' : 'Maximize'));
    $('expand').title = on ? 'Show controls' : 'Focus on model';
    $('expand').setAttribute('aria-label', $('expand').title);
  }
  $('expand').onclick = () => focusMode(!document.body.classList.contains('focus'));
  function presentation(on) {
    document.body.classList.toggle('present', on);
    focusMode(on && mode === 'explore');
    $('present').querySelector('span').textContent = on ? 'Exit presentation' : 'Present';
    $('present').title = on ? 'Exit presentation' : 'Present';
    if (on) {
      window.scrollTo(0, 0);
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  $('present').onclick = () => presentation(!document.body.classList.contains('present'));
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.classList.contains('present')) presentation(false);
  });
  document.addEventListener('keydown', (e) => {
    if (
      !document.body.classList.contains('inStudio') ||
      document.querySelector('dialog[open]') ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target.matches('input,textarea,select')
    )
      return;
    if (e.key === 'Escape') {
      if (document.body.classList.contains('present')) presentation(false);
      else if (document.body.classList.contains('focus')) focusMode(false);
      else setTool('orbit');
    }
    if (mode === 'lesson' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      const step = currentStep + (e.key === 'ArrowRight' ? 1 : -1);
      if (step >= 0 && step < lesson.length) goStep(step, true);
    }
    if (mode !== 'quiz' && e.code === 'Space' && !e.target.matches('button')) {
      e.preventDefault();
      play();
    }
  });
  const shareKeys = ['site', 'sign', 'time', ...defs.map((d) => d[0])];
  function loadHash(hash = location.hash.slice(1)) {
    const q = new URLSearchParams(hash);
    const site = q.get('site') === '1' ? 1 : 0;
    Object.assign(state, defaults(site));
    for (const [k, , min, max] of [...defs, ['time', '', 0, 1], ['sign', '', -1, 1]]) {
      if (!q.has(k)) continue;
      const val = parseFloat(q.get(k));
      if (Number.isFinite(val)) state[k] = clamp(val, min, max);
    }
    state.sign = state.sign < 0 ? -1 : 1;
    for (const k of Object.values(toggles)) if (q.has(k)) state[k] = q.get(k) === '1';
    if (q.has('vis') && /^[01]{12}$/.test(q.get('vis')))
      state.vis = q
        .get('vis')
        .split('')
        .map((s) => s === '1');
    const wanted = ['block', 'map', 'section'].includes(q.get('view')) ? q.get('view') : 'block';
    sync();
    setView(wanted);
    if (state.clipOn) orientCut();
    refresh();
  }
  function encodeModel() {
    const q = new URLSearchParams();
    for (const k of shareKeys) q.set(k, state[k]);
    for (const k of Object.values(toggles)) q.set(k, state[k] ? 1 : 0);
    q.set('view', view);
    q.set('vis', state.vis.map((v) => (v ? 1 : 0)).join(''));
    return q.toString();
  }
  async function share() {
    const url = location.href.split('#')[0] + '#' + encodeModel();
    try {
      await navigator.clipboard.writeText(url);
      closeModal();
      toast('Model link copied');
    } catch {
      $('copyBox').hidden = false;
      $('copyBox').value = url;
      $('copyBox').select();
    }
  }
  $('help').onclick = () => {
    const online = location.protocol.startsWith('http');
    modal(
      'GeoFold field guide',
      '<h3>Teach with the model</h3><p>Select the model name to compare Abakaliki and Afikpo. Play the history or select a stage. In Guided lesson, use the left and right arrows to move between steps. Present enlarges the workspace.</p>' +
        '<h3>Rebuild an anticline</h3><p>Choose Rebuild an anticline in Explore. Play the build or choose a step. Move A or B along the dotted traverse, change the dip, then compare the section with the outcrops on the terrain.</p>' +
        '<h3>Take a fold apart</h3><p>In Explore, open Dissect fold. Pull the twelve beds apart with Separation and isolate a layer. Switch to Fold structure to compare the limbs and hinge. Save image captures your current view.</p>' +
        '<h3>Read a map in 3D</h3><p>Try Map to 3D with the example valley, a GeoJSON file, a TIFF or an image. For a scan, mark spot heights and match colours to the legend. Only use contour colours when each elevation has a distinct colour. Save the view before closing. Imported maps stay on your device.</p>' +
        '<h3>Lab assistant</h3><p>Choose Assistant and pick a model. Switch models to keep the same prompt and fold. ChatGPT lets you copy a prompt to your own account and paste a suggested edit back for review. A connected model can also answer questions here. Use offline commands for simple edits without an account.</p>' +
        '<h3>Collect evidence</h3><p>Use the ruler on the upper surface for strike and dip. The pin adds a label and saves a note. To draw a section, choose Map, select the knife and drag across the beds. Open Section to inspect A–B.</p>' +
        '<h3>Reading the geology</h3><p>These are simplified upright folds with synthetic terrain and generic units A–L, oldest to youngest. Coordinates and distances use model units. Trends run clockwise from north. The timeline illustrates relative stages in a simplified sequence. The river and land cover appear in the final stage.</p>' +
        (online
          ? '<h3>Take the demo with you</h3><p>The offline edition runs as a single HTML file in a modern WebGL browser. Model links require access to this deployment and exclude field notes.</p>' +
            '<div class="butrow"><a class="secondary" href="./GeoFold.html" download><i data-icon="Download"></i>Offline demo</a><a class="secondary" href="./GeoFold-source.zip" download><i data-icon="FolderDown"></i>Source code</a></div>' +
            (mode === 'explore'
              ? '<div class="butrow"><button id="share" class="primary"><i data-icon="Share2"></i>Copy model link</button></div><input id="copyBox" type="text" readonly hidden>'
              : '')
          : '<p class="callout">Offline edition. Keep this file and open it in a browser to run the demo without a connection.</p>'),
    );
    if ($('share')) $('share').onclick = share;
  };
  document.body.dataset.mode = 'explore';
  loadHash('');

  function studio(kind, initial) {
    stop();
    if (!graphics) return toast('Enable WebGL to open this 3D workspace.');
    openStudio(kind, state, initial);
  }
  $('rebuild').onclick = () => {
    location.hash = '/rebuild';
  };
  $('dissect').onclick = () => studio('beds');
  $('to3d').onclick = () => studio('map');

  let undoPoint;
  function applyProposal(changes) {
    const { layer, part, view: target, fold, stage, ...values } = changes;
    const oldView = view;
    const before = { view: oldView };
    for (const [key, value] of Object.entries(values)) {
      before[key] = state[key];
      state[key] = value === 'on' ? true : value === 'off' ? false : value;
    }
    if (fold) {
      before.sign = state.sign;
      state.sign = fold === 'anticline' ? 1 : -1;
    }
    if (stage) {
      before.time = state.time;
      state.time = phases.findIndex((name) => name.toLowerCase() === stage) / 4;
    }
    if ('secAz' in values && !('secOff' in values)) before.secOff = state.secOff;
    undoPoint = before;
    sync();
    setView(['map', 'section', 'block'].includes(target) ? target : oldView);
    if (state.clipOn) orientCut();
    refresh();
    if (target === 'layers' || target === 'structure') {
      studio('beds', { layer, part, structure: target === 'structure' });
    } else if (target === 'import') studio('map');
    else toast('Edit applied. Open Assistant to undo.');
  }
  function undoProposal() {
    const { view: previous, ...values } = undoPoint;
    undoPoint = null;
    Object.assign(state, values);
    sync();
    setView(previous);
    refresh();
    toast('Restored the previous settings.');
  }
  $('geoGPT').onclick = () =>
    geoGPT({
      state,
      getView: () => view,
      modal,
      close: closeModal,
      apply: applyProposal,
      undo: undoProposal,
      canUndo: Boolean(undoPoint),
    });

  return {
    enter(hash, assistant, builder) {
      document.querySelector('dialog.rebuild[open]')?.close();
      if (builder) {
        stop();
        const route = location.hash;
        const workspace = openStudio('rebuild', state, builder);
        workspace.addEventListener('close', () => {
          if (location.hash === route) {
            history.replaceState(null, '', location.pathname + location.search + '#/studio');
            document.title = '3D Studio · GeoFold';
          }
        });
      }
      if (hash || assistant) setMode('explore');
      if (hash) {
        undoPoint = null;
        loadHash(hash);
      }
      block.resize();
      layout2D();
      if (assistant) $('geoGPT').click();
    },
    leave() {
      stop();
      if (document.body.classList.contains('present')) presentation(false);
      if (document.body.classList.contains('focus')) focusMode(false);
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      return mode === 'explore' ? encodeModel() : null;
    },
  };
}
