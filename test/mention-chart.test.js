const test = require('node:test');
const assert = require('node:assert');
const { locate, moveFrom } = require('../scripts/lib/episode-chart');
const { layoutMentions, renderMentions, describeMentions } = require('../scripts/lib/mention-chart');

const ep = (series, aliens, mentioned = []) => ({ series, seriesName: series, aliens, mentioned });
const small = {
  aliens: ['A', 'B', 'C', 'Z'].map((name) => ({ name, quadrant: 'Beta', colour: '#0000ff' })),
  episodes: [ep('ONE', ['A'], ['B']), ep('ONE', ['A', 'B']), ep('TWO', ['A'], ['B', 'C']), ep('TWO', ['A'], ['B'])],
};
const c = layoutMentions(small);

test('puts the species most often only mentioned first, and leaves out absent ones', () => {
  assert.deepStrictEqual(c.rows.map((r) => [r.name, r.seen.length, r.mentioned.length, r.share]), [['C', 0, 1, 1], ['B', 1, 3, 0.75], ['A', 4, 0, 0]]);
  assert.deepStrictEqual(layoutMentions(small, { series: ['ONE'] }).rows.map((r) => r.name), ['B', 'A']);
});

test('draws a filled bar for seen and a hollow one for mentioned', () => {
  const html = renderMentions(c);
  assert.strictEqual(html.match(/height="11" rx="2" fill="#0000ff"/g).length, 2);
  assert.strictEqual(html.match(/class="named"/g).length, 2);
});

test('describes a species by series', () => {
  assert.strictEqual(describeMentions(c, { row: 1, col: 0 }), 'B: seen in 1 episode (ONE 1); only mentioned in 3 episodes (TWO 2, ONE 1). 75% of their episodes only mention them');
  assert.match(describeMentions(c, { row: 0, col: -1 }), /^C: never seen; only mentioned in 1 episode/);
  assert.match(describeMentions(c, { row: 2, col: 0 }), /; never only mentioned\. 0%/);
});

test('picks a species anywhere along its row', () => {
  assert.deepStrictEqual(locate(c, c.left + 700, c.top + c.row + 1), { row: 1, col: 0 });
  assert.deepStrictEqual(moveFrom(c, { row: 0, col: 0 }, 'ArrowDown'), { row: 1, col: 0 });
});
