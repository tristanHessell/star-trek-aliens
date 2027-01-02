const test = require('node:test');
const assert = require('node:assert');
const { loadData, QUADRANT_COLOURS } = require('../scripts/build');
const { packEpisodes, unpackEpisodes, placeIn } = require('../scripts/lib/episode-chart');
const { groupYears, layoutAbsences, renderAbsences, describeAbsence } = require('../scripts/lib/absence-chart');

const ep = (series, title, aired, aliens, mentioned = []) => ({ series, seriesName: series, code: '1x01', title, aired, aliens, mentioned });
const small = groupYears({
  aliens: ['B', 'A', 'Z'].map((name) => ({ name, quadrant: 'Beta', colour: '#0000ff' })),
  episodes: [
    ep('ONE', 'e1', '1970-01-01', ['A']), ep('ONE', 'e2', '1970-07-01', ['A', 'B']), ep('ONE', 'e3', '1971-06-01', ['B'], ['A']),
    ep('TWO', 'e4', '1975-01-01', ['B'], ['Z']), ep('TWO', 'e5', '1976-01-01', ['A']),
  ],
});
const c = layoutAbsences(small);

test('orders species by first appearance and leaves out ones never seen', () => {
  assert.deepStrictEqual(c.rows.map((r) => r.name), ['A', 'B']);
});

test('finds absences over a year, ignoring mentions and times with no episodes to miss', () => {
  assert.deepStrictEqual(c.rows.map((r) => r.absences.map((a) => [a.before.title, a.after.title, +a.years.toFixed(1), a.missed])),
    [[['e2', 'e5', 5.5, 2]], []]);
  assert.deepStrictEqual(c.rows[0].spans.map(([a, b]) => [a.title, b.title]), [['e1', 'e2'], ['e5', 'e5']]);
});

test('finds years without episodes', () => {
  assert.deepStrictEqual(c.offAir.map(([a, b]) => [a.title, b.title]), [['e3', 'e4']]);
  assert.strictEqual(renderAbsences(c).match(/class="band"/g).length, 1);
});

test('describes years, species and absences', () => {
  assert.strictEqual(describeAbsence(c, { row: 0, col: 0 }), 'A in 1970: seen in 2 episodes, for the first time in ONE "e1" (1970)');
  assert.strictEqual(describeAbsence(c, { row: 0, col: 3 }), 'A: not seen in 1973, between ONE "e2" (1970) and TWO "e5" (1976) (5.5 years, missing 2 episodes)');
  assert.strictEqual(describeAbsence(c, { row: 0, col: 6 }), 'A in 1976: seen in 1 episode, back in TWO "e5" (1976) after 5.5 years, missing 2 episodes');
  assert.match(describeAbsence(c, { row: 1, col: -1 }), /^B: seen in 3 episodes, first in ONE "e2" \(1970\), last in TWO "e4" \(1975\)\. Longest absences: none$/);
  assert.match(describeAbsence(c, { row: 1, col: 3 }), /3\.6 years, with no episodes to miss/);
  assert.strictEqual(describeAbsence(c, { row: -1, col: 3 }), '1973: no episodes');
  assert.strictEqual(describeAbsence(c, { row: -1, col: 6 }), '1976: 1 episode of TWO. First seen: none. Back after an absence: A (5.5 years)');
});

test('covers only the chosen series, and keeps the place', () => {
  const two = layoutAbsences(small, { series: ['TWO'] });
  assert.deepStrictEqual(two.eps.map((y) => y.year), [1975, 1976]);
  assert.deepStrictEqual(placeIn(c, two, { row: 0, col: 6 }), { row: 1, col: 1 });
});

test('describes every mark in the real data', () => {
  const data = loadData();
  const years = groupYears(unpackEpisodes(packEpisodes(data, QUADRANT_COLOURS)));
  for (const series of [[], ...data.series.map((s) => [s.id])]) {
    const chart = layoutAbsences(years, { series });
    assert.ok(!/NaN|undefined/.test(renderAbsences(chart)));
    chart.rows.forEach((r, row) => { for (const col of [-1, ...r.marks.keys()]) assert.ok(!/NaN|undefined/.test(describeAbsence(chart, { row, col }))); });
  }
});
