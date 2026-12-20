const test = require('node:test');
const assert = require('node:assert');
const { sidebarFields, parseAirDate, parseYear, speciesIn, parseEpisode } = require('../scripts/lib/memory-alpha');

const PAGE = `{{realworld}}
{{sidebar episode
| image = Balance.jpg
| series = [[Star Trek: The Original Series|TOS]]
| season = 1
| episode = 14
| production = 6149-09
| airdate = [[15 December]] [[1966]]
| teleplay = [[Paul Schneider]]
| stardate = 1709.1
| date = [[2266]]
}}
Kirk duels a [[Romulan]] commander.
== Links and references ==
=== Species ===
[[Romulan]]s; [[Vulcan]]s; [[human]]; [[Gorn|lizards]]
=== Other references ===
[[Klingon]]; [[Neutral Zone]]`;

const NAMES = ['Vulcan', 'Romulan', 'Klingon', 'Gorn', 'Ferengi'];

test('reads the episode infobox', () => {
  const f = sidebarFields(PAGE);
  assert.strictEqual(f.season, '1');
  assert.strictEqual(f.episode, '14');
  assert.strictEqual(f.date, '[[2266]]');
});

test('parses air dates in several formats', () => {
  assert.strictEqual(parseAirDate('[[15 December]] [[1966]]'), '1966-12-15');
  assert.strictEqual(parseAirDate('September 28, 1987'), '1987-09-28');
  assert.strictEqual(parseAirDate('2017-09-24'), '2017-09-24');
  assert.strictEqual(parseAirDate('TBA'), null);
});

test('works out the in-universe year from the date or the stardate', () => {
  assert.strictEqual(parseYear({ date: '[[2266]]' }), 2266);
  assert.strictEqual(parseYear({ stardate: '41153.7' }), 2364);
  assert.strictEqual(parseYear({ stardate: 'Unknown' }), null);
});

test('takes species from the Species section only', () => {
  assert.deepStrictEqual(speciesIn(PAGE, NAMES), ['Vulcan', 'Romulan', 'Gorn']);
});

test('falls back to page links without a Species section', () => {
  assert.deepStrictEqual(speciesIn('A [[Ferengi]] and some [[Klingons]].', NAMES), ['Klingon', 'Ferengi']);
});

test('builds an episode record', () => {
  assert.deepStrictEqual(parseEpisode('Balance of Terror (episode)', PAGE, NAMES, 'TOS'), {
    series: 'TOS', code: '1x14', title: 'Balance of Terror', aired: '1966-12-15', year: 2266, aliens: ['Vulcan', 'Romulan', 'Gorn'],
  });
});
