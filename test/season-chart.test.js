const test = require('node:test');
const assert = require('node:assert');
const { loadData } = require('../scripts/build');
const { packEpisodes, unpackEpisodes, locate, moveFrom, placeIn } = require('../scripts/lib/episode-chart');
const { groupSeasons, layoutSeasons, renderSeasons, describeSeason, shade } = require('../scripts/lib/season-chart');

const ep = (series, code, aired, aliens, mentioned = []) => ({ series, code, title: code, aired, year: 2266, aliens, mentioned });
const small = groupSeasons(unpackEpisodes(packEpisodes({
  series: [{ id: 'NEW', name: 'New' }, { id: 'OLD', name: 'Old' }],
  aliens: [{ name: 'Andorian', quadrant: 'Alpha' }, { name: 'Romulan', quadrant: 'Beta' }, { name: 'Unused', quadrant: 'Alpha' }],
  episodes: [
    ep('NEW', '1x01', '1990-01-01', ['Romulan']),
    ep('OLD', '1x01', '1966-01-01', ['Romulan'], ['Andorian']), ep('OLD', '1x02', '1967-01-01', [], ['Romulan']),
    ep('OLD', '10x01', '1976-01-01', ['Andorian', 'Romulan']), ep('OLD', '2x01', '1968-01-01', ['Romulan']),
    ep('OLD', '0x01', '1988-01-01', ['Andorian']),
  ],
}, { Alpha: '#00f', Beta: '#f00' })));

test('orders seasons by series debut, then season number', () => {
  assert.deepStrictEqual(small.seasons.map((s) => `${s.series} ${s.number}`), ['OLD 0', 'OLD 1', 'OLD 2', 'OLD 10', 'NEW 1']);
});

test('counts every episode of the real data once', () => {
  const { series, aliens, episodes } = loadData();
  const { seasons } = groupSeasons(unpackEpisodes(packEpisodes({ series, aliens, episodes }, {})));
  assert.strictEqual(seasons.reduce((n, s) => n + s.total, 0), episodes.length);
  assert.deepStrictEqual([...new Set(seasons.map((s) => s.series))], series.map((s) => s.id));
  for (const a of aliens) {
    assert.strictEqual(seasons.reduce((n, s) => n + (s.seen[a.name] || 0), 0), episodes.filter((e) => e.aliens.includes(a.name)).length, a.name);
  }
});

test('ranks species by episodes seen in and leaves out absent ones', () => {
  assert.deepStrictEqual(layoutSeasons(small).rows.map((r) => [r.name, r.seen]), [['Romulan', 4], ['Andorian', 2]]);
  assert.deepStrictEqual(layoutSeasons(small, { series: ['NEW'] }).rows.map((r) => r.name), ['Romulan']);
});

test('shades cells by share and rings mentioned-only ones', () => {
  const html = renderSeasons(layoutSeasons(small));
  assert.ok(html.includes(`fill-opacity="${shade(0.5)}"`));
  assert.strictEqual(html.match(/<circle class="named"/g).length, 1);
  assert.ok(shade(0) < shade(0.02) && shade(1) === 1);
});

test('describes cells, species and seasons', () => {
  const c = layoutSeasons(small);
  assert.strictEqual(describeSeason(c, { row: 0, col: 1 }), 'Romulan in Old season 1: seen in 1 of 2 episodes (50%), mentioned only in 1 more');
  assert.strictEqual(describeSeason(c, { row: 1, col: 1 }), 'Andorian in Old season 1: mentioned in 1 of 2 episodes, never seen');
  assert.strictEqual(describeSeason(c, { row: 1, col: -1 }), 'Andorian: seen in 2 episodes across 2 seasons: OLD 0 (100%), OLD 10 (100%)');
  assert.strictEqual(describeSeason(c, { row: -1, col: 1 }), 'Old season 1: 2 episodes, aired 1966–1967. Episodes seen in: Romulan 1. Mentioned only: Andorian 1, Romulan 1');
  assert.match(describeSeason(c, { row: -1, col: 0 }), /^Old pilot \(season 0\): 1 episode, aired 1988\./);
});

test('works with the episode charts\' pointer, keyboard and filter code', () => {
  const c = layoutSeasons(small), only = layoutSeasons(small, { series: ['NEW'] });
  assert.deepStrictEqual(locate(c, c.left + 1.5 * c.cell, c.top + 1), { row: 0, col: 1 });
  assert.deepStrictEqual(moveFrom(c, { row: 1, col: 1 }, 'ArrowRight'), { row: 1, col: 3 });
  assert.deepStrictEqual(placeIn(c, only, { row: 0, col: 4 }), { row: 0, col: 0 });
  assert.strictEqual(placeIn(c, only, { row: 0, col: 1 }), null);
});
