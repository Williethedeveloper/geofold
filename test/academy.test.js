import test from 'node:test';
import assert from 'node:assert/strict';
import { tracks, byId, calculate, csv, cellsFor, ipynb } from '../src/curriculum.js';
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
