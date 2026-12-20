const test = require('node:test');
const assert = require('node:assert');
const { loadData, validate, rank, renderPage } = require('../scripts/build');

test('data is valid', () => { validate(loadData()); });

test('rejects unknown series', () => {
  assert.throws(() => validate({ series: [{ id: 'TOS' }], aliens: [{ name: 'X', quadrant: 'Alpha', presence: { ZZZ: 1 } }] }), /unknown series/);
});

test('ranks species seen in most series first', () => {
  const [first] = rank(loadData().aliens);
  assert.strictEqual(first.name, 'Vulcan');
});

test('page has a row for every species', () => {
  const data = loadData();
  const html = renderPage(data);
  for (const a of data.aliens) assert.ok(html.includes(`>${a.name.replace("'", '&#39;')}</text>`), a.name);
});

const { orderEpisodes } = require('../scripts/build');

test('rejects episodes with unknown species', () => {
  const data = { series: [{ id: 'TOS' }], aliens: [{ name: 'Vulcan', quadrant: 'Alpha', presence: { TOS: 3 } }],
    episodes: [{ series: 'TOS', code: '1x01', title: 'T', aired: '1966-09-08', year: 2266, aliens: ['Zzz'] }] };
  assert.throws(() => validate(data), /unknown species/);
});

test('orders episodes by air date and in-universe year', () => {
  const { episodes } = loadData();
  assert.strictEqual(orderEpisodes(episodes, 'aired')[0].series, 'TOS');
  const universe = orderEpisodes(episodes, 'universe');
  for (let i = 1; i < universe.length; i++) assert.ok(universe[i - 1].year <= universe[i].year);
});

test('page has all three views', () => {
  const html = renderPage(loadData());
  for (const v of ['series', 'aired', 'universe']) assert.ok(html.includes(`<section class="view" data-view="${v}"`), v);
});

test('page credits Memory Alpha and its licence', () => {
  const html = renderPage(loadData());
  assert.ok(html.includes('https://memory-alpha.fandom.com/'));
  assert.ok(html.includes('creativecommons.org/licenses/by-nc/4.0/'));
});
