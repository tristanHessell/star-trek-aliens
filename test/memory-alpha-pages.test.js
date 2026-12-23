// Checks the parser against real wikitext: short excerpts of Memory Alpha pages in test/fixtures/memory-alpha, credited
// in its README. The expected answers come from reading the pages, not from running the parser.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parseLuaTable, episodeIndex, parseEpisodePage, castCharacters, charactersToLookUp, characterSpecies } = require('../scripts/lib/memory-alpha');

const DIR = path.join(__dirname, 'fixtures/memory-alpha');
const page = (name) => fs.readFileSync(path.join(DIR, `${name}.wiki`), 'utf8');
const NAMES = ['Vulcan', 'Klingon', 'Romulan', 'Andorian', 'Tellarite', 'Orion', 'Ferengi', 'Trill', 'Borg', 'Bajoran', 'Cardassian', 'Gorn', 'Talaxian', 'Q'];
const speciesOf = (title, name) => characterSpecies(title, page(`character-${name}`), NAMES);

test('real character pages: species, with mixed heritage counted as each and qualifiers left out', () => {
  assert.deepStrictEqual(speciesOf('Worf', 'worf'), ['Klingon']);
  assert.deepStrictEqual(speciesOf('Spock', 'spock'), ['Vulcan']);
  assert.deepStrictEqual(speciesOf('Tora Ziyal', 'tora-ziyal'), ['Bajoran', 'Cardassian']);
  assert.deepStrictEqual(speciesOf('Neelix', 'neelix'), ['Talaxian']);
  assert.deepStrictEqual(speciesOf('Agnes Jurati', 'agnes-jurati'), ['Borg']);
  assert.deepStrictEqual(speciesOf('Jean-Luc Picard', 'jean-luc-picard'), [], 'not Borg, for "with residual Borg DNA"');
  assert.deepStrictEqual(speciesOf('Marie Batel', 'marie-batel'), [], 'not Gorn, for "later hybridized with Gorn"');
});

test('real episode pages: in-universe year', () => {
  const year = (name) => parseEpisodePage(page(`episode-${name}`), NAMES, {}).year;
  assert.strictEqual(year('balance-of-terror'), 2266, 'the year, not the stardate 1709.2');
  assert.strictEqual(year('the-best-of-both-worlds'), 2366);
  assert.strictEqual(year('temporal-mechanics-101'), 2436, 'the date, not the other date');
  assert.strictEqual(year('supernova-part-1'), 2384, 'a year without a link');
  assert.strictEqual(year('in-the-cradle-of-vexilon'), 2381, 'worked out from stardate 58759.1');
  assert.strictEqual(year('cracked-mirror'), null, 'an empty date');
});

test('real episode pages: species seen and mentioned', () => {
  const characters = { Spock: speciesOf('Spock', 'spock'), Worf: speciesOf('Worf', 'worf'), 'Jean-Luc Picard': speciesOf('Jean-Luc Picard', 'jean-luc-picard') };
  const species = (name) => { const { aliens, mentioned } = parseEpisodePage(page(`episode-${name}`), NAMES, characters); return { aliens, mentioned }; };
  // The commander's own page isn't among the excerpts, so here Romulans are only in the References.
  assert.deepStrictEqual(species('balance-of-terror'), { aliens: ['Vulcan'], mentioned: ['Romulan'] });
  assert.deepStrictEqual(species('the-best-of-both-worlds'), { aliens: ['Klingon', 'Borg'], mentioned: [] });
  assert.deepStrictEqual(species('temporal-mechanics-101'), { aliens: ['Klingon'], mentioned: [] });
  // "Gorn trading vessel" is a ship, and Klingons are in the References too but were already seen.
  assert.deepStrictEqual(species('supernova-part-1'), { aliens: ['Vulcan', 'Klingon', 'Ferengi'], mentioned: ['Andorian', 'Tellarite', 'Trill'] });
});

test('real episode pages: characters in the cast lists, not the actors', () => {
  assert.deepStrictEqual(castCharacters(page('episode-balance-of-terror')), ['James T. Kirk', 'Spock', 'Romulan 23rd commander 001', 'Decius', 'Fields', 'Hadley', 'Bobby']);
  assert.deepStrictEqual(castCharacters(page('episode-supernova-part-1')), ['Rok-Tahk', 'Murf', 'Dauntless Bolian command ensign 001', 'Dauntless Orion sciences ensign 001']);
});

test('real episode pages: finds a crossover character in another series\' cast list', () => {
  const [prodigy, tng] = ['temporal-mechanics-101', 'the-best-of-both-worlds'].map((n) => page(`episode-${n}`));
  assert.ok(!castCharacters(prodigy).includes('Worf'));
  assert.ok(charactersToLookUp([prodigy], [prodigy, tng]).includes('Worf'));
});

// Known gap: {{dis|Stiles|Lieutenant}} is how Memory Alpha links to "Stiles (Lieutenant)". See docs/KNOWN-ISSUES.md.
test('real episode pages: characters linked with the {{dis}} template', { todo: 'the parser reads only [[links]]' }, () => {
  assert.ok(castCharacters(page('episode-balance-of-terror')).includes('Stiles (Lieutenant)'));
});

test('real data modules: episode list, codes and air dates', () => {
  const tables = Object.fromEntries(['CP', 'N', 'Y', 'M', 'D'].map((k) => [k, parseLuaTable(page(`module-${k.toLowerCase()}`))]));
  assert.deepStrictEqual(episodeIndex(tables), [
    { series: 'TOS', title: "Mudd's Women", code: '1x03', aired: '1966-10-13' },
    { series: 'TNG', title: 'Encounter at Farpoint', code: '1x01/02', aired: '1987-09-28' },
    { series: 'TNG', title: 'The Best of Both Worlds', code: '3x26', aired: '1990-06-18' },
    { series: 'TNG', title: 'The Best of Both Worlds, Part II', code: '4x01', aired: '1990-09-24' },
  ]);
});

test('every excerpt is credited', () => {
  const credits = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
  for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith('.wiki'))) assert.match(credits, new RegExp(`\\| \`${f}\` \\| \\[.+\\]\\(https://memory-alpha\\.fandom\\.com/wiki/.+oldid=\\d+\\) \\|`), f);
});
