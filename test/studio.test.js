import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, BLOCK_DEPTH, S0, unitFromS } from '../src/geology.js';
import { interval, foldParts } from '../src/beds.js';
import { vectors, interpolate, sample, heightField, exampleMap, unitAt } from '../src/cartography.js';
import { contextOf, localPlan, validatePlan, review } from '../src/changes.js';
import { geoModels, gptModel, parseEdit, providerRequest, sharedPrompt } from '../src/models.js';
import { assistantAction } from '../src/assistant.js';
import geogpt, { runGeoGPT, parseRequest, readAnswer } from '../api/geogpt.js';

import * as THREE from 'three';
import { readModel, reconstruction } from '../src/reconstruction.js';
import { makeScene } from '../src/rebuild-scene.js';
import { sectionRenderer } from '../src/section-renderer.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b);
test('the restored column is contiguous with the specified thicknesses', () => {
  for (const offset of [-3, 0, 4.7]) {
    let top = offset - S0;
    UNITS.forEach(({ t }, i) => {
      const [a, b] = interval(i, offset);
      near(a, top);
      near(b - a, t);
      top = b;
    });
  }
});

test('visible intervals match the main block and fill it from base to ground', () => {
  for (const offset of [-7, -2, 0, 3, 8])
    for (const ground of [-4, 0, 1.5]) {
      let top = -BLOCK_DEPTH;
      UNITS.forEach((_, i) => {
        const [a, b] = interval(i, offset, ground);
        if (b <= a) return;
        near(a, top);
        assert.equal(unitFromS((a + b) / 2 - offset + S0), i);
        top = b;
      });
      near(top, ground);
    }
});

test('the two limbs and central hinge span one wavelength for both fold types', () => {
  for (const sign of [1, -1]) {
    const [a, h, b] = foldParts({ sign, axis: 45, wavelength: 17 });
    assert.deepEqual([a.name, h.name, b.name], ['NW limb', 'Hinge zone', 'SE limb']);
    near(a.max, h.min);
    near(h.max, b.min);
    near(b.max - a.min, 17);
    near(h.min, -h.max);
  }
});

test('GeoJSON imports terrain, feature classes, degrees, levels and feature colours', () => {
  const m = vectors({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { building: 'yes', 'building:levels': 3 },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [8, 6],
              [8.01, 6],
              [8, 6.01],
              [8, 6],
            ],
          ],
        },
      },
      {
        type: 'Feature',
        properties: { geology: 'sandstone', fill: '#ae9044' },
        geometry: { type: 'Point', coordinates: [8, 6, 141] },
      },
      {
        type: 'Feature',
        properties: { ele: 42 },
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            [
              [8, 6.005],
              [8.01, 6.005],
            ],
          ],
        },
      },
    ],
  });
  assert.equal(m.geographic, true);
  assert.ok(m.width > 1000 && m.width < 1300);
  assert.deepEqual(
    m.features.map((f) => f.kind),
    ['building', 'geology', 'contour'],
  );
  assert.equal(m.features[0].height, 9);
  assert.equal(m.features[1].colour, '#ae9044');
  assert.equal(m.samples[0][2], 141);
  assert.ok(m.samples.length > 3);
  assert.equal(m.samples.at(-1)[2], 42);
  assert.ok(m.features[0].paths[0][2][1] < m.features[0].paths[0][0][1]);
});

test('unit picking honours polygon holes and the order of overlapping units', () => {
  const square = (a, b) => [
    [a, a],
    [b, a],
    [b, b],
    [a, b],
    [a, a],
  ];
  const base = { kind: 'geology', type: 'Polygon', name: 'Shale', paths: [square(0, 1)] };
  const features = [base, { ...base, name: 'Sandstone', paths: [square(0.1, 0.9), square(0.4, 0.6)] }];
  assert.equal(unitAt(features, 0.2, 0.2), 'Sandstone');
  assert.equal(unitAt(features, 0.5, 0.5), 'Shale');
  assert.equal(unitAt(features, 1.1, 0.5), null);
});

test('the example includes natural, constructed and geological features', () => {
  const map = exampleMap();
  assert.equal(map.geographic, false);
  const kinds = new Set(map.features.map((f) => f.kind));
  for (const kind of ['water', 'forest', 'road', 'building', 'geology', 'fault', 'contour'])
    assert.ok(kinds.has(kind));
  const surface = heightField(map, 'points', 30);
  assert.ok(surface.high > surface.low);
});

test('a map without elevations stays flat, and invalid inputs are rejected', () => {
  const m = vectors({ type: 'Point', coordinates: [3, 5] });
  assert.equal(m.samples.length, 0);
  const field = heightField(m, 'flat', 10);
  assert.equal(field.high, 0);
  assert.equal(field.low, 0);
  assert.throws(() => vectors({}), /No GeoJSON/);
  assert.throws(() => vectors({ type: 'Point', coordinates: [3, Infinity] }), /coordinate/);
  assert.throws(() => vectors({ type: 'Point', coordinates: [3, 4, -1e20] }), /elevation/);
});

test('interpolation preserves surveyed points and weights midpoints equally', () => {
  const points = [
    [0, 0, -10],
    [1, 0, 30],
  ];
  near(interpolate(points, 0, 0), -10);
  near(interpolate(points, 1, 0), 30);
  near(interpolate(points, 0.5, 0), 10);
  const dem = { w: 2, h: 2, data: [0, 10, 20, 30] };
  near(sample(dem, 0.5, 0.5), 15);
  near(sample(dem, 1, 1), 30);
  const field = heightField({ aspect: 1, dem }, 'dem', 10);
  near(field.low, 0);
  near(field.high, 30);
  near(sample(field, 0, 1), 20);
});

test('preview translates classroom requests without editing the original state', () => {
  const state = { time: 1, sign: 1, plunge: 7, cover: true, secAz: 90, pins: ['private note'] };
  const context = contextOf(state, 'block');
  assert.equal(context.pins, undefined);
  const edit = (text) => review(localPlan(text), context);
  const proposal = edit('Make it a syncline plunging NE at 15°');
  assert.deepEqual(proposal.changes, { fold: 'syncline', axis: 45, plunge: 15 });
  assert.ok(proposal.rows.some((r) => r[0] === 'Plunge' && r[1] === 7 && r[2] === 15));
  assert.equal(state.plunge, 7);
  assert.deepEqual(edit('Hide the cover and show labels').changes, { cover: 'off', labels: 'on' });
  assert.deepEqual(edit('Isolate layer F').changes, { view: 'layers', layer: 'F' });
  assert.deepEqual(edit('Show the hinge zone').changes, { view: 'structure', part: 'hinge' });
  assert.deepEqual(edit('Show the map').changes, { view: 'map' });
  assert.deepEqual(edit('Map to 3D').changes, { view: 'import' });
  const rotated = review(localPlan('Set section direction to 90'), { secAz: 45, secOff: 12 });
  assert.equal(rotated.changes.secOff, 9.5);
  assert.deepEqual(edit('Unknown command').changes, {});
});

test('reject unexpected controls, invalid geometry, duplicate changes and bad values', () => {
  const item = (key, value) => ({ key, value });
  for (const changes of [
    [item('unknown', 'x')],
    [item('plunge', '30')],
    [item('axis', '43')],
    [item('amp', 'NaN')],
    [item('amp', '1'), item('amp', '2')],
    [item('part', 'hinge'), item('layer', 'A')],
    [item('secOff', '10')],
    [item('cover', 'maybe')],
    [item('plunge', true)],
  ])
    assert.throws(() => review({ explanation: 'Test', changes }, { secAz: 90 }));
  assert.throws(() => validatePlan(null));
  assert.throws(() => parseRequest({ prompt: ' ', context: {} }));
  assert.throws(() => parseRequest({ prompt: 'Test', context: { notes: 'Private' } }));
});

function geoEvent(text, end = true) {
  const block = encodeURIComponent(JSON.stringify([{ type: 'MarkDown', content: encodeURIComponent(text) }]));
  const payload = '<type>-1</type><markdown>' + block + '</markdown>' + (end ? '<end></end>' : '');
  return 'event:message\r\ndata: ' + JSON.stringify(JSON.stringify(payload)) + '\r\n\r\n';
}
test('GeoChat reads the final encoded Markdown and requires a complete stream', () => {
  const answer = 'Dip 25° SW, 30% exposed.\nWhat happens next?';
  assert.equal(readAnswer(geoEvent('Earlier', false) + geoEvent(answer)), answer);
  assert.equal(readAnswer(geoEvent(answer).split('data: ')[1].trim()), answer);
  assert.throws(() => readAnswer(geoEvent('Incomplete', false)));
  assert.throws(() => readAnswer('<end></end>'));
});

function useConfig(t) {
  const keys = ['GEOGPT_API_KEY', 'GEOGPT_ACCESS_CODE', 'GEOGPT_MODEL', 'OPENAI_API_KEY'];
  for (const k of keys) {
    const old = process.env[k];
    t.after(() => {
      if (old === undefined) delete process.env[k];
      else process.env[k] = old;
    });
    delete process.env[k];
  }
}
async function request(method, code, body = { prompt: 'Show the hinge', context: { axis: 45 } }) {
  const res = {
    setHeader() {},
    status(n) {
      this.code = n;
      return this;
    },
    json(data) {
      return { status: this.code, data };
    },
  };
  return geogpt(
    { method, headers: { 'content-type': 'application/json', 'x-geofold-code': code }, body },
    res,
  );
}

test('GeoGPT needs its own key, honours classroom access and validates each proposed change', async (t) => {
  useConfig(t);
  process.env.OPENAI_API_KEY = 'unrelated';
  const unavailable = { available: false, locked: false, model: null };
  assert.deepEqual((await request('GET')).data, unavailable);
  assert.equal((await request('POST')).status, 503);
  delete process.env.OPENAI_API_KEY;
  process.env.GEOGPT_API_KEY = 'simulation';
  process.env.GEOGPT_MODEL = 'unknown';
  assert.deepEqual((await request('GET')).data, unavailable);
  delete process.env.GEOGPT_MODEL;
  process.env.GEOGPT_ACCESS_CODE = 'test-class';
  const simulated = localPlan('Show the hinge');
  const provider = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer simulation');
    if (options.method === 'GET') {
      assert.equal(url, 'https://geogpt-sg.zero2x.org/be-api/service/api/geoChat/generate');
      return Response.json({ code: '00000', data: 'sample-session' });
    }
    assert.equal(url, 'https://geogpt-sg.zero2x.org/be-api/service/api/geoChat/sendMsg');
    assert.equal(options.headers.Accept, 'text/event-stream');
    const message = JSON.parse(options.body);
    assert.equal(message.sessionId, 'sample-session');
    assert.equal(message.module, 'Qwen2.5-72B-GeoGPT');
    assert.equal(message.isRAG, false);
    assert.equal(message.isRAGCommon, false);
    assert.deepEqual(JSON.parse(message.text.split('\n').at(-1)), {
      context: { axis: 45 },
      prompt: 'Show the hinge',
    });
    return new Response(geoEvent('```json\n' + JSON.stringify(simulated) + '\n```'));
  });
  assert.deepEqual((await request('GET')).data, {
    available: true,
    locked: true,
    model: 'Qwen2.5-72B-GeoGPT',
  });
  assert.equal((await request('POST')).status, 403);
  assert.equal((await request('POST', 'test-class', {})).status, 400);
  assert.equal(provider.mock.callCount(), 0);
  const result = await request('POST', 'test-class');
  assert.equal(result.status, 200);
  assert.deepEqual(validatePlan(result.data), validatePlan(simulated));
  simulated.changes[0].value = 'invalid';
  assert.equal((await request('POST', 'test-class')).status, 502);
  assert.equal(provider.mock.callCount(), 4);
});

test('a question can consult the public library but cannot return control changes', async (t) => {
  useConfig(t);
  process.env.GEOGPT_API_KEY = 'simulation';
  process.env.GEOGPT_MODEL = 'Llama3.1-70B-GeoGPT';
  let count = 0;
  t.mock.method(globalThis, 'fetch', async (_, opts) => {
    if (opts.method === 'GET') return Response.json({ code: '00000', data: 'session-' + ++count });
    const message = JSON.parse(opts.body);
    assert.equal(message.sessionId, 'session-' + count);
    assert.equal(message.module, 'Llama3.1-70B-GeoGPT');
    assert.equal(message.isRAG, false);
    assert.equal(message.isRAGCommon, count === 1);
    return new Response(geoEvent('The limbs dip away from the hinge.'));
  });
  for (const library of [true, false]) {
    const answer = await request('POST', null, {
      prompt: 'How do anticline limbs dip?',
      mode: 'explain',
      library,
    });
    assert.deepEqual(answer, {
      status: 200,
      data: { explanation: 'The limbs dip away from the hinge.', changes: [] },
    });
  }
  assert.equal(count, 2);
});

test('failed sessions do not forward provider errors or invoke another model', async (t) => {
  useConfig(t);
  process.env.GEOGPT_API_KEY = 'simulation';
  const provider = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: '0001', msg: 'internal failure' }),
  );
  const result = await request('POST');
  assert.equal(provider.mock.callCount(), 1);
  assert.equal(result.status, 502);
  assert.doesNotMatch(JSON.stringify(result), /internal failure/);
});

test('the 12° syncline example previews offline and questions never fall back to commands', () => {
  const privateSite = { available: false, personalKey: true };
  for (const service of [undefined, { available: false }, privateSite]) {
    assert.equal(assistantAction('cloud', false, service, false), 'offline');
    assert.ok(['unavailable', 'key'].includes(assistantAction('cloud', true, service, false)));
  }
  const prompt = 'Make it a syncline with a plunge of 12°';
  const edit = review(localPlan(prompt), { fold: 'anticline', plunge: 7 });
  assert.deepEqual(edit.changes, { fold: 'syncline', plunge: 12 });
  assert.deepEqual(edit.rows, [
    ['Fold type', 'anticline', 'syncline'],
    ['Plunge', 7, 12],
  ]);
  assert.equal(assistantAction('cloud', true, privateSite, false), 'key');
  assert.equal(assistantAction('cloud', true, privateSite, true), 'cloud');
  assert.equal(assistantAction('cloud', false, { available: true }, false), 'cloud');
  assert.equal(assistantAction('local', false, privateSite, true), 'local');
});

test('personal GeoGPT access is explicitly enabled, per request, and absent from prompts and responses', async (t) => {
  const model = 'Qwen2.5-72B-GeoGPT';
  const key = 'test-owner-session';
  const run = async (method, body, enabled = true) => {
    const res = {
      setHeader() {},
      status(status) {
        this.statusCode = status;
        return this;
      },
      json(data) {
        return { status: this.statusCode, data };
      },
    };
    return runGeoGPT({ method, headers: { 'content-type': 'application/json' }, body }, res, {}, enabled);
  };
  const status = await run('GET');
  assert.deepEqual(status.data, { available: false, model, personalKey: true, locked: false });
  const body = {
    personalKey: key,
    context: { fold: 'anticline', plunge: 7 },
    prompt: 'Make it a syncline with a plunge of 12°',
  };
  assert.equal((await run('POST', body, false)).status, 503);
  const provider = t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + key);
    if (options.method === 'GET') return Response.json({ code: '00000', data: 'example' });
    assert.ok(!options.body.includes(key));
    return new Response(geoEvent(JSON.stringify(localPlan(body.prompt))));
  });
  const result = await run('POST', body);
  assert.equal(result.status, 200);
  assert.ok(!JSON.stringify(result).includes(key));
  assert.deepEqual(validatePlan(result.data).changes, { fold: 'syncline', plunge: 12 });
  assert.equal((await run('POST', { prompt: 'Show the hinge' })).status, 400);
  assert.equal(provider.mock.callCount(), 2);
});

test('the ChatGPT account handoff includes only the current request and permitted fold controls', () => {
  const state = {
    sign: -1,
    plunge: 12,
    time: 1,
    pins: ['never copied'],
    notes: 'private',
    personalKey: 'sensitive',
  };
  const ctx = contextOf(state, 'block');
  const output = sharedPrompt('   Which way does it dip?  ', ctx, true);
  assert.deepEqual(JSON.parse(output.split('\n').at(-1)), { prompt: 'Which way does it dip?', context: ctx });
  assert.doesNotMatch(output, /never copied|private|sensitive/);
  assert.match(output, /plain text/);
  assert.match(sharedPrompt('Show layer H', ctx, false), /JSON object/);
  assert.equal(assistantAction('chatgpt', false, null, false, false), 'chatgpt');
  assert.throws(() => providerRequest('chatgpt', 'text', ctx, false, false));
  assert.throws(() => parseEdit('random text'));
  const ok = review(
    parseEdit('```json\n{"explanation":"Study F","changes":[{"key":"layer","value":"F"}]}\n```'),
    ctx,
  );
  assert.deepEqual(ok.changes, { layer: 'F', view: 'layers' });
  for (const [key, value] of [
    ['plunge', '90'],
    ['script', 'test'],
  ])
    assert.throws(() =>
      review(parseEdit(JSON.stringify({ explanation: 'Invalid', changes: [{ key, value }] })), ctx),
    );
});

test('GeoGPT sends only the selected documented module, and rejects unknown destinations', async (t) => {
  useConfig(t);
  process.env.GEOGPT_API_KEY = 'geo-simulated';
  const sent = [];
  const provider = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /^https:\/\/geogpt-sg\.zero2x\.org\//);
    if (options.method === 'GET') return Response.json({ code: '00000', data: 'test-session' });
    sent.push(JSON.parse(options.body).module);
    return new Response(geoEvent('Model response'));
  });
  for (const choice of Object.keys(geoModels)) {
    const body = providerRequest(choice, 'What is a limb?', { fold: 'anticline' }, true, false);
    assert.equal((await request('POST', null, body)).status, 200);
  }
  assert.deepEqual(
    sent,
    Object.values(geoModels).map((m) => m.id),
  );
  const before = provider.mock.callCount();
  for (const attack of [
    { provider: 'other' },
    { model: 'custom' },
    { provider: 'openai', model: geoModels.llama.id },
  ]) {
    assert.equal((await request('POST', null, { ...attack, prompt: 'Question' })).status, 400);
  }
  assert.equal(provider.mock.callCount(), before);
});

test('OpenAI classroom requests use a separate key and never include GeoGPT options', async (t) => {
  useConfig(t);
  process.env.GEOGPT_API_KEY = 'geo-test';
  process.env.OPENAI_API_KEY = 'openai-test';
  const edit = providerRequest('openai', 'Show layer F', { axis: 45 }, false, true, 'geo-personal-test');
  assert.equal(assistantAction('openai', false, {}, true, true), 'setup');
  assert.equal('personalKey' in edit || 'library' in edit, false);
  assert.equal((await request('POST', null, edit)).status, 503);
  process.env.GEOGPT_ACCESS_CODE = 'class-test';
  const config = (await request('GET')).data;
  assert.equal(config.openai, gptModel);
  assert.equal(assistantAction('openai', true, config, false, false), 'openai');
  assert.doesNotMatch(JSON.stringify(config), /openai-test|geo-test|class-test/);
  let reject = false;
  const provider = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.headers.Authorization, 'Bearer openai-test');
    assert.doesNotMatch(options.body, /geo-personal-test|geo-test|class-test|openai-test/);
    const data = JSON.parse(options.body);
    assert.equal(data.model, gptModel);
    assert.equal(data.store, false);
    assert.equal(JSON.parse(data.input).context.axis, 45);
    const answer = data.text
      ? JSON.stringify(localPlan(reject ? 'Set plunge to 76' : 'Show layer F'))
      : 'The hinge is the zone of greatest curvature.';
    if (data.text) assert.equal(data.text.format.strict, true);
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: answer }] }],
    });
  });
  assert.equal((await request('POST', null, edit)).status, 403);
  assert.equal((await request('POST', 'class-test', { ...edit, personalKey: 'never-send' })).status, 400);
  assert.equal(provider.mock.callCount(), 0);
  const result = await request('POST', 'class-test', edit);
  assert.equal(result.status, 200);
  assert.equal(validatePlan(result.data).changes.layer, 'F');
  const answer = await request('POST', 'class-test', { ...edit, mode: 'explain' });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.data.changes, []);
  reject = true;
  assert.equal((await request('POST', 'class-test', edit)).status, 502);
  assert.equal(provider.mock.callCount(), 3);
});

test('the first station constrains a plane and the second closes an upright fold', () => {
  const s = readModel(new URLSearchParams('west=500&dipA=27&zB=-105&dipB=32'));
  const first = reconstruction({ ...s, step: 1 });
  near(first.profile(first.a + 1) - first.profile(first.a), Math.tan((27 * Math.PI) / 180));
  const fold = reconstruction({ ...s, step: 2 });
  near(fold.profile(fold.a), s.zA / 100);
  near(fold.profile(fold.b), s.zB / 100);
  const h = 1e-6;
  for (const [x, dip] of [
    [fold.a, s.dipA],
    [fold.b, -s.dipB],
  ]) {
    near((fold.profile(x + h) - fold.profile(x - h)) / (2 * h), Math.tan((dip * Math.PI) / 180));
  }
  assert.ok(fold.profile(0) > Math.max(fold.profile(fold.a), fold.profile(fold.b)));
  near(fold.contact(0, 0) - fold.contact(0, 1), Math.tan((s.plunge * Math.PI) / 180));
});
test('sandstone is conformable and the fault displaces both contacts by exactly its throw', () => {
  const s = readModel();
  const before = reconstruction({ ...s, step: 2 });
  const layered = reconstruction({ ...s, step: 3 });
  const f = reconstruction({ ...s, step: 4 });
  assert.equal(before.gap, 0);
  near(layered.gap, s.thickness / 100);
  for (const y of [-6, 0, 6]) {
    const x = f.faultX(y);
    near(f.bounds(y, false)[1], f.bounds(y, true)[0]);
    near(f.contact(x, y, false) - f.contact(x, y, true), s.drop / 100);
    for (const dx of [-0.1, 0.1]) {
      const z = f.contact(x + dx, y);
      assert.equal(f.unit(x + dx, y, z - 0.05), 0);
      assert.equal(f.unit(x + dx, y, z + 0.3), 1);
      assert.equal(f.unit(x + dx, y, z + f.gap + 0.01), 2);
    }
  }
  assert.equal(reconstruction({ ...s, drop: 0 }).fault, false);
});
test('moving a station changes the outcrop pattern while preserving terrain elevations', () => {
  const s = readModel(),
    f = reconstruction(s);
  const other = reconstruction({ ...s, west: 750 });
  const lowered = reconstruction({ ...s, erosion: 75 });
  const seen = new Set();
  let changed = 0;
  for (let x = -10; x <= 10; x += 0.25)
    for (let y = -6; y <= 6; y += 0.5) {
      const z = f.terrain(x, y);
      near(z, f.roof(x, y));
      near(z, other.roof(x, y));
      near(z - 0.75, lowered.roof(x, y));
      seen.add(f.unit(x, y));
      changed += f.unit(x, y) !== other.unit(x, y);
    }
  assert.equal(seen.size, 3);
  assert.ok(changed > 100);
});
test('shared reconstruction settings round-trip and are bounded before rendering', () => {
  const model = readModel(
    new URLSearchParams('step=50&dipA=99&west=-6000&offset=NaN&zA=Infinity&drop=0&erosion=19'),
  );
  assert.deepEqual(
    [model.step, model.dipA, model.west, model.offset, model.zA, model.drop, model.erosion],
    [5, 42, 450, 205, -85, 0, 20],
  );
  assert.deepEqual(readModel(new URLSearchParams(model)), model);
});
test('all five 3D stages have finite geometry and independently bounded fault blocks', () => {
  const group = new THREE.Group(),
    update = makeScene(group);
  for (let step = 1; step <= 5; step++) {
    const f = reconstruction({ ...readModel(), step });
    update(f);
    const blocks = group.children.filter((c) => c.isGroup && c.visible);
    assert.equal(blocks.length, f.pieces.length);
    for (const [idx, g] of blocks.entries()) {
      assert.equal(g.children.length, 6);
      for (const panel of g.children) {
        const { position, normal, distanceAbove } = panel.geometry.attributes;
        assert.ok(
          position.array.every(Number.isFinite) &&
            normal.array.every(Number.isFinite) &&
            distanceAbove.array.every(Number.isFinite),
        );
        for (let i = 0; i < position.count; i += 37) {
          const x = position.getX(i),
            y = position.getY(i),
            z = position.getZ(i);
          const [left, right] = f.bounds(y, !!idx);
          assert.ok(x >= left - 1e-5 && x <= right + 1e-5);
          assert.ok(Math.abs(z - distanceAbove.getX(i) - f.contact(x, y, !!idx)) < 1e-5);
        }
      }
    }
  }
});

test('software 3D renders all three outcrops and responds to orbiting the camera', () => {
  const scene = new THREE.Scene(),
    group = new THREE.Group();
  scene.add(group);
  makeScene(group)(reconstruction(readModel()));
  const camera = new THREE.OrthographicCamera(-14, 14, 10, -10, 0.1, 500);
  camera.up.set(0, 0, 1);
  let data;
  const noop = () => {};
  const canvas = {
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (image) => {
        data = image.data.slice();
      },
      save: noop,
      restore: noop,
      beginPath: noop,
      moveTo: noop,
      lineTo: noop,
      stroke: noop,
    }),
  };
  const renderer = sectionRenderer(canvas);
  renderer.setSize(280, 200);
  camera.position.set(0, -0.001, 50);
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
  const plan = data,
    counts = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > b && b > g) counts[0]++;
    if (r > g && g > b) counts[1]++;
    if (b > g && g > r) counts[2]++;
  }
  assert.ok(counts.every((n) => n > 1000));
  camera.position.set(20, -40, 28);
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
  assert.notDeepEqual(plan, data);
});
