const test = require('node:test');
const assert = require('node:assert');
const { loadData } = require('../scripts/build');
const { packEpisodes, unpackEpisodes } = require('../scripts/lib/episode-chart');
const { layoutLeaning, locateDot, dotBox, moveDot, dotIn, renderLeaning, describeLeaning } = require('../scripts/lib/leaning-chart');

const real = () => {
  const data = loadData();
  return unpackEpisodes(packEpisodes(data, Object.fromEntries(data.aliens.map((a) => [a.quadrant, '#123456']))));
};
const ep = (series, code, aired, aliens) => ({ series, seriesName: `The ${series}`, code, aired, aliens, mentioned: ['D'] });
const small = {
  aliens: [['Human', 'Alpha'], ['A', 'Alpha'], ['B', 'Beta'], ['G', 'Gamma'], ['D', 'Delta'], ['Q', '—']].map(([name, quadrant]) => ({ name, quadrant, colour: '#123456' })),
  episodes: [
    ep('NEW', '1x01', '1990-01-01', ['Human', 'D', 'B']), ep('NEW', '2x01', '1991-01-01', ['Human', 'Q', 'G']), ep('NEW', '3x01', '1992-01-01', ['Human']),
    ep('OLD', '1x01', '1966-01-01', ['Human', 'A']),
  ],
};
const all = layoutLeaning(small), one = layoutLeaning(small, { series: ['NEW'] });

test('places series by their non-human species with a home quadrant', () => {
  assert.deepStrictEqual(all.rows.map((r) => [r.name, r.whole.x, r.whole.y, r.whole.total]), [['OLD', 0, 0, 1], ['NEW', 2 / 3, 2 / 3, 3]]);
  assert.deepStrictEqual([all.average.x, all.average.y], [0.5, 0.5]);
  assert.deepStrictEqual(all.rows.map((r) => r.dots.map((d) => d.corner)), [['Alpha'], ['Delta']]);
});

test('adds the seasons with something to count when series are picked, without moving anything', () => {
  assert.deepStrictEqual(one.rows.map((r) => r.dots.map((d) => d.season)), [[undefined, 1, 2]]);
  assert.deepStrictEqual(one.rows[0].dots[0], all.rows[1].dots[0]);
});

test('finds dots, their boxes and the same dot in another layout', () => {
  const d = one.rows[0].dots[2];
  assert.deepStrictEqual(locateDot(one, d.cx + 2, d.cy), { row: 0, col: 2 });
  assert.strictEqual(locateDot(one, 0, 0), null);
  const box = dotBox(one, { row: 0, col: 2 });
  assert.strictEqual(box.x + box.width / 2, d.cx);
  assert.deepStrictEqual(dotIn(all, one, { row: 1, col: 0 }), { row: 0, col: 0 });
  assert.strictEqual(dotIn(all, one, { row: 0, col: 0 }), null);
  assert.strictEqual(dotIn(one, all, { row: 0, col: 2 }), null);
});

test('moves between series and seasons with the keyboard', () => {
  assert.deepStrictEqual(moveDot(one, { row: 0, col: 0 }, 'ArrowRight'), { row: 0, col: 1 });
  assert.deepStrictEqual(moveDot(one, { row: 0, col: 2 }, 'ArrowRight'), { row: 0, col: 2 });
  assert.deepStrictEqual(moveDot(all, { row: 0, col: 0 }, 'ArrowDown'), { row: 1, col: 0 });
  assert.deepStrictEqual(moveDot(all, { row: 0, col: 0 }, 'ArrowUp'), { row: 0, col: 0 });
  assert.strictEqual(moveDot(all, { row: 0, col: 0 }, 'a'), null);
});

test('describes a series and a season', () => {
  assert.strictEqual(describeLeaning(all, { row: 0, col: 0 }), 'The OLD: in the Alpha corner. 1 non-human appearance: Alpha 100%');
  assert.strictEqual(describeLeaning(one, { row: 0, col: 1 }), 'The NEW season 1: in the Beta corner. 2 non-human appearances: Delta 50%, Beta 50%');
});

test('puts series of the real data inside the plot', () => {
  const data = real(), ids = loadData().series.map((s) => s.id);
  for (const series of [[], ['DS9'], ids]) for (const space of [320, 960]) for (const even of [false, true]) {
    const c = layoutLeaning(data, { series, space, even });
    assert.ok(c.width <= Math.max(space, 344));
    assert.deepStrictEqual(c.rows.map((r) => r.name), series.length ? series : ids);
    for (const d of c.rows.flatMap((r) => r.dots)) assert.ok(d.cx > c.left && d.cx < c.left + c.plot && d.cy > 0 && d.cy < c.height);
    assert.ok(!/NaN|undefined/.test(renderLeaning(c)));
  }
});

test('has one scale along each axis when even, with the lines still at the average', () => {
  const data = real(), centred = layoutLeaning(data), c = layoutLeaning(data, { even: true });
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ${b}`);
  near(c.px(0.2) - c.px(0.1), c.px(0.7) - c.px(0.6));
  near(c.py(0.1) - c.py(0.2), c.py(0.4) - c.py(0.5));
  near(c.midX, c.px(c.average.x));
  near(centred.midX, centred.left + centred.plot / 2);
  assert.deepStrictEqual(c.rows.map((r) => r.dots[0].corner), centred.rows.map((r) => r.dots[0].corner));
});
