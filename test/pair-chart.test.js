const test = require('node:test');
const assert = require('node:assert');
const { loadData } = require('../scripts/build');
const { packEpisodes, unpackEpisodes, locate, placeIn } = require('../scripts/lib/episode-chart');
const { compare, cluster, layoutPairs, renderPairs, describePair } = require('../scripts/lib/pair-chart');

// 20 episodes: A and B always together (5), C alone (10), D once with A and B, E only mentioned.
const ep = (series, aliens) => ({ series, seriesName: series, aliens, mentioned: ['E'] });
const small = {
  aliens: ['A', 'C', 'B', 'D', 'E'].map((name) => ({ name, colour: '#00f' })),
  episodes: [ep('ONE', ['A', 'B', 'D']), ...Array(4).fill(ep('ONE', ['A', 'B'])), ...Array(10).fill(ep('TWO', ['C'])), ...Array(5).fill(ep('TWO', []))],
};
const at = (c, a, b) => ({ row: c.rows.findIndex((r) => r.name === a), col: b ? c.eps.findIndex((e) => e.name === b) : -1 });
const markOf = (c, a, b) => c.rows[at(c, a, b).row].marks.get(at(c, a, b).col);

test('compares with chance on a scale that is even in both directions', () => {
  assert.strictEqual(compare(10, 10), 0);
  assert.strictEqual(compare(40, 10), -compare(10, 40));
  assert.strictEqual(compare(100, 5), 1);
  assert.strictEqual(compare(0, 5), -1);
});

test('does not judge pairs with too few episodes', () => {
  assert.strictEqual(compare(1, 0.01), null);
  assert.strictEqual(compare(0, 2.9), null);
});

test('counts shared and expected episodes, leaving out mentions', () => {
  const c = layoutPairs(small);
  assert.deepStrictEqual(c.rows.map((r) => r.name).sort(), ['A', 'B', 'C', 'D']);
  const { shared, expected } = markOf(c, 'A', 'B');
  assert.deepStrictEqual([shared, expected], [5, 1.25]);
  assert.deepStrictEqual(markOf(c, 'B', 'A'), markOf(c, 'A', 'B'));
});

test('works out chance within the chosen series', () => {
  assert.strictEqual(markOf(layoutPairs(small, { series: ['ONE'] }), 'A', 'B').expected, 5);
});

test('places species seen together side by side', () => {
  const groups = { a: 1, b: 2, c: 1, d: 2 };
  const order = cluster(['a', 'b', 'c', 'd'], (x, y) => (groups[x] === groups[y] ? 1 : -1));
  assert.strictEqual(Math.abs(order.indexOf('a') - order.indexOf('c')), 1);
  assert.strictEqual(Math.abs(order.indexOf('b') - order.indexOf('d')), 1);
  assert.deepStrictEqual(cluster([], () => 0), []);
});

test('matches the real data', () => {
  const data = loadData();
  const c = layoutPairs(unpackEpisodes(packEpisodes(data, {})));
  assert.strictEqual(new Set(c.rows.map((r) => r.name)).size, data.aliens.length);
  const both = data.episodes.filter((e) => e.aliens.includes('Klingon') && e.aliens.includes('Vulcan')).length;
  assert.strictEqual(markOf(c, 'Klingon', 'Vulcan').shared, both);
});

test('describes pairs and species', () => {
  const c = layoutPairs(small);
  assert.strictEqual(describePair(c, at(c, 'A', 'B')), 'A and B: together in 5 episodes, 4 times the 1.3 expected by chance. A is seen in 5, B in 5');
  assert.strictEqual(describePair(c, at(c, 'A', 'D')), 'A and D: together in 1 episode, too few to compare with chance (0.3 expected). A is seen in 5, D in 1');
  assert.strictEqual(describePair(c, at(c, 'A')), 'A: seen in 5 episodes. Most often with: B (5), D (1). Furthest above chance: B (4×)');
  assert.strictEqual(describePair(c, { row: -1, col: at(c, 'B', 'A').col }), describePair(c, at(c, 'A')));
});

test('draws dots for rare pairs, and works with the pointer and filter code', () => {
  const c = layoutPairs(small), one = layoutPairs(small, { series: ['ONE'] });
  assert.strictEqual(renderPairs(c).match(/class="few"/g).length, 4);
  assert.deepStrictEqual(locate(c, c.left + 1.5 * c.cell, c.top + 1), { row: 0, col: 1 });
  assert.deepStrictEqual(placeIn(c, one, at(c, 'A', 'B')), at(one, 'A', 'B'));
  assert.strictEqual(placeIn(c, one, at(c, 'C', 'A')), null);
});

test('marks pairs at least twice or half as frequent as chance with a sign', () => {
  const chart = layoutPairs(unpackEpisodes(packEpisodes(loadData(), {}))), levels = chart.rows.flatMap((r) => [...r.marks.values()]).map((m) => m.level ?? 0);
  const d = renderPairs(chart).match(/class="sign" d="([^"]*)"/)[1];
  const more = levels.filter((l) => l >= 1 / 3).length, less = levels.filter((l) => l <= -1 / 3).length;
  assert.ok(more && less);
  assert.strictEqual((d.match(/M/g) || []).length, more + less);
  assert.strictEqual((d.match(/v8/g) || []).length, more);
});
