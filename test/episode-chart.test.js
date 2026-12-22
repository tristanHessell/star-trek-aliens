const test = require('node:test');
const assert = require('node:assert');
const { loadData, renderPage } = require('../scripts/build');
const { packEpisodes, unpackEpisodes, layoutChart, renderChart, locate, boxOf, describe, moveFrom } = require('../scripts/lib/episode-chart');

const COLOURS = { Alpha: '#00f', Beta: '#f00' };
const ep = (code, year, aliens, mentioned = []) => ({ series: 'TOS', code, title: `T${code}`, aired: `1966-09-0${code}`, year, aliens, mentioned });
const small = {
  series: [{ id: 'TOS', name: 'The Original Series' }],
  aliens: [{ name: 'Andorian', quadrant: 'Alpha' }, { name: 'Romulan', quadrant: 'Beta' }, { name: 'Unused', quadrant: 'Alpha' }],
  episodes: [ep('1', 2268, ['Romulan']), ep('2', 2267, [], ['Andorian']), ep('3', 2266, ['Romulan'], ['Andorian'])],
};
const chartOf = (order) => layoutChart(unpackEpisodes(packEpisodes(small, COLOURS)), order);
const embedded = (html) => JSON.parse(html.match(/<script type="application\/json" id="episodes">([\s\S]*?)<\/script>/)[1]);

test('embedded data matches the episode data', () => {
  const data = loadData();
  const { episodes } = unpackEpisodes(embedded(renderPage(data)));
  const names = Object.fromEntries(data.series.map((s) => [s.id, s.name]));
  assert.deepStrictEqual(episodes, data.episodes.map((e) => ({
    series: e.series, seriesName: names[e.series], code: e.code, title: e.title, aired: e.aired, year: e.year,
    yearEstimated: !!e.yearEstimated, aliens: e.aliens, mentioned: e.mentioned || [],
  })));
});

test('embedded data cannot close its script element', () => {
  const data = loadData();
  const title = '</script><b>';
  const html = renderPage({ ...data, episodes: [{ ...data.episodes[0], title }] });
  assert.strictEqual(embedded(html).episodes[0][2], title);
});

test('draws one dot or ring for each species in each episode', () => {
  const data = loadData();
  const svg = renderChart(layoutChart(unpackEpisodes(packEpisodes(data, COLOURS)), 'aired'));
  const drawn = (paths) => paths.reduce((n, p) => n + p.match(/M/g).length, 0);
  const total = (f) => data.episodes.reduce((n, e) => n + f(e).length, 0);
  assert.strictEqual(drawn(svg.match(/<path d="M[^"]*" fill=/g)), total((e) => e.aliens));
  assert.strictEqual(drawn(svg.match(/<path class="named" d="M[^"]*"/g)), total((e) => (e.mentioned || []).filter((n) => !e.aliens.includes(n))));
});

test('page and charts stay light', () => {
  const data = loadData();
  assert.ok(Buffer.byteLength(renderPage(data)) < 250_000);
  for (const order of ['aired', 'universe']) {
    const svg = renderChart(layoutChart(unpackEpisodes(packEpisodes(data, COLOURS)), order));
    assert.ok(svg.match(/<[a-z]/g).length < 1000, order);
  }
});

test('finds what is at a point, and nothing in gaps or outside', () => {
  const c = chartOf('aired');
  assert.deepStrictEqual(c.rows.map((r) => r.name), ['Romulan', 'Andorian']);
  for (const place of [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: -1, col: 2 }, { row: 1, col: -1 }]) {
    const b = boxOf(c, place);
    assert.deepStrictEqual(locate(c, b.x, b.y), place);
    assert.deepStrictEqual(locate(c, b.x + b.width - 0.1, b.y + b.height - 0.1), place);
  }
  const gap = boxOf(c, { row: 0, col: 1 });
  assert.strictEqual(locate(c, gap.x + 1, gap.y + 1), null);
  for (const [x, y] of [[-1, 80], [c.width, 80], [130, 0], [130, c.height], [5, c.top - 5]]) assert.strictEqual(locate(c, x, y), null);
});

test('describes dots, episodes and species', () => {
  const c = chartOf('aired');
  assert.strictEqual(describe(c, { row: 1, col: 1 }), 'Andorian mentioned in TOS 2 "T2" (aired 1966-09-02, set in 2267)');
  assert.strictEqual(describe(c, { row: -1, col: 2 }), 'The Original Series 3 "T3": aired 1966-09-03, set in 2266. Seen: Romulan. Mentioned: Andorian');
  assert.strictEqual(describe(c, { row: 0, col: -1 }), 'Romulan: seen in 2: TOS 1, TOS 3; mentioned only in 0: none');
  assert.strictEqual(chartOf('universe').eps[0].code, '3');
});

test('arrow keys step between marked episodes and keep their column', () => {
  const c = chartOf('aired');
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: -1 }, 'ArrowRight'), { row: 0, col: 0 });
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: 0 }, 'ArrowRight'), { row: 0, col: 2 });
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: 2 }, 'ArrowRight'), { row: 0, col: 2 });
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: 0 }, 'ArrowDown'), { row: 1, col: 1 });
  assert.deepStrictEqual(moveFrom(c, { row: 1, col: 1 }, 'ArrowUp', 0), { row: 0, col: 0 });
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: 0 }, 'ArrowUp'), { row: -1, col: 0 });
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: 2 }, 'Home'), { row: 0, col: -1 });
  assert.strictEqual(moveFrom(c, { row: 0, col: 0 }, 'Tab'), null);
});
