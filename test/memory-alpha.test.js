const test = require('node:test');
const assert = require('node:assert');
const { sidebarFields, parseAirDate, parseYear, speciesIn, parseLuaTable, episodeIndex, parseEpisodePage, castCharacters, characterSpecies } = require('../scripts/lib/memory-alpha');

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
| date = 1709.2 ([[2266]])
}}
== Summary ==
Kirk duels a [[Romulan]] commander while [[Spock]] watches.
== Background information ==
Compare the [[Klingon]]s.
== Links and references ==
=== Starring ===
[[Leonard Nimoy]] as [[Spock]]
=== References ===
[[Romulan]]s; [[human]]; [[Gorn|lizards]]`;

const NAMES = ['Vulcan', 'Romulan', 'Klingon', 'Gorn', 'Ferengi'];

test('reads the episode infobox', () => {
  const f = sidebarFields(PAGE);
  assert.strictEqual(f.season, '1');
  assert.strictEqual(f.episode, '14');
  assert.strictEqual(f.date, '1709.2 ([[2266]])');
});

test('parses air dates in several formats', () => {
  assert.strictEqual(parseAirDate('[[15 December]] [[1966]]'), '1966-12-15');
  assert.strictEqual(parseAirDate('September 28, 1987'), '1987-09-28');
  assert.strictEqual(parseAirDate('2017-09-24'), '2017-09-24');
  assert.strictEqual(parseAirDate('TBA'), null);
});

test('works out the in-universe year from the date or the stardate', () => {
  assert.strictEqual(parseYear({ date: '2124.5 ([[2267]])' }), 2267);
  assert.strictEqual(parseYear({ date: '[[2266]]' }), 2266);
  assert.strictEqual(parseYear({ stardate: '41153.7' }), 2364);
  assert.strictEqual(parseYear({ date: "''Unknown'' ([[alternate timeline|alternate]] [[1944]])" }), 1944);
  assert.strictEqual(parseYear({ date: '[[1968]]' }), 1968);
  assert.strictEqual(parseYear({ date: '62314.8' }), 2385);
  assert.strictEqual(parseYear({ stardate: 'Unknown' }), null);
});

test('splits species seen in the summary or cast from species only named in References', () => {
  assert.deepStrictEqual(speciesIn(PAGE, NAMES), { aliens: ['Romulan'], mentioned: ['Gorn'] });
});

test('counts species through linked characters', () => {
  assert.deepStrictEqual(speciesIn(PAGE, NAMES, { Spock: 'Vulcan' }), { aliens: ['Vulcan', 'Romulan'], mentioned: ['Gorn'] });
});

test('counts unnamed background characters as seen, and LCARS references as named', () => {
  const page = `== Links and references ==
=== Background characters ===
* [[Unnamed Ferengis|Ferengi waiter]]
=== References ===
[[Klingon]]
==== LCARS references ====
[[Gorn]]
=== External links ===
[[Vulcan]]`;
  assert.deepStrictEqual(speciesIn(page, NAMES), { aliens: ['Ferengi'], mentioned: ['Klingon', 'Gorn'] });
});

test('falls back to page links without a Summary or References section', () => {
  assert.deepStrictEqual(speciesIn('A [[Ferengi]] and some [[Klingons]].', NAMES), { aliens: ['Klingon', 'Ferengi'], mentioned: [] });
});

test('reads Lua data modules', () => {
  assert.deepStrictEqual(parseLuaTable('return {\n\t["Mudd\'s Women"] = 1966,\n\t["The Cage"] = "0x01",\n}'), { "Mudd's Women": 1966, 'The Cage': '0x01' });
  assert.deepStrictEqual(parseLuaTable('return {\n\tTOS = {\n\t\t"The Cage",\n\t\t"Arena",\n\t},\n}'), { TOS: ['The Cage', 'Arena'] });
});

test('builds the episode index and page records', () => {
  const index = episodeIndex({ CP: { TOS: ['Arena', 'Unaired'] }, N: { Arena: '1x19' }, Y: { Arena: 1967 }, M: { Arena: 1 }, D: { Arena: 19 } });
  assert.deepStrictEqual(index, [{ series: 'TOS', title: 'Arena', code: '1x19', aired: '1967-01-19' }]);
  assert.deepStrictEqual(parseEpisodePage(PAGE, NAMES, { Spock: 'Vulcan' }), { year: 2266, aliens: ['Vulcan', 'Romulan'], mentioned: ['Gorn'] });
});

test('lists the characters in cast lists, not the actors', () => {
  const page = `== Summary ==
[[Odo]] talks.
== Links and references ==
=== Starring ===
* [[Rene Auberjonois]] as [[Odo]]
* [[Dee Bradley Baker]] as
** [[Murf]]
=== Background characters ===
* [[Unnamed Ferengis|Ferengi waiter]]
=== References ===
[[Klingon]]`;
  assert.deepStrictEqual(castCharacters(page), ['Odo', 'Murf', 'Unnamed Ferengis']);
});

test("reads a character's species from their page, ignoring qualifiers in brackets", () => {
  const sidebar = (species) => `{{sidebar individual\n| species = ${species}\n}}`;
  const names = ['Vulcan', 'Borg', 'Gorn', 'Bajoran', 'Cardassian', 'Xindi'];
  assert.deepStrictEqual(characterSpecies('Spock', sidebar('[[Vulcan]]/[[Human]] [[hybrid]]'), names), ['Vulcan']);
  assert.deepStrictEqual(characterSpecies('Tora Ziyal', sidebar('[[Cardassian]]-[[Bajoran]] hybrid'), names), ['Bajoran', 'Cardassian']);
  assert.deepStrictEqual(characterSpecies('Jean-Luc Picard', sidebar('[[Human]] {{small|(with residual [[Borg]] DNA)}}'), names), []);
  assert.deepStrictEqual(characterSpecies('Marie Batel', sidebar('[[Human]] (later [[hybrid]]ized with [[Gorn]])'), names), []);
  assert.deepStrictEqual(characterSpecies('Guarg', sidebar('[[Xindi-Reptilian]]'), names, { 'Xindi-Reptilian': 'Xindi' }), ['Xindi']);
  assert.deepStrictEqual(characterSpecies('Bajoran DS9 deputy 011', 'No sidebar.', names), ['Bajoran']);
  assert.strictEqual(characterSpecies('Ayala', 'No sidebar.', names), null);
});

test('reads the species of unnamed characters from the link, or the shared page it leads to', () => {
  const names = ['Vulcan', 'Klingon', 'Andorian', 'Bajoran', 'Xindi', 'Q'];
  const via = (link, title, text = 'A list with no sidebar.') => characterSpecies(title, text, names, {}, link);
  assert.deepStrictEqual(via('Klingon 24th criminal 001', 'Unnamed Klingons (24th century)'), ['Klingon']);
  assert.deepStrictEqual(via('Cerritos Andorian ops ensign 001', 'Unnamed USS Cerritos operations personnel'), ['Andorian']);
  assert.deepStrictEqual(via('Xindi-Insectoid delegate 1', 'Unnamed Xindi-Insectoids'), ['Xindi']);
  assert.deepStrictEqual(via("Bareil's aide 001", 'Unnamed Bajorans'), ['Bajoran']);
  assert.strictEqual(via('Brikar ensign 001', 'Unnamed USS Dauntless personnel'), null);
  assert.strictEqual(via("Q'mau", "Q'mau"), null);
  assert.deepStrictEqual(via('Vulcan impostor', 'Someone', '{{sidebar individual\n| species = [[Klingon]]\n}}'), ['Klingon'], 'a species field comes first');
});

test('counts a character of mixed heritage as each species', () => {
  const r = speciesIn('== Summary ==\n[[Tora Ziyal]] smiles.', ['Bajoran', 'Cardassian'], { 'Tora Ziyal': ['Cardassian', 'Bajoran'] });
  assert.deepStrictEqual(r, { aliens: ['Bajoran', 'Cardassian'], mentioned: [] });
});

const { charactersToLookUp } = require('../scripts/lib/memory-alpha');

test('looks up crossover characters from the cast lists of other series', () => {
  const cast = (...names) => `== Links and references ==\n=== Starring ===\n${names.map((n) => `* [[Actor]] as [[${n}]]`).join('\n')}\n`;
  const prodigy = `== Summary ==\n[[Dal R'El]] meets [[Worf]] near [[Tars Lamora]].\n${cast("Dal R'El")}`;
  const tng = cast('Worf', 'Data');
  assert.deepStrictEqual(charactersToLookUp([prodigy], [prodigy, tng]), ["Dal R'El", 'Worf']);
  assert.deepStrictEqual(charactersToLookUp([prodigy, tng], [prodigy, tng]), ["Dal R'El", 'Worf', 'Data']);
});

const { linkTargets } = require('../scripts/lib/memory-alpha');

test('reads links written with the dis template', () => {
  const text = '{{dis|Lewis|Enterprise}}, {{Dis|USS Enterprise|NCC-1701-D|Enterprise}}, {{ dis | trill | species }}, {{class|Miranda}}, [[Spock#Early life|him]]';
  assert.deepStrictEqual([...linkTargets(text)], ['Lewis (Enterprise)', 'USS Enterprise (NCC-1701-D)', 'Trill (species)', 'Spock']);
});
