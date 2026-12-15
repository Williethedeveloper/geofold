// Both the browser and the server validate this small vocabulary. Neither runs generated code.
export const fields = {
  fold: ['anticline', 'syncline'],
  amp: [0.3, 3, 0.1],
  wavelength: [8, 24, 0.5],
  axis: [0, 355, 5],
  plunge: [0, 25, 1],
  relief: [0, 2, 0.1],
  tiltDip: [0, 20, 1],
  tiltAz: [0, 355, 5],
  secAz: [0, 359, 1],
  secOff: [-14, 14, 0.25],
  cover: ['on', 'off'],
  labels: ['on', 'off'],
  clipOn: ['on', 'off'],
  symbols: ['on', 'off'],
  inset: ['on', 'off'],
  stage: ['deposition', 'burial', 'folding', 'uplift', 'erosion'],
  view: ['block', 'map', 'section', 'layers', 'structure', 'import'],
  layer: 'ABCDEFGHIJKL'.split(''),
  part: ['left', 'hinge', 'right'],
};
const names = {
  fold: 'Fold type',
  amp: 'Amplitude',
  wavelength: 'Wavelength',
  axis: 'Axis trend',
  plunge: 'Plunge',
  relief: 'Relief',
  tiltDip: 'Regional tilt',
  tiltAz: 'Tilt direction',
  secAz: 'Section direction',
  secOff: 'Section offset',
  cover: 'Landscape cover',
  labels: 'Structure labels',
  clipOn: 'Cut block',
  symbols: 'Map symbols',
  inset: 'Map inset',
  stage: 'Geological stage',
  view: 'View',
  layer: 'Isolate unit',
  part: 'Isolate structure',
};
export const instructions =
  'You are helping a student edit a GeoFold classroom model. Only propose supported changes to the current model. Return a JSON object with "explanation" (short plain English rationale) and "changes" (array of {"key":"...","value":"..."}). All values are strings. No Markdown. Do not claim a change is applied. Return empty changes with an explanation for unrelated or unsupported requests. Never invent measurements. Interpret left and right limbs in the fold structure view. A layer implies the layers view, a part implies structure. Use bearings clockwise from north. Numeric arrays specify min, max and step. Other arrays are the only allowed values. Fields ' +
  JSON.stringify(names) +
  ' with values ' +
  JSON.stringify(fields);
export function contextOf(s, view) {
  const context = {
    view,
    fold: s.sign === 1 ? 'anticline' : 'syncline',
    stage: fields.stage[Math.round(s.time * 4)],
  };
  for (const key of Object.keys(fields))
    if (Object.hasOwn(s, key)) context[key] = typeof s[key] === 'boolean' ? (s[key] ? 'on' : 'off') : s[key];
  return context;
}
export function validatePlan(result) {
  if (
    !result ||
    !Array.isArray(result.changes) ||
    result.changes.length > 22 ||
    typeof result.explanation !== 'string'
  )
    throw Error('Invalid proposal. Try a simpler request.');
  const changes = {};
  for (const item of result.changes) {
    if (
      !item ||
      typeof item.key !== 'string' ||
      !Object.hasOwn(fields, item.key) ||
      Object.hasOwn(changes, item.key) ||
      !['number', 'string'].includes(typeof item.value)
    )
      throw Error('Unsupported or repeated control.');
    const { key } = item,
      options = fields[key];
    const value = String(item.value).trim();
    if (typeof options[0] === 'number') {
      const [lo, hi, step] = options,
        n = Number(value);
      if (
        !value ||
        !Number.isFinite(n) ||
        n < lo ||
        n > hi ||
        Math.abs(n / step - Math.round(n / step)) > 1e-6
      )
        throw Error(names[key] + ' must be between ' + lo + ' and ' + hi + ' in steps of ' + step + '.');
      changes[key] = n;
    } else {
      const v = key === 'layer' ? value.toUpperCase() : value.toLowerCase();
      if (!options.includes(v)) throw Error('Unknown value for ' + names[key] + '.');
      changes[key] = v;
    }
  }
  if (changes.layer && changes.part) throw Error('Choose a rock unit or a fold part for this step.');
  if (changes.layer) changes.view = 'layers';
  if (changes.part) changes.view = 'structure';
  if (changes.secOff !== undefined) {
    const az = ((changes.secAz ?? 90) * Math.PI) / 180;
    if (
      changes.secAz !== undefined &&
      Math.abs(changes.secOff) > 10 * (Math.abs(Math.cos(az)) + Math.abs(Math.sin(az))) - 0.5
    )
      throw Error('That section misses the block. Reduce the offset.');
  }
  return { explanation: result.explanation.trim().slice(0, 500), changes };
}
export function localPlan(text) {
  const t = text.trim().toLowerCase(),
    changes = {};
  if (/\b(syncline|synclinal)\b/.test(t)) changes.fold = 'syncline';
  else if (/\b(anticline|anticlinal)\b/.test(t)) changes.fold = 'anticline';
  for (const [key, word] of Object.entries({
    amp: 'amplitude',
    plunge: 'plunge',
    wavelength: 'wavelength',
    axis: 'axis(?: trend)?',
    relief: 'relief',
    tiltDip: '(?:regional )?tilt',
    tiltAz: 'tilt direction',
    secAz: 'section direction',
    secOff: '(?:section )?offset',
  })) {
    const n =
      t.match(new RegExp('\\b' + word + '(?: (?:of|to|is|at))?\\s*[:=]?\\s*(-?\\d*\\.?\\d+)')) ||
      t.match(new RegExp('(-?\\d*\\.?\\d+)\\s*(?:°|degrees?)?\\s*' + word + '\\b'));
    if (n) changes[key] = n[1];
  }
  if (/\bflat (ground|terrain|surface)\b/.test(t)) changes.relief = 0;
  if (/\b(non.?plunging|horizontal hinge)\b/.test(t)) changes.plunge = 0;
  const bearing = t.match(
    /\b(?:towards?|axis|trend|plunging)\s+(n|ne|e|se|s|sw|w|nw|north|northeast|east|southeast|south|southwest|west|northwest)\b/,
  );
  const angle = t.match(/\bplunging(?:\s+(?:towards?\s+)?[a-z]+)?\s+(?:at\s+)?(\d+(?:\.\d+)?)/);
  if (angle) changes.plunge = angle[1];
  if (bearing)
    changes.axis =
      ('n ne e se s sw w nw north northeast east southeast south southwest west northwest'
        .split(' ')
        .indexOf(bearing[1]) %
        8) *
      45;
  for (const [key, word] of Object.entries({
    cover: '(?:landscape )?cover',
    labels: '(?:structure )?labels',
    symbols: '(?:strike and dip )?symbols',
    inset: '(?:map )?inset',
  })) {
    if (new RegExp('\\b' + word + '\\b').test(t))
      changes[key] = new RegExp(
        '(?:hide|remove|disable|without|turn off) (?:the )?' + word + '|' + word + ' off',
      ).test(t)
        ? 'off'
        : 'on';
  }
  if (/reveal (?:the )?(?:outcrops|bedrock)/.test(t)) changes.cover = 'off';
  if (/\b(cut|slice|cutaway)\b/.test(t)) {
    changes.clipOn = /remove|disable|no cut/.test(t) ? 'off' : 'on';
    changes.view = 'block';
  }
  if (/\b(section|cross.section)\b/.test(t) && !changes.clipOn) changes.view = 'section';
  else if (/\bmap\b/.test(t) && !t.includes('inset'))
    changes.view = /import|convert|load|3d/.test(t) ? 'import' : 'map';
  else if (/\b(3d|block|model)\b/.test(t)) changes.view = 'block';
  const stage = fields.stage.find((s) => t.includes(s));
  if (stage) changes.stage = stage;
  if (/\blayers|dissect|explode/.test(t)) changes.view = 'layers';
  const layer = t.match(/\b(?:layer|unit|bed)\s+([a-l])\b/);
  if (layer) changes.layer = layer[1];
  const part = t.match(/\b(left|right) limb\b|\bhinge(?: zone)?\b/);
  if (part && !t.includes('horizontal hinge')) changes.part = part[1] || 'hinge';
  if (t.includes('fold structure')) changes.view = 'structure';
  return {
    changes: Object.entries(changes).map(([key, value]) => ({ key, value: String(value) })),
    explanation: Object.keys(changes).length
      ? 'These controls matched your request. Check each value before applying.'
      : 'No supported changes found. Try “Set amplitude to 2 and plunge to 10°” or select a language model for more flexible requests.',
  };
}

export function review(result, context) {
  const proposal = validatePlan(result);
  if ('secOff' in proposal.changes || 'secAz' in proposal.changes) {
    const az = ((proposal.changes.secAz ?? context.secAz) * Math.PI) / 180;
    const limit = Math.floor((10 * (Math.abs(Math.sin(az)) + Math.abs(Math.cos(az))) - 0.5) * 4) / 4;
    if (Math.abs(proposal.changes.secOff) > limit)
      throw Error('Reduce the section offset to keep it inside the block.');
    // The slider clamps an existing offset after a rotation. Preview that change as well.
    if (!('secOff' in proposal.changes) && Math.abs(context.secOff) > limit)
      proposal.changes.secOff = Math.sign(context.secOff) * limit;
  }
  const rows = Object.entries(proposal.changes).map(([k, value]) => [names[k], context[k] ?? 'All', value]);
  return { ...proposal, rows };
}
