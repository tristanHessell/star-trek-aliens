const test = require('node:test');
const assert = require('node:assert');
const { loadData } = require('../scripts/build');
const { sharpDrops } = require('../scripts/lib/check-counts');

const eps = (n, over = {}, series = 'TOS') => Array.from({ length: n }, (_, i) => ({ series, code: `1x${i}`, aliens: ['Vulcan'], mentioned: ['Klingon'], ...over }));

test('passes unchanged, growing and slightly smaller data', () => {
  const { episodes, series } = loadData();
  assert.deepStrictEqual(sharpDrops(episodes, episodes, series.map((s) => s.id)), []);
  assert.deepStrictEqual(sharpDrops(eps(40), eps(50), ['TOS']), []);
  assert.deepStrictEqual(sharpDrops(eps(40), eps(38), ['TOS']), []);
  assert.deepStrictEqual(sharpDrops([], eps(10), ['TOS']), []);
});

test('reports lost episodes', () => {
  assert.deepStrictEqual(sharpDrops(eps(100), eps(90), ['TOS']), ['TOS: episodes fell from 100 to 90']);
});

test('reports a series that disappears, however small', () => {
  assert.ok(sharpDrops(eps(1), [], ['TOS']).includes('TOS: episodes fell from 1 to 0'));
});

test('reports lost species, mentions and dates when every episode is still there', () => {
  assert.deepStrictEqual(sharpDrops(eps(40), eps(40, { aliens: [] }), ['TOS']), ['TOS: species seen fell from 1 to 0', 'TOS: sightings of species fell from 40 to 0']);
  assert.deepStrictEqual(sharpDrops(eps(40), eps(40, { mentioned: [] }), ['TOS']), ['TOS: mentions of species fell from 40 to 0']);
  assert.deepStrictEqual(sharpDrops(eps(40), eps(40, { yearEstimated: true }), ['TOS']), ['TOS: episodes with their own in-universe date fell from 40 to 0']);
});

test('checks each series by itself, and only the ones fetched', () => {
  const before = [...eps(500), ...eps(20, {}, 'TAS')], after = eps(520);
  assert.deepStrictEqual(sharpDrops(before, after, ['TOS']), []);
  assert.ok(sharpDrops(before, after, ['TOS', 'TAS']).every((d) => d.startsWith('TAS: ')));
});
