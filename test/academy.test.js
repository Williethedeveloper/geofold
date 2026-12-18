import test from 'node:test';
import assert from 'node:assert/strict';
import { tracks, byId, calculate, csv, cellsFor, ipynb } from '../src/curriculum.js';
import { checkFeedback, feedbackCSV } from '../src/feedback-data.js';
import api, { recordFeedback } from '../api/feedback.js';
import { chart } from '../src/lab-chart.js';

test('Four courses each offer two checked lessons and a complete practical', () => {
  assert.equal(new Set(tracks.map((t) => t.id)).size, 4);
  for (const t of tracks) {
    assert.equal(t.lessons.length, 2);
    for (const lesson of t.lessons) assert.ok(lesson[4][lesson[5]] && lesson[6]);
    for (const key of [2, 3, 5]) {
      const values = t.controls.map((c) => c[key]);
      const solution = calculate(t, values);
      const plot = chart(t, values, solution);
      assert.ok(plot.includes('role="img"'));
      assert.doesNotMatch(plot + JSON.stringify(solution), /NaN|undefined|Infinity/);
    }
  }
});
test('Notebook rows match the downloadable CSV, with no output or auto-execution', () => {
  for (const t of tracks) {
    const [header, ...rows] = csv(t).trim().split('\n');
    assert.equal(header, t.columns.join(','));
    assert.deepEqual(
      rows.map((r) => r.split(',').map(Number)),
      t.data,
    );
    const book = ipynb(t.sample, cellsFor(t));
    assert.deepEqual(JSON.parse(book.cells[1].source[0].split('rows = ')[1].split('\n')[0]), t.data);
    assert.equal(book.cells.length, 4);
    for (const cell of book.cells.slice(1)) {
      assert.equal(cell.execution_count, null);
      assert.deepEqual(cell.outputs, []);
    }
  }
});
test('Fold survey is consistent with a 12 degree plunge', () => {
  const t = byId('fold');
  calculate(t, [12, 480]).estimates.forEach((z, i) => assert.ok(Math.abs(z - t.data[i][1]) < 1));
});
test('Two-way travel times convert to one-way depths', () => {
  assert.equal(calculate(byId('seismic'), [3000, 300]).estimates[3], 480);
});
test('Copper cutoff includes samples exactly on the threshold', () => {
  assert.deepEqual(calculate(byId('ore'), [155]).flags, [
    [250, 155],
    [300, 210],
  ]);
});
test('Training and test scores remain separate', () => {
  const result = calculate(byId('ml'), [2.65]);
  assert.deepEqual(
    result.metrics.map((m) => m[1]),
    ['100%', '83%', '1'],
  );
  assert.equal(result.correct[11], false);
});

const validFeedback = {
  id: 'a'.repeat(32),
  level: 'Undergraduate',
  course: ' Geology ',
  school: 'University of Uyo',
  email: 'learner@example.org',
  rating: 4,
  consent: true,
};
test('the rating survey requires every field and explicit consent', () => {
  for (const key of Object.keys(validFeedback))
    assert.ok(checkFeedback({ ...validFeedback, [key]: undefined }).error);
  for (const rating of [0, 6, 1.5, '5', true, null])
    assert.equal(checkFeedback({ ...validFeedback, rating }).field, 'rating');
  for (const rating of [1, 2, 3, 4, 5])
    assert.equal(checkFeedback({ ...validFeedback, rating }).data.rating, rating);
  for (const email of ['a@', 'a@a', '@b.org', 'a b@test.io', 'a@foo..io'])
    assert.equal(checkFeedback({ ...validFeedback, email }).field, 'email');
  for (const mod of [
    { consent: 'yes' },
    { school: '   ' },
    { course: '\nFoo' },
    { level: '<x>' },
    { website: 'spam' },
    { school: 'a'.repeat(121) },
  ])
    assert.ok(checkFeedback({ ...validFeedback, ...mod }).error);
});
test('submit sends the permitted data only and requires a confirmed save', async () => {
  let sent;
  const data = { ...validFeedback, extra: 'private', notes: 'private' };
  const result = await recordFeedback(data, async (url, opts) => {
    assert.equal(new URL(url).pathname, '/submit');
    sent = JSON.parse(opts.body);
    return Response.json({ saved: true, admin: 'ignored' });
  });
  assert.deepEqual(result, { status: 200, result: { saved: true } });
  assert.deepEqual(sent, { ...validFeedback, course: 'Geology' });
  for (const send of [
    async () => Response.json({}),
    async () => {
      throw Error('offline');
    },
    async () => new Response('Gateway'),
  ])
    assert.equal((await recordFeedback(data, send)).status, 503);
  const limited = await recordFeedback(data, async () => new Response(null, { status: 429 }));
  assert.equal(limited.status, 429);
});
test('the public survey handler refuses reads, cross-site forms and malformed submissions', async () => {
  for (const [status, method, headers, body] of [
    [405, 'GET', {}],
    [403, 'POST', { 'sec-fetch-site': 'cross-site' }],
    [415, 'POST', {}],
    [400, 'POST', { 'content-type': 'application/json' }, '{'],
    [413, 'POST', { 'content-type': 'application/json', 'content-length': '5000' }],
  ]) {
    const res = {
      setHeader() {},
      status(n) {
        this.code = n;
        return this;
      },
      json(v) {
        return v;
      },
    };
    const result = await api({ method, headers, body }, res);
    assert.equal(res.code, status);
    assert.ok(result.error);
  }
});
test('CSV export quotes punctuation and protects spreadsheets from formulas', () => {
  const csv = feedbackCSV([
    {
      ...validFeedback,
      created: '2026-12-18',
      school: 'A "B", College',
      course: '=HYPERLINK(1)',
      email: '+test@example.org',
    },
  ]);
  assert.ok(csv.includes('"A ""B"", College"'));
  assert.ok(csv.includes('"\u0027=HYPERLINK'));
  assert.ok(csv.includes('"\u0027+test@example.org"'));
  assert.ok(!csv.includes(validFeedback.id));
});
