const test = require('node:test');
const assert = require('node:assert');
const { loadData, validate, rank, renderPage } = require('../scripts/build');

test('data is valid', () => { validate(loadData()); });

test('rejects unknown series', () => {
  assert.throws(() => validate({ series: [{ id: 'TOS' }], aliens: [{ name: 'X', quadrant: 'Alpha', mainCast: { ZZZ: 'Someone' } }] }), /unknown series/);
});

test('ranks species seen in most series first', () => {
  const [first] = rank(loadData().aliens);
  assert.strictEqual(first.name, 'Human');
});

test('page has a row for every species', () => {
  const data = loadData();
  const html = renderPage(data);
  for (const a of data.aliens) assert.ok(html.includes(`>${a.name.replace("'", '&#39;')}</text>`), a.name);
});

const { orderEpisodes } = require('../scripts/build');

test('rejects episodes with unknown species', () => {
  const data = { series: [{ id: 'TOS' }], aliens: [{ name: 'Vulcan', quadrant: 'Alpha' }],
    episodes: [{ series: 'TOS', code: '1x01', title: 'T', aired: '1966-09-08', year: 2266, aliens: ['Zzz'] }] };
  assert.throws(() => validate(data), /unknown species/);
});

test('orders episodes by air date and in-universe year', () => {
  const { episodes } = loadData();
  assert.strictEqual(orderEpisodes(episodes, 'aired')[0].series, 'TOS');
  const universe = orderEpisodes(episodes, 'universe');
  for (let i = 1; i < universe.length; i++) assert.ok(universe[i - 1].year <= universe[i].year);
});

test('page has all nine views', () => {
  const html = renderPage(loadData());
  for (const v of ['series', 'seasons', 'aired', 'universe', 'pairs', 'variety', 'absences', 'mentions', 'quadrants']) assert.ok(html.includes(`<section class="view" data-view="${v}"`), v);
});

test('page credits Memory Alpha and its licence', () => {
  const html = renderPage(loadData());
  assert.ok(html.includes('https://memory-alpha.fandom.com/'));
  assert.ok(html.includes('creativecommons.org/licenses/by-nc/4.0/'));
});

const { derivePresence } = require('../scripts/build');

test('works out each level from the episodes a species is seen or mentioned in', () => {
  const ep = (code, aliens, mentioned = []) => ({ series: 'TOS', code, title: code, aired: '1966-09-08', year: 2266, aliens, mentioned });
  const episodes = [ep('1', ['A', 'B', 'C']), ep('2', ['A', 'B'], ['D']), ep('3', ['A', 'B']), ep('4', ['B']), ep('5', []), ep('6', []), ep('7', []), ep('8', [])];
  const aliens = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, quadrant: 'Alpha' }));
  aliens[2].mainCast = { TOS: 'Someone' };
  const p = Object.fromEntries(derivePresence({ series: [{ id: 'TOS' }], aliens, episodes }).map((a) => [a.name, a.presence.TOS]));
  assert.deepStrictEqual(p, { A: 2, B: 3, C: 3, D: 0, E: undefined });
});

test('marks mentioned-only species as hollow rings', () => {
  const html = renderPage(loadData());
  assert.ok(html.includes('class="named"'));
  assert.ok(html.includes('mentioned, never seen'));
});
