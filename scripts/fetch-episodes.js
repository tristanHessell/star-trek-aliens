#!/usr/bin/env node
// Fetches every episode of every series from Memory Alpha (memory-alpha.fandom.com) and writes data/episodes.json.
//
//   npm run fetch                                   # all series in data/series.json
//   npm run fetch -- --series TOS,TNG               # refresh only some series
//   npm run fetch -- --offline                      # re-parse the cached pages in .cache/ without the network
//   npm run fetch -- --allow-drops                  # write the result even if counts fell sharply
//
// Episode lists, codes and air dates come from Memory Alpha's EpisodeData modules; the in-universe year comes
// from each episode page's infobox, and species from its links: Summary and cast lists for seen, References for mentioned.
// Every fetch downloads the current pages. A copy is kept in .cache/ for --offline, which is the only thing that reads it.
// Behind an HTTPS proxy, Node's fetch needs --use-env-proxy (Node >= 22.21 or >= 24.5); `npm run fetch` passes it.
const fs = require('node:fs');
const path = require('node:path');
const { sharpDrops } = require('./lib/check-counts');
const { parseLuaTable, episodeIndex, parseEpisodePage, charactersToLookUp, characterSpecies } = require('./lib/memory-alpha');

const ROOT = path.join(__dirname, '..');
const API = 'https://memory-alpha.fandom.com/api.php';
const CACHE = path.join(ROOT, '.cache/memory-alpha');
const HEADERS = { 'User-Agent': 'star-trek-aliens-data-fetcher/1.0 (episode list for a visualisation)' };

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1]; };
const OFFLINE = args.includes('--offline');
// Year of the nearest episode in the same season that has its own year (earlier episodes win ties).
function seasonYear(all, ep) {
  const [season, num] = ep.code.split('x').map(Number);
  const dated = all.filter((o) => o.year != null && Number(o.code.split('x')[0]) === season)
    .map((o) => ({ year: o.year, d: Math.abs(Number(o.code.split('x')[1]) - num), before: Number(o.code.split('x')[1]) < num }))
    .sort((a, b) => a.d - b.d || b.before - a.before);
  return dated[0]?.year ?? null;
}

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

// Species of each character page (Map title -> species names, or null when the page gives none). Only the
// result is cached, in .cache/character-species.json, not the pages themselves: there are thousands.
const SPECIES_CACHE = path.join(ROOT, '.cache/character-species.json');
async function characterSpeciesMap(titles, names, characters) {
  const cache = fs.existsSync(SPECIES_CACHE) ? JSON.parse(fs.readFileSync(SPECIES_CACHE, 'utf8')) : {};
  if (!OFFLINE && titles.length) process.stderr.write(`characters: reading ${titles.length} pages\n`);
  for (let i = 0; !OFFLINE && i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const data = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: batch.join('|') });
    const hop = new Map([...(data.query.normalized || []), ...(data.query.redirects || [])].map((r) => [r.from, r.to]));
    const text = new Map(data.query.pages.filter((p) => p.revisions).map((p) => [p.title, p.revisions[0].slots.main.content]));
    for (const t of batch) {
      let final = t;
      for (let n = 0; n < 5 && hop.has(final); n++) final = hop.get(final);
      cache[t] = characterSpecies(final, text.get(final) ?? '', names, characters, t);
    }
    if ((i / 50) % 20 === 19) process.stderr.write(`  ${Math.min(i + 50, titles.length)}/${titles.length}\n`);
    fs.mkdirSync(path.dirname(SPECIES_CACHE), { recursive: true });
    fs.writeFileSync(SPECIES_CACHE, JSON.stringify(cache));
    await sleep(500);
  }
  return new Map(titles.filter((t) => cache[t]?.length).map((t) => [t, cache[t]]));
}

const cacheFile = (title) => path.join(CACHE, `${encodeURIComponent(title)}.wiki`);

// Wikitext for each title (Map title -> text), following redirects; titles with no page are left out.
async function pages(titles) {
  const out = new Map();
  if (OFFLINE) {
    for (const t of titles) if (fs.existsSync(cacheFile(t))) out.set(t, fs.readFileSync(cacheFile(t), 'utf8'));
    return out;
  }
  fs.mkdirSync(CACHE, { recursive: true });
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const data = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: batch.join('|') });
    const hop = new Map([...(data.query.normalized || []), ...(data.query.redirects || [])].map((r) => [r.from, r.to]));
    const text = new Map(data.query.pages.filter((p) => p.revisions).map((p) => [p.title, p.revisions[0].slots.main.content]));
    for (const t of batch) {
      let final = t;
      for (let n = 0; n < 5 && hop.has(final); n++) final = hop.get(final);
      if (!text.has(final)) { fs.rmSync(cacheFile(t), { force: true }); continue; }
      fs.writeFileSync(cacheFile(t), text.get(final));
      out.set(t, text.get(final));
    }
    if (titles.length > 50) process.stderr.write(`  fetched ${Math.min(i + 50, titles.length)}/${titles.length}\n`);
    await sleep(500);
  }
  return out;
}

async function main() {
  const series = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/series.json'), 'utf8'));
  const { aliens } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/aliens.json'), 'utf8'));
  const names = aliens.map((a) => a.name);
  const { overrides } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/episode-overrides.json'), 'utf8'));
  const { characters } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/characters.json'), 'utf8'));
  const wanted = opt('--series') ? opt('--series').split(',') : series.map((s) => s.id);
  const outFile = path.resolve(ROOT, opt('--out') || 'data/episodes.json');

  const mods = await pages(['CP', 'N', 'Y', 'M', 'D'].map((k) => `Module:EpisodeData/${k}`));
  const tables = Object.fromEntries([...mods].map(([t, src]) => [t.split('/').pop(), parseLuaTable(src)]));
  if (Object.keys(tables).length < 5) throw new Error('Could not load Module:EpisodeData/{CP,N,Y,M,D}' + (OFFLINE ? '; run without --offline first' : ''));
  const index = episodeIndex(tables);

  const old = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { episodes: [] };
  const previous = old.episodes;
  const episodes = previous.filter((e) => !wanted.includes(e.series));
  const warnings = [];

  // Load the episode pages of every series first, even for --series: which characters count depends on all the cast lists.
  const loaded = [], others = [];
  for (const id of new Set([...wanted, ...series.map((s) => s.id)])) {
    const list = index.filter((e) => e.series === id);
    const isWanted = wanted.includes(id);
    if (!list.length && isWanted) warnings.push(`${id}: no episodes in Module:EpisodeData/CP`);
    if (!list.length) continue;
    process.stderr.write(`${id}: ${list.length} episodes${isWanted ? '' : ' (cast lists only)'}\n`);
    const texts = await pages(list.map((e) => `${e.title} (episode)`));
    const bare = list.filter((e) => !texts.has(`${e.title} (episode)`)).map((e) => e.title);
    const bareTexts = await pages(bare);
    (isWanted ? loaded : others).push({ id, list: list.map((e) => ({ ...e, text: texts.get(`${e.title} (episode)`) ?? bareTexts.get(e.title) })) });
  }

  // Character -> species: read from each character's page, with data/characters.json taking precedence.
  const textsOf = (groups) => groups.flatMap(({ list }) => list.map((e) => e.text).filter(Boolean));
  const unread = others.flatMap(({ list }) => list).filter((e) => !e.text).length;
  if (unread) warnings.push(`${unread} episode pages of other series not read, so characters from them may be missed${OFFLINE ? '; run once without --offline' : ''}`);
  const castTitles = charactersToLookUp(textsOf(loaded), textsOf([...loaded, ...others]));
  const looked = await characterSpeciesMap(castTitles.filter((t) => !(t in characters)), names, characters);
  const speciesOf = { ...Object.fromEntries(looked), ...characters };
  process.stderr.write(`characters: ${looked.size} of ${castTitles.length} cast pages are a tracked species\n`);

  for (const { id, list } of loaded) {
    const fallbackYear = series.find((s) => s.id === id).inUniverse?.[0] ?? null;
    const parsed = [];
    for (const e of list) {
      if (!e.text) { warnings.push(`${id} ${e.code} "${e.title}": no episode page found, skipped`); continue; }
      const { year, aliens: seen, mentioned } = parseEpisodePage(e.text, names, speciesOf);
      parsed.push({ series: id, code: e.code, title: e.title, aired: e.aired, year, aliens: seen, mentioned });
    }
    for (const ep of parsed) {
      const key = `${id} ${ep.code}`;
      if (overrides[key]) { ep.year = overrides[key].year; continue; }
      if (ep.year != null) continue;
      // No date on the page: take the year of the nearest dated episode in the same season.
      ep.year = seasonYear(parsed, ep) ?? fallbackYear;
      ep.yearEstimated = true;
      warnings.push(`${key} "${ep.title}": no in-universe year on the page, estimated ${ep.year}`);
    }
    episodes.push(...parsed.filter((ep) => ep.year != null));
  }

  episodes.sort((a, b) => a.aired.localeCompare(b.aired) || a.series.localeCompare(b.series) || a.code.localeCompare(b.code));
  for (const w of warnings) process.stderr.write(`warning: ${w}\n`);

  // Compare with the data already here, and leave it alone if this fetch found much less.
  const dataFile = path.join(ROOT, 'data/episodes.json');
  const current = fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')).episodes : [];
  const drops = sharpDrops(current, episodes, wanted);
  for (const d of drops) process.stderr.write(`${args.includes('--allow-drops') ? 'warning' : 'error'}: ${d}\n`);
  if (drops.length && !args.includes('--allow-drops')) {
    throw new Error('Nothing written: the fetch found much less than data/episodes.json has, so Memory Alpha\'s pages may have changed. If the drop is right, rerun with --allow-drops.');
  }

  // When the episodes last changed, not when they were last fetched, so a fetch that finds nothing new leaves the file as it was.
  const unchanged = old.updated && JSON.stringify(episodes) === JSON.stringify(previous);
  const updated = unchanged ? old.updated : `${new Date().toISOString().slice(0, 19)}Z`;
  const note = 'Generated by scripts/fetch-episodes.js from Memory Alpha (memory-alpha.fandom.com, CC BY-NC). updated = when the episodes below last changed (UTC). aired = original air date; year = in-universe year from the episode infobox (yearEstimated: true means the page gives no date and the year of the nearest dated episode in the same season was used; data/episode-overrides.json takes precedence). aliens = species from aliens.json seen in the episode: linked from the episode page summary or cast lists, directly or via a character, whose species is read from their own page (data/characters.json overrides it), or a subspecies. mentioned = species linked only from its References, so named or shown on a display rather than seen.';
  fs.writeFileSync(outFile, `{\n  "_note": ${JSON.stringify(note)},\n  "updated": ${JSON.stringify(updated)},\n  "episodes": [\n${episodes.map((e) => `    ${JSON.stringify(e)}`).join(',\n')}\n  ]\n}\n`);
  console.log(`Wrote ${episodes.length} episodes to ${path.relative(ROOT, outFile)} (${warnings.length} warnings)`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
