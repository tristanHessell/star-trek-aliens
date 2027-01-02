const test = require('node:test');
const assert = require('node:assert');
const { loadData } = require('../scripts/build');
const { packEpisodes, unpackEpisodes, inkOn } = require('../scripts/lib/episode-chart');
const { layoutQuadrants, locatePart, partBox, renderQuadrants, describeQuadrants } = require('../scripts/lib/quadrant-chart');

const ep = (series, aired, aliens) => ({ series, seriesName: `The ${series}`, aired, aliens, mentioned: ['D'] });
const small = {
  aliens: [{ name: 'A', quadrant: 'Alpha', colour: '#3b82f6' }, { name: 'B', quadrant: 'Alpha', colour: '#3b82f6' }, { name: 'D', quadrant: 'Delta', colour: '#d97706' }],
  episodes: [ep('NEW', '1990-01-01', ['D']), ep('OLD', '1966-01-01', ['A', 'B']), ep('OLD', '1966-01-02', ['A', 'D'])],
};
const c = layoutQuadrants(small);

test('shares out appearances by quadrant, leaving out mentions', () => {
  assert.deepStrictEqual(c.rows.map((r) => [r.name, r.total, [...r.marks].map(([i, m]) => [c.eps[i].id, m.share])]),
    [['OLD', 4, [['Alpha', 0.75], ['Delta', 0.25]]], ['NEW', 1, [['Delta', 1]]], ['Together', 5, [['Alpha', 0.6], ['Delta', 0.4]]]]);
});

test('leaves out the total for a single series', () => {
  assert.deepStrictEqual(layoutQuadrants(small, { series: ['NEW'] }).rows.map((r) => r.name), ['NEW']);
});

test('finds the part of a bar under the pointer, and its box', () => {
  assert.deepStrictEqual(locatePart(c, c.left + 0.7 * c.plot, c.top + 1), { row: 0, col: 0 });
  assert.deepStrictEqual(locatePart(c, c.left + 0.8 * c.plot, c.top + 1), { row: 0, col: 3 });
  assert.deepStrictEqual(locatePart(c, 5, c.top + 1), { row: 0, col: -1 });
  assert.strictEqual(locatePart(c, 5, 5), null);
  assert.deepStrictEqual(partBox(c, { row: 0, col: 3 }), { x: c.left + 0.75 * c.plot, y: c.top, width: 0.25 * c.plot, height: c.row });
  assert.deepStrictEqual(partBox(c, { row: -1, col: 3 }), partBox(c, { row: 0, col: 3 }));
});

test('describes parts and series', () => {
  assert.strictEqual(describeQuadrants(c, { row: 0, col: 0 }), 'The OLD, Alpha Quadrant: 3 of 4 appearances (75%): A 2, B 1');
  assert.strictEqual(describeQuadrants(c, { row: 0, col: -1 }), 'The OLD: 4 appearances by species: Alpha Quadrant 75%, Delta Quadrant 25%');
});

test('picks readable ink', () => {
  assert.strictEqual(inkOn('#ffffff'), '#000');
  assert.strictEqual(inkOn('#000000'), '#fff');
});

test('covers every quadrant and appearance in the real data', () => {
  const data = loadData();
  const colours = Object.fromEntries(data.aliens.map((a) => [a.quadrant, '#123456']));
  const chart = layoutQuadrants(unpackEpisodes(packEpisodes(data, colours)));
  assert.strictEqual(chart.rows.at(-1).total, data.episodes.reduce((n, e) => n + e.aliens.length, 0));
  assert.deepStrictEqual(chart.rows.slice(0, -1).map((r) => r.name), data.series.map((s) => s.id));
  assert.ok(!/NaN|undefined/.test(renderQuadrants(chart)));
});

test('labels parts with their quadrant letter and share', () => {
  const labels = [...renderQuadrants(c).matchAll(/class="part"[^>]*>([^<]*)</g)].map((m) => m[1]);
  assert.deepStrictEqual(labels.slice(0, 2), ['A 75%', 'D 25%']);
});
