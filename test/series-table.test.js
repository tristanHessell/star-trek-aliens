const { test } = require('node:test');
const assert = require('node:assert');
const { loadData, renderPage } = require('../scripts/build');
const { esc } = require('../scripts/lib/episode-chart');
const { derivePresence } = require('../scripts/lib/series-chart');
const { WORDS } = require('../scripts/lib/series-table');

test('the built page says each species\' level in each series, without JavaScript', () => {
  const data = loadData();
  const html = renderPage(data).replace(/<script[\s\S]*?<\/script>/g, '');
  const tables = html.match(/<table>[\s\S]*?<\/table>/g);
  assert.strictEqual(tables?.length, 1);
  const [head, ...rows] = [...tables[0].matchAll(/<tr>(.*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((c) => c[1]));
  assert.deepStrictEqual(head.slice(2), data.series.map((s) => `${s.id}<small>${s.name}</small>`));
  assert.strictEqual(rows.length, data.aliens.length);
  const byName = new Map(rows.map(([name, quadrant, ...cells]) => [name, { quadrant, cells }]));
  for (const a of derivePresence(data)) {
    const row = byName.get(esc(a.name));
    assert.strictEqual(row.quadrant, a.quadrant === '—' ? 'None' : a.quadrant, a.name);
    assert.deepStrictEqual(row.cells, data.series.map((s) => (s.id in a.presence ? WORDS[a.presence[s.id]] : '–')), a.name);
  }
  assert.strictEqual(byName.get('Ferengi').cells[data.series.findIndex((s) => s.id === 'DS9')], 'Central');
});
