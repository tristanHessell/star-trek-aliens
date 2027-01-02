const test = require('node:test');
const assert = require('node:assert');
const { loadData, renderPage, QUADRANT_COLOURS: COLOURS } = require('../scripts/build');
const { packEpisodes, unpackEpisodes, layoutChart, renderChart, locate, placeIn, scrollFor, boxOf, describe, moveFrom } = require('../scripts/lib/episode-chart');

const ep = (code, year, aliens, mentioned = []) => ({ series: 'TOS', code, title: `T${code}`, aired: `1966-09-0${code}`, year, aliens, mentioned });
const small = {
  series: [{ id: 'TOS', name: 'The Original Series' }],
  aliens: [{ name: 'Andorian', quadrant: 'Alpha' }, { name: 'Romulan', quadrant: 'Beta' }, { name: 'Unused', quadrant: 'Alpha' }],
  episodes: [ep('1', 2268, ['Romulan']), ep('2', 2267, [], ['Andorian']), ep('3', 2266, ['Romulan'], ['Andorian'])],
};
const smallData = unpackEpisodes(packEpisodes(small, COLOURS));
const chartOf = (order, view) => layoutChart(smallData, order, view);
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
  assert.ok(Buffer.byteLength(renderPage(data)) < 200_000);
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

test('a tap in a gap snaps to the nearest dot in its row, within reach', () => {
  const c = chartOf('aired', { zoom: 2 });
  const gap = boxOf(c, { row: 0, col: 1 });
  assert.deepStrictEqual(locate(c, gap.x + 2, gap.y + 5, 22), { row: 0, col: 0 });
  assert.deepStrictEqual(locate(c, gap.x + 22, gap.y + 5, 22), { row: 0, col: 2 });
  assert.strictEqual(locate(c, gap.x + 12, gap.y + 5, 10), null);
  assert.strictEqual(locate(c, gap.x + 12, gap.y + 5), null);
});

test('filters to one series, dropping species not in it', () => {
  const data = loadData();
  const all = unpackEpisodes(packEpisodes(data, COLOURS));
  for (const s of data.series) {
    const eps = data.episodes.filter((e) => e.series === s.id);
    const c = layoutChart(all, 'universe', { series: [s.id] });
    assert.strictEqual(c.eps.length, eps.length);
    const species = new Set(eps.flatMap((e) => [...e.aliens, ...(e.mentioned || [])]));
    assert.deepStrictEqual(c.rows.map((r) => r.name).sort(), [...species].sort());
    assert.ok(renderChart(c).includes(`>${s.id}</text>`), `${s.id} is labelled`);
  }
});

test('filters to any number of series, in episode order', () => {
  const all = unpackEpisodes(packEpisodes(loadData(), COLOURS));
  const c = layoutChart(all, 'aired', { series: ['VOY', 'TOS', 'DS9'] });
  assert.deepStrictEqual(c.eps, layoutChart(all, 'aired').eps.filter((e) => ['TOS', 'DS9', 'VOY'].includes(e.series)));
  assert.ok(renderChart(c).includes('by The Original Series, Deep Space Nine, Voyager episode'));
  assert.strictEqual(layoutChart(all, 'aired', { series: [] }).eps.length, all.episodes.length);
});

test('zooming and filtering keep the selection and the place on screen', () => {
  const all = unpackEpisodes(packEpisodes(loadData(), COLOURS));
  const from = layoutChart(all, 'aired'), to = layoutChart(all, 'aired', { zoom: 2 });
  const at = { row: 1, col: [...from.rows[1].marks.keys()][200] };
  const middle = (c, p) => boxOf(c, p).x + c.cell / 2;
  // Just clear of the names, which cover the left end of the view.
  const gap = from.left + 10, scroll = middle(from, at) - gap;
  assert.deepStrictEqual(placeIn(from, to, at), at);
  assert.strictEqual(middle(to, at) - scrollFor(from, to, scroll, 360, at), gap);
  // With nothing selected in view, the episode in the middle stays there.
  const x = scrollFor(from, to, 1000, 360, null) + (from.left + 360) / 2;
  assert.strictEqual(Math.floor((x - to.left) / to.cell), Math.floor((1000 + (from.left + 360) / 2 - from.left) / from.cell));
  assert.strictEqual(scrollFor(from, to, 0, 360, null), 0);
  const { series } = from.eps[at.col];
  const same = layoutChart(all, 'aired', { series: [series] }), other = layoutChart(all, 'aired', { series: [series === 'TOS' ? 'TNG' : 'TOS'] });
  assert.strictEqual(describe(same, placeIn(from, same, at)), describe(from, at));
  assert.strictEqual(placeIn(from, other, at), null);
  assert.strictEqual(scrollFor(from, other, scroll, 360, at), 0);
});

test('names every species in a strip of its own, apart from the plot', () => {
  const c = chartOf('aired');
  const [names, plot] = renderChart(c).split('<svg class="plot"');
  for (const r of c.rows) {
    assert.ok(names.includes(`>${r.name}</text>`), r.name);
    assert.ok(!plot.includes(`>${r.name}</text>`), r.name);
  }
});

test('an episode hidden behind the names does not count as on screen', () => {
  const from = chartOf('aired'), to = chartOf('aired', { zoom: 2 });
  // Scrolled so that episode 0 is under the names: the view keeps the episode in the middle, here the last, instead.
  const x = boxOf(from, { row: 0, col: 0 }).x + from.cell / 2 - 10;
  assert.strictEqual(scrollFor(from, to, x, 300, { row: 0, col: 0 }), scrollFor(from, to, x, 300, null));
});

test('every episode can be traced to a label of its own series', () => {
  const all = unpackEpisodes(packEpisodes(loadData(), COLOURS));
  for (const order of ['aired', 'universe']) {
    for (const zoom of [0, 1, 2]) {
      const { eps, cell, lanes } = layoutChart(all, order, { zoom });
      eps.forEach((e, col) => {
        const before = lanes.labels.filter((l) => l.lane === lanes.laneOf[col] && l.col <= col);
        const label = before.reduce((a, b) => (b.col > a.col ? b : a));
        assert.strictEqual(label.series, e.series, `${order} ${zoom}: ${e.series} ${e.code}`);
      });
      // Labels in a lane don't overlap.
      for (let lane = 0; lane < lanes.count; lane++) {
        const xs = lanes.labels.filter((l) => l.lane === lane).map((l) => l.col * cell).sort((a, b) => a - b);
        xs.slice(1).forEach((x, i) => assert.ok(x - xs[i] >= 28, `${order} ${zoom}: labels at ${xs[i]} and ${x}`));
      }
      assert.ok(lanes.count <= 4, `${order} ${zoom}: ${lanes.count} lanes`);
    }
  }
  assert.strictEqual(layoutChart(all, 'universe', { series: ['TNG'] }).lanes.count, 1);
});
