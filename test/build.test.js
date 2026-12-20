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
