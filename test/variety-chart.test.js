const test = require('node:test');
const assert = require('node:assert');
const { locate, moveFrom } = require('../scripts/lib/episode-chart');
const { smooth, layoutVariety, renderVariety, describeVariety } = require('../scripts/lib/variety-chart');

const ep = (series, code, aired, aliens, year = +aired.slice(0, 4) + 300) => ({ series, seriesName: series, code, title: code, aired, year, aliens, mentioned: ['Z'] });
const small = { episodes: [ep('TWO', '1x01', '1990-01-01', ['A', 'B', 'C']), ep('ONE', '1x01', '1966-01-01', ['A']), ep('ONE', '1x02', '1966-01-08', [])] };

test('averages the values around each one, with fewer at the ends', () => {
  assert.deepStrictEqual(smooth([0, 3, 6, 9], 1), [1.5, 3, 6, 7.5]);
});

test('counts species seen, by air date and series', () => {
  assert.deepStrictEqual(layoutVariety(small).counts, [1, 0, 3]);
  assert.deepStrictEqual(layoutVariety(small, { series: ['TWO'] }).counts, [3]);
});

test('orders by in-universe year, marking where each series premiered rather than its time-travel trips', () => {
  const data = { episodes: [...small.episodes, ep('TWO', '1x02', '1990-01-08', ['A', 'B'], 1996), ep('PRE', '1x01', '2001-01-01', [], 2151)] };
  const aired = layoutVariety(data), c = layoutVariety(data, { order: 'universe' });
  assert.deepStrictEqual(aired.eps.map((e) => e.aired), data.episodes.map((e) => e.aired).sort());
  assert.deepStrictEqual(c.eps.map((e) => e.year), [1996, 2151, 2266, 2266, 2290]);
  assert.deepStrictEqual(c.counts, [2, 0, 1, 0, 3]);
  assert.deepStrictEqual([...c.starts], [['PRE', 1], ['ONE', 2], ['TWO', 4]]);
  const html = renderVariety(c);
  assert.ok(html.includes('ordered in-universe') && html.includes('>1996</text>') && !html.includes('>1990</text>'));
  assert.ok(renderVariety(aired).includes('ordered by air date'));
});

test('draws every episode and where each series starts', () => {
  const html = renderVariety(layoutVariety(small));
  assert.strictEqual(html.match(/<circle/g).length, 3);
  for (const s of ['ONE', 'TWO']) assert.ok(html.includes(`>${s}</text>`), s);
  assert.ok(!html.includes('NaN'));
});

test('picks the episode above or below the pointer, and steps with the arrow keys', () => {
  const c = layoutVariety(small);
  for (const y of [c.top + 1, c.top + c.row - 1]) assert.deepStrictEqual(locate(c, c.left + 1.5 * c.cell, y), { row: 0, col: 1 });
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: 1 }, 'ArrowRight'), { row: 0, col: 2 });
});

test('describes episodes and the whole chart', () => {
  const c = layoutVariety(small);
  assert.strictEqual(describeVariety(c, { row: 0, col: 2 }), 'TWO 1x01 "1x01" (aired 1990-01-01, set in 2290): 3 species seen: A, B, C. Average around it: 1.3');
  assert.strictEqual(describeVariety(c, { row: 0, col: -1 }), 'Average species per episode: ONE 0.5, TWO 3.0. Most in one episode: 3, in TWO 1x01 "1x01"');
});
