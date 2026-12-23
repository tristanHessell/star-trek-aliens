const test = require('node:test');
const assert = require('node:assert');
const { loadData } = require('../scripts/build');
const { summariseChanges } = require('../scripts/lib/summarise-changes');

const ep = (code, over = {}) => ({ series: 'SNW', code, title: `T${code}`, aired: '2026-09-24', year: 2261, aliens: ['Vulcan'], mentioned: [], ...over });

test('says so when nothing changed', () => {
  const { episodes } = loadData();
  assert.strictEqual(summariseChanges(episodes, episodes), 'No episodes changed.\n');
  assert.strictEqual(new Set(episodes.map((e) => `${e.series}|${e.title}`)).size, episodes.length, 'titles are unique within a series');
});

test('lists new, removed and changed episodes', () => {
  const text = summariseChanges(
    [ep('1x01'), ep('1x02'), ep('1x03', { yearEstimated: true, mentioned: ['Gorn'] })],
    [ep('1x01'), ep('1x03', { year: 2260, aliens: ['Gorn'] }), ep('1x04', { aliens: [] })],
  );
  assert.match(text, /## New episodes \(1\)\n\n- SNW `1x04 T1x04`, aired 2026-09-24: no tracked species\n/);
  assert.match(text, /## Removed episodes \(1\)\n\n- SNW `1x02 T1x02`\n/);
  assert.match(text, /## Changed episodes \(1\)\n\n- SNW `1x03 T1x03`: set in 2261 \(estimated\) → 2260; Vulcan seen → absent; Gorn mentioned → seen\n/);
});

test('titles from the wiki cannot add formatting', () => {
  const text = summariseChanges([], [ep('1x01', { title: 'A`b\n## c @someone' })]);
  assert.ok(text.includes('`1x01 A b ## c @someone`'));
});

test('long lists are cut short', () => {
  const text = summariseChanges([], Array.from({ length: 2000 }, (_, i) => ep(`1x${i}`)));
  assert.ok(text.includes('cut short'));
  assert.ok(text.length < 60_000);
});
