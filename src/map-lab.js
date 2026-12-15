import { classes, vectors, exampleMap, thin } from './cartography.js';
import { buildMap, readImage, readTiff } from './map-model.js';
import { hydrate, icon } from './icons.js';

export function openMap(ui) {
  const { $, controls, modal } = ui;
  controls.innerHTML = `<input hidden id="mapFile" type="file" accept="image/*,.tif,.tiff,.geojson,.json">
 <button class="primary full" id="chooseMap"><i data-icon="Upload"></i>Import a map</button>
 <p class="small">Drop a map image, GeoTIFF or GeoJSON here. Files stay on this device.</p>
 <button id="example" class="secondary full">Load example valley</button>
 <p role="alert" class="small" id="mapError" hidden></p>
 <div class="mapGroup">
 <h3>Terrain</h3>
 <select aria-label="Elevation source" id="heightSource"></select>
 <p id="quality" class="small"></p>
 <label id="reliefRow" class="row">Relief scale<output id="displayZ"></output><input type="range" min="0" max="10" step=".25" value="5" aria-label="Relief scale" id="zScale"></label>
 </div>
 <div class="mapGroup" id="rasterEdit" hidden>
 <h3>Interpret the map</h3>
 <p class="small">Choose a feature and click its location or colour below. For contours that share a colour, use spot heights instead.</p>
 <select id="pickType" aria-label="Feature class">
  <option value="spot">Spot height</option><option value="contour">Contour colour</option>
  <option value="water">Water</option><option value="forest">Vegetation</option>
  <option value="building">Building footprint</option><option value="road">Road</option>
  <option value="geology">Geological unit</option><option value="fault">Fault / contact</option>
 </select>
 <label class="inlineNumber" id="valueLabel"><span>Elevation</span><input id="heightValue" type="number" value="100" step="any"></label>
 <label class="row" id="toleranceRow" hidden>Colour tolerance<output id="tolVal">32</output><input aria-label="Colour tolerance" id="tolerance" type="range" value="32" min="1" max="130"></label>
 <canvas id="inputPreview" aria-label="Source map for selecting heights and legend colours"></canvas>
 <div id="edits"></div>
 <button id="suggest" class="secondary full">Suggest water &amp; vegetation</button>
 <p class="small" id="matchStatus"></p>
 <button id="loadDEM" class="secondary full">Add aligned elevation TIFF</button>
 <input hidden id="demInput" type="file" accept=".tif,.tiff">
 </div>
 <div class="mapGroup" id="vectorInfo"><h3>Mapped features</h3><div id="features"></div><p id="featureInfo" class="small"></p></div>`;
  hydrate(controls);
  let model,
    source = 'flat',
    hidden = new Set(),
    actions = [],
    sequence = 0;
  const error = (message) => {
    $('mapError').hidden = !message;
    $('mapError').textContent = message;
  };
  function refresh(reset = false) {
    const scale = +$('zScale').value;
    $('displayZ').textContent = scale + ' u';
    $('zScale').style.setProperty('--v', scale * 10 + '%');
    $('reliefRow').hidden = source === 'flat';
    const { field, matched } = buildMap(ui, model, { source, scale, hidden, reset });
    $('labTag').textContent =
      (model.layer ? 'Raster' : 'Vector') +
      ' · ' +
      {
        points: 'Interpolated relief',
        flat: 'Flat base',
        grey: 'Illustrative relief',
        dem: 'Elevation raster',
      }[source];
    $('quality').textContent =
      source === 'flat'
        ? 'No elevation applied. Surfaces keep their original map colours.'
        : source === 'grey'
          ? 'Brightness controls relative height. This is an illustration, not measured terrain.'
          : (source === 'points'
              ? model.samples.length + ' elevation samples · inverse-distance interpolation. '
              : 'Single band interpreted as elevation. ' +
                (model.dem.missing ? 'NoData filled at minimum. ' : '')) +
            'Range ' +
            field.low.toFixed(1) +
            ' to ' +
            field.high.toFixed(1) +
            ' in source units. Relief is scaled for display.';
    $('matchStatus').textContent =
      model.layer && model.keys.length
        ? matched + ' grid cells marked by colour. Review each match against the map legend.'
        : '';
    $('labFoot').textContent = model.layer
      ? model.keys.length
        ? 'Colour matches are estimates. Building heights are illustrative.'
        : 'The original map is draped on the surface. Add elevations or choose colours to give features depth.'
      : 'Click the terrain to sample a point. Faults and contacts follow the surface. The base below it represents unknown geology.';
  }
  function sources() {
    const names = {
      flat: 'Flat surface',
      points: 'Mapped elevations',
      dem: 'Elevation raster',
      grey: 'Brightness as height',
    };
    const available = ['flat'];
    if (model.samples.length) available.push('points');
    if (model.dem) available.push('dem');
    if (model.grey && !model.dem) available.push('grey');
    if (!available.includes(source)) source = model.dem ? 'dem' : 'flat';
    $('heightSource').replaceChildren(...available.map((k) => new Option(names[k], k)));
    $('heightSource').value = source;
  }
  function legend() {
    $('vectorInfo').hidden = !!model.layer;
    $('features').replaceChildren();
    if (model.layer) return;
    for (const [kind, [label, colour]] of Object.entries(classes)) {
      const list = model.features.filter((f) => f.kind === kind);
      if (!list.length) continue;
      const row = document.createElement('button');
      row.innerHTML =
        '<span class="sw" style="background:' +
        colour +
        '"></span>' +
        label +
        '<small>' +
        list.length +
        '</small>';
      row.append(icon('Eye'));
      row.setAttribute('aria-pressed', 'true');
      row.onclick = () => {
        if (hidden.has(kind)) hidden.delete(kind);
        else hidden.add(kind);
        row.setAttribute('aria-pressed', !hidden.has(kind));
        row.lastChild.replaceWith(icon(hidden.has(kind) ? 'EyeOff' : 'Eye'));
        refresh();
      };
      $('features').append(row);
      if (kind === 'geology') {
        const units = new Map(list.map((f) => [f.name, f.colour]));
        const names = document.createElement('div');
        names.className = 'unitNames';
        for (const [name, colour] of Array.from(units).slice(0, 12)) {
          const text = document.createElement('span'),
            swatch = document.createElement('i');
          swatch.className = 'sw';
          swatch.style.background = colour;
          text.append(swatch, name);
          names.append(text);
        }
        if (units.size > 12)
          names.append('And ' + (units.size - 12) + ' more. Click the map to identify a unit.');
        $('features').append(names);
      }
    }
    const named = model.features
      .filter((f) => f.kind === 'fault')
      .slice(0, 6)
      .map((f) => f.name);
    $('featureInfo').textContent =
      (named.length ? named.join(' · ') + '. ' : '') +
      (model.geographic
        ? 'Local projection from longitude and latitude. '
        : 'Local planar coordinates assumed in metres. ') +
      'Building heights come from attributes, with 8 m for missing values. Tall buildings are capped for display. Trees are schematic.';
  }
  function marked() {
    const c = $('inputPreview'),
      ctx = c.getContext('2d');
    c.width = model.layer.width;
    c.height = model.layer.height;
    ctx.drawImage(model.layer, 0, 0);
    $('edits').replaceChildren();
    const samples = [],
      keys = [];
    for (const action of actions) {
      const { kind, value, rgb, u, v } = action;
      if (kind === 'spot') samples.push([u, v, value]);
      else if (kind === 'contour') samples.push(...action.points);
      else keys.push(action);
      if (u != null) {
        const r = Math.max(2, c.width * 0.012);
        ctx.beginPath();
        ctx.arc(u * c.width, v * c.height, r, 0, Math.PI * 2);
        ctx.strokeStyle = 'white';
        ctx.lineWidth = r * 0.54;
        ctx.stroke();
        ctx.strokeStyle = '#103344';
        ctx.lineWidth = r * 0.26;
        ctx.stroke();
      }
      const row = document.createElement('button');
      const name = kind === 'spot' ? 'Spot' : classes[kind][0];
      row.innerHTML = '<span class="sw" style="background:rgb(' + rgb.join(',') + ')"></span>';
      row.append(
        name +
          (kind === 'spot' || kind === 'contour'
            ? ' · ' + value
            : kind === 'building'
              ? ' · ' + value + ' u'
              : '') +
          (action.guess ? ' ?' : ''),
        icon('X'),
      );
      row.title = 'Remove this interpretation';
      row.onclick = () => {
        actions.splice(actions.indexOf(action), 1);
        marked();
        refresh();
      };
      $('edits').append(row);
    }
    model.samples = thin(samples);
    model.keys = keys;
    sources();
  }
  function show(data, name) {
    hidden = new Set();
    actions = [];
    model = data;
    source = model.dem ? 'dem' : model.samples.length ? 'points' : 'flat';
    $('labName').textContent = name;
    $('rasterEdit').hidden = !model.layer;
    $('example').hidden = !!model.demo;
    $('zScale').value = 5;
    error('');
    sources();
    legend();
    if (model.layer) marked();
    refresh(true);
  }
  function example() {
    sequence++;
    show({ ...exampleMap(), demo: true }, 'Example valley');
  }
  async function load(file, demOnly = false) {
    if (!file) return;
    const ticket = ++sequence;
    try {
      if (file.size > 40 * 1024 * 1024) throw Error('Crop this file to 40 MB or less.');
      const isTiff = /\.tiff?$/i.test(file.name);
      const data = isTiff
        ? await readTiff(file)
        : /\.(geo)?json$/i.test(file.name)
          ? vectors(JSON.parse(await file.text()))
          : await readImage(file);
      if (!modal.open || ticket !== sequence) return;
      if (demOnly) {
        if (!data.dem) throw Error('Select a single-band elevation TIFF.');
        if (Math.abs(data.aspect / model.aspect - 1) > 0.025)
          throw Error('Use a TIFF cropped to the same extent and aspect ratio as this map.');
        model.dem = data.dem;
        source = 'dem';
        error('');
        sources();
        refresh();
        return;
      }
      show(data, file.name);
    } catch (e) {
      if (ticket === sequence) error('Could not load this map. ' + e.message);
    }
  }
  $('example').onclick = example;
  for (const [button, input] of [
    ['chooseMap', 'mapFile'],
    ['loadDEM', 'demInput'],
  ]) {
    $(button).onclick = () => $(input).click();
    $(input).onchange = (e) => {
      load(e.target.files[0], input === 'demInput');
      e.target.value = '';
    };
  }
  modal.ondragover = (e) => e.preventDefault();
  modal.ondrop = (e) => {
    e.preventDefault();
    load(e.dataTransfer.files[0]);
  };
  $('heightSource').onchange = (e) => {
    source = e.target.value;
    refresh();
  };
  $('zScale').oninput = () => refresh();
  $('pickType').onchange = () => {
    const kind = $('pickType').value;
    $('valueLabel').hidden = !['spot', 'contour', 'building'].includes(kind);
    $('valueLabel').querySelector('span').textContent =
      kind === 'building' ? 'Height (model units)' : 'Elevation';
    $('heightValue').value = kind === 'building' ? 0.6 : 100;
    $('toleranceRow').hidden = kind === 'spot';
  };
  $('tolerance').oninput = () => {
    $('tolVal').textContent = $('tolerance').value;
    $('tolerance').style.setProperty('--v', +$('tolerance').value / 1.3 + '%');
  };
  $('tolerance').oninput();
  function add(action) {
    if (actions.length >= 40) {
      error('Remove a mark before adding another.');
      return;
    }
    actions.push(action);
    error('');
    if (['spot', 'contour'].includes(action.kind)) source = 'points';
    marked();
    refresh();
  }
  $('inputPreview').onclick = (e) => {
    const r = e.target.getBoundingClientRect(),
      u = (e.clientX - r.left) / r.width,
      v = (e.clientY - r.top) / r.height;
    const { layer } = model;
    const ctx = layer.getContext('2d');
    const rgb = Array.from(
      ctx.getImageData(Math.floor(u * layer.width), Math.floor(v * layer.height), 1, 1).data.slice(0, 3),
    );
    const kind = $('pickType').value,
      value = $('heightValue').valueAsNumber,
      tolerance = +$('tolerance').value;
    if (
      ['spot', 'contour', 'building'].includes(kind) &&
      (!Number.isFinite(value) || Math.abs(value) > 100000)
    )
      return error('Enter a valid numeric value.');
    if (kind === 'building' && (value < 0.01 || value > 8))
      return error('Use a building height between 0.01 and 8 model units.');
    const action = { kind, rgb, u, v, value, tolerance, height: value };
    if (kind === 'contour') {
      const points = [],
        img = ctx.getImageData(0, 0, layer.width, layer.height).data;
      for (let j = 0; j < layer.height; j += 2)
        for (let i = 0; i < layer.width; i += 2) {
          const k = (j * layer.width + i) * 4;
          if (
            (rgb[0] - img[k]) ** 2 + (rgb[1] - img[k + 1]) ** 2 + (rgb[2] - img[k + 2]) ** 2 <=
            tolerance ** 2
          )
            points.push([i / layer.width, j / layer.height, value]);
        }
      action.points = points.length ? thin(points, 80) : [[u, v, value]];
    }
    add(action);
  };
  $('suggest').onclick = () => {
    const c = model.layer,
      data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const hits = { forest: new Map(), water: new Map() };
    for (let i = 0; i < data.length; i += 12) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const kind = b > r + 35 && b > g + 6 ? 'water' : g > r + 18 && g > b + 12 ? 'forest' : null;
      if (!kind) continue;
      const key = [r, g, b].map((v) => Math.floor(v / 16) * 16 + 8).join(',');
      hits[kind].set(key, (hits[kind].get(key) || 0) + 1);
    }
    let added = false;
    for (const kind of ['water', 'forest']) {
      const top = [...hits[kind]].sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] > data.length / 12000 && !model.keys.some((k) => k.kind === kind)) {
        add({ kind, rgb: top[0].split(',').map(Number), tolerance: 45, guess: true });
        added = true;
      }
    }
    if (!added) error('No new colour candidates. Mark the features using the map legend.');
  };
  example();
}
