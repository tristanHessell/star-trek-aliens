const test = require('node:test');
const assert = require('node:assert');
const { loadData, QUADRANT_COLOURS } = require('../scripts/build');
const { packEpisodes, unpackEpisodes, locate, moveFrom } = require('../scripts/lib/episode-chart');
const { derivePresence, layoutSeries, renderSeries, describeSeries } = require('../scripts/lib/series-chart');

const ep = (series, code, aliens, mentioned = []) => ({ series, code, title: code, aired: '1966-09-08', year: 2266, aliens, mentioned });
const small = layoutSeries(unpackEpisodes(packEpisodes({
  series: [{ id: 'OLD', name: 'Old', start: 1966, end: 1969 }, { id: 'NEW', name: 'New', start: 2022, end: null }],
  aliens: [{ name: 'Ocampa', quadrant: 'Delta', mainCast: { NEW: 'Kes' } }, { name: "Jem'Hadar", quadrant: 'Gamma' }],
  episodes: [ep('OLD', '1', ["Jem'Hadar"]), ep('NEW', '1', ["Jem'Hadar", 'Ocampa']), ep('NEW', '2', [], ["Jem'Hadar"]), ep('NEW', '3', []), ep('OLD', '2', [], ['Ocampa'])],
}, { Delta: '#ffaa00', Gamma: '#00aa00' })));
const real = layoutSeries(unpackEpisodes(packEpisodes(loadData(), QUADRANT_COLOURS)));

test('works out each level from the episodes a species is seen or mentioned in', () => {
  const eps = [['A', 'B', 'C'], ['A', 'B'], ['A', 'B'], ['B'], [], [], [], []].map((seen, i) => ep('TOS', String(i), seen, i === 1 ? ['D'] : []));
  const aliens = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, quadrant: 'Alpha' }));
  aliens[2].mainCast = { TOS: 'Someone' };
  const p = Object.fromEntries(derivePresence({ series: [{ id: 'TOS' }], aliens, episodes: eps }).map((a) => [a.name, a.presence.TOS]));
  assert.deepStrictEqual(p, { A: 2, B: 3, C: 3, D: 0, E: undefined });
});

test('has a row for every species, with those seen in most series first', () => {
  const { aliens } = loadData(), html = renderSeries(real);
  assert.strictEqual(real.rows[0].name, 'Human');
  for (const a of aliens) assert.ok(html.includes(`>${a.name.replace("'", '&#39;')}</text>`), a.name);
});

test('never shrinks below full size, so its labels stay readable on phones', () => {
  const html = renderSeries(real);
  assert.ok(html.startsWith(`<div class="chart fit" style="min-width:${real.width}px">`));
  assert.ok(html.includes(`viewBox="0 0 ${real.width} ${real.height}"`));
});

test('is a single tab stop', () => {
  assert.strictEqual(renderSeries(real).match(/tabindex/g).length, 1);
});

test('describes cells, species and series', () => {
  const [jem, ocampa] = ["Jem'Hadar", 'Ocampa'].map((n) => small.rows.findIndex((r) => r.name === n));
  assert.strictEqual(describeSeries(small, { row: ocampa, col: 0 }), 'Ocampa in Old: mentioned, never seen (seen in 0 of 2 episodes, mentioned only in 1 more)');
  assert.strictEqual(describeSeries(small, { row: ocampa, col: 1 }), 'Ocampa in New: main cast / central (seen in 1 of 3 episodes; main cast: Kes)');
  assert.strictEqual(describeSeries(small, { row: jem, col: 1 }), "Jem'Hadar in New: occasional (seen in 1 of 3 episodes, mentioned only in 1 more)");
  assert.strictEqual(describeSeries(small, { row: ocampa, col: -1 }), 'Ocampa: OLD (mentioned only), NEW (main cast / central)');
  assert.strictEqual(describeSeries(small, { row: -1, col: 1 }), 'New (2022–present)');
});

test('marks mentioned-only species as hollow rings', () => {
  assert.strictEqual(renderSeries(small).match(/<circle class="named"/g).length, 1);
});

test('every cell can be reached, even where a species is absent', () => {
  const row = real.rows.findIndex((r) => [...r.marks.values()].some((m) => !('level' in m)));
  const col = [...real.rows[row].marks].find(([, m]) => !('level' in m))[0];
  assert.deepStrictEqual(locate(real, real.left + (col + 0.5) * real.cell, real.top + (row + 0.5) * real.row), { row, col });
  assert.deepStrictEqual(moveFrom(real, { row, col: col - 1 }, 'ArrowRight'), { row, col });
  assert.match(describeSeries(real, { row, col }), / not in /);
});

test('names each quadrant by letter as well as colour, and never fades a dot', () => {
  const html = renderSeries(real), letters = [...html.matchAll(/class="letter"[^>]*>(.)</g)].map((m) => m[1]);
  assert.deepStrictEqual(letters, real.rows.map((r) => (r.quadrant === '—' ? 'X' : r.quadrant[0])));
  assert.ok(!html.includes('fill-opacity'));
});
