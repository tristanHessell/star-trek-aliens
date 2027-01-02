const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

// Runs the real script in a scratch copy of the project, with fetch() answered from a pretend wiki (title -> wikitext).
function project(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-episodes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data'));
  const write = (file, value) => fs.writeFileSync(path.join(dir, file), typeof value === 'string' ? value : JSON.stringify(value));
  write('data/series.json', [{ id: 'TNG', name: 'The Next Generation' }]);
  write('data/aliens.json', { aliens: ['Klingon', 'Vulcan', 'Trill'].map((name) => ({ name, quadrant: 'Alpha' })) });
  write('data/episode-overrides.json', { overrides: {} });
  write('data/characters.json', { characters: {} });
  write('wiki.js', `const fs = require('node:fs');
    globalThis.fetch = async (url) => {
      if (process.argv.includes('--offline')) throw new Error('used the network');
      const wiki = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(dir, 'wiki.json'))}, 'utf8'));
      const pages = new URL(url).searchParams.get('titles').split('|').map((title) => (title in wiki ? { title, revisions: [{ slots: { main: { content: wiki[title] } } }] } : { title, missing: true }));
      return { ok: true, json: async () => ({ query: { pages } }) };
    };`);
  return (wiki, ...args) => {
    write('wiki.json', wiki);
    const run = spawnSync(process.execPath, ['-r', path.join(dir, 'wiki.js'), path.join(dir, 'scripts/fetch-episodes.js'), ...args], { encoding: 'utf8' });
    assert.strictEqual(run.status, 0, run.stderr);
    return JSON.parse(fs.readFileSync(path.join(dir, 'data/episodes.json'), 'utf8'));
  };
}

const wiki = (summary, species) => ({
  'Module:EpisodeData/CP': 'return { TNG = { "Pilot" } }',
  'Module:EpisodeData/N': 'return { ["Pilot"] = "1x01" }',
  'Module:EpisodeData/Y': 'return { ["Pilot"] = 1987 }',
  'Module:EpisodeData/M': 'return { ["Pilot"] = 9 }',
  'Module:EpisodeData/D': 'return { ["Pilot"] = 28 }',
  'Pilot (episode)': `{{sidebar episode\n| date = [[2364]]\n}}\n== Summary ==\n${summary}\n== Links and references ==\n* [[Actor]] as [[Someone]]\n`,
  Someone: `{{sidebar individual\n| species = [[${species}]]\n}}`,
});

test('a fetch picks up edited pages, and --offline reuses the last copy', (t) => {
  const run = project(t);
  assert.deepStrictEqual(run(wiki('A [[Vulcan]].', 'Klingon')).episodes[0].aliens, ['Klingon', 'Vulcan']);
  const edited = wiki('Nobody.', 'Trill');
  assert.deepStrictEqual(run(edited, '--offline').episodes[0].aliens, ['Klingon', 'Vulcan']);
  assert.deepStrictEqual(run(edited, '--allow-drops').episodes[0].aliens, ['Trill']);
  assert.deepStrictEqual(run(edited, '--offline').episodes[0].aliens, ['Trill']);
});

test('the updated time changes only when the episodes do', (t) => {
  const run = project(t), file = (data) => JSON.stringify(data);
  const first = run(wiki('A [[Vulcan]].', 'Klingon'));
  assert.match(first.updated, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  // Times are to the second, so wait for the next one.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
  assert.strictEqual(file(run(wiki('A [[Vulcan]].', 'Klingon'))), file(first));
  assert.ok(run(wiki('A [[Vulcan]].', 'Trill')).updated > first.updated);
});
