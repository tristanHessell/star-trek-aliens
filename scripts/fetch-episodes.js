#!/usr/bin/env node
// Fetches every episode of every series from Memory Alpha (memory-alpha.fandom.com) and writes data/episodes.json.
//
//   npm run fetch                                   # all series in data/series.json
//   npm run fetch -- --series TOS,TNG               # refresh only some series
//   npm run fetch -- --offline                      # re-parse the cached pages in .cache/ without the network
//
// Episode lists, codes and air dates come from Memory Alpha's EpisodeData modules; the in-universe year comes
// from each episode page's infobox, and species from the links in its Summary and References sections.
// Raw wikitext is cached in .cache/memory-alpha/ so re-runs are cheap and polite to the wiki.
// Behind an HTTPS proxy, Node's fetch needs NODE_USE_ENV_PROXY=1 (Node >= 22.21); `npm run fetch` sets it.
const fs = require('node:fs');
const path = require('node:path');
const { parseLuaTable, episodeIndex, parseEpisodePage } = require('./lib/memory-alpha');

const ROOT = path.join(__dirname, '..');
const API = 'https://memory-alpha.fandom.com/api.php';
const CACHE = path.join(ROOT, '.cache/memory-alpha');
const HEADERS = { 'User-Agent': 'star-trek-aliens-data-fetcher/1.0 (episode list for a visualisation)' };

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1]; };
const OFFLINE = args.includes('--offline');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(params, attempt = 1) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    if (attempt >= 4) throw new Error(`${url}: ${err.message}${err.cause ? ` (${err.cause.message})` : ''}`);
    await sleep(1000 * 2 ** attempt);
    return api(params, attempt + 1);
  }
}

const cacheFile = (title) => path.join(CACHE, `${encodeURIComponent(title)}.wiki`);

// Wikitext for each title (Map title -> text), following redirects; titles with no page are left out.
async function pages(titles) {
  const out = new Map();
  const missing = [];
  for (const t of titles) {
    if (fs.existsSync(cacheFile(t))) out.set(t, fs.readFileSync(cacheFile(t), 'utf8'));
    else missing.push(t);
  }
  if (OFFLINE || !missing.length) return out;
  fs.mkdirSync(CACHE, { recursive: true });
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const data = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: batch.join('|') });
    const hop = new Map([...(data.query.normalized || []), ...(data.query.redirects || [])].map((r) => [r.from, r.to]));
    const text = new Map(data.query.pages.filter((p) => p.revisions).map((p) => [p.title, p.revisions[0].slots.main.content]));
    for (const t of batch) {
      let final = t;
      for (let n = 0; n < 5 && hop.has(final); n++) final = hop.get(final);
      if (!text.has(final)) continue;
      fs.writeFileSync(cacheFile(t), text.get(final));
      out.set(t, text.get(final));
    }
    if (missing.length > 50) process.stderr.write(`  fetched ${Math.min(i + 50, missing.length)}/${missing.length}\n`);
    await sleep(500);
  }
  return out;
}

async function main() {
  const series = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/series.json'), 'utf8'));
  const { aliens } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/aliens.json'), 'utf8'));
  const names = aliens.map((a) => a.name);
  const { characters } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/characters.json'), 'utf8'));
  const wanted = opt('--series') ? opt('--series').split(',') : series.map((s) => s.id);
  const outFile = path.resolve(ROOT, opt('--out') || 'data/episodes.json');

  if (!OFFLINE) for (const k of ['CP', 'N', 'Y', 'M', 'D']) fs.rmSync(cacheFile(`Module:EpisodeData/${k}`), { force: true });
  const mods = await pages(['CP', 'N', 'Y', 'M', 'D'].map((k) => `Module:EpisodeData/${k}`));
  const tables = Object.fromEntries([...mods].map(([t, src]) => [t.split('/').pop(), parseLuaTable(src)]));
  if (Object.keys(tables).length < 5) throw new Error('Could not load Module:EpisodeData/{CP,N,Y,M,D}' + (OFFLINE ? '; run without --offline first' : ''));
  const index = episodeIndex(tables);

  const previous = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')).episodes : [];
  const episodes = previous.filter((e) => !wanted.includes(e.series));
  const warnings = [];

  for (const id of wanted) {
    const list = index.filter((e) => e.series === id);
    if (!list.length) { warnings.push(`${id}: no episodes in Module:EpisodeData/CP`); continue; }
    process.stderr.write(`${id}: ${list.length} episodes\n`);
    let texts = await pages(list.map((e) => `${e.title} (episode)`));
    const bare = list.filter((e) => !texts.has(`${e.title} (episode)`)).map((e) => e.title);
    const bareTexts = await pages(bare);
    const presence = Object.fromEntries(aliens.map((a) => [a.name, a.presence[id]]));
    const fallbackYear = series.find((s) => s.id === id).inUniverse?.[0] ?? null;
    for (const e of list) {
      const text = texts.get(`${e.title} (episode)`) ?? bareTexts.get(e.title);
      if (!text) { warnings.push(`${id} ${e.code} "${e.title}": no episode page found, skipped`); continue; }
      const { year, aliens: found } = parseEpisodePage(text, names, characters);
      const dropped = found.filter((a) => !presence[a]);
      if (dropped.length) warnings.push(`${id} ${e.code} "${e.title}": dropped ${dropped.join(', ')} (not listed for ${id} in aliens.json)`);
      const ep = { series: id, code: e.code, title: e.title, aired: e.aired, year: year ?? fallbackYear, aliens: found.filter((a) => presence[a]) };
      if (year == null) ep.yearEstimated = true;
      if (ep.year == null) { warnings.push(`${id} ${e.code} "${e.title}": no in-universe year, skipped`); continue; }
      episodes.push(ep);
    }
  }

  episodes.sort((a, b) => a.aired.localeCompare(b.aired) || a.series.localeCompare(b.series) || a.code.localeCompare(b.code));
  const note = 'Generated by scripts/fetch-episodes.js from Memory Alpha (memory-alpha.fandom.com, CC BY-NC). aired = original air date; year = in-universe year from the episode infobox (yearEstimated: true means the series\' first in-universe year was used). aliens = species from aliens.json linked from the episode summary, cast or references (directly or via a character in characters.json), so a species may be named rather than seen.';
  fs.writeFileSync(outFile, `{\n  "_note": ${JSON.stringify(note)},\n  "episodes": [\n${episodes.map((e) => `    ${JSON.stringify(e)}`).join(',\n')}\n  ]\n}\n`);
  for (const w of warnings) process.stderr.write(`warning: ${w}\n`);
  console.log(`Wrote ${episodes.length} episodes to ${path.relative(ROOT, outFile)} (${warnings.length} warnings)`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
