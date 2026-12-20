#!/usr/bin/env node
// Fetches every episode of every series from Memory Alpha (memory-alpha.fandom.com) and writes data/episodes.json.
//
//   node scripts/fetch-episodes.js                 # all series in data/series.json
//   node scripts/fetch-episodes.js --series TOS,TNG
//   node scripts/fetch-episodes.js --offline       # re-parse the cached pages in .cache/ without the network
//
// Raw page wikitext is cached in .cache/memory-alpha/ so re-runs are cheap and polite to the wiki.
const fs = require('node:fs');
const path = require('node:path');
const { CATEGORIES, parseEpisode } = require('./lib/memory-alpha');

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
    if (attempt >= 4) throw new Error(`${url}: ${err.message}`);
    await sleep(1000 * 2 ** attempt);
    return api(params, attempt + 1);
  }
}

async function categoryMembers(category) {
  const titles = [];
  let cont = {};
  do {
    const data = await api({ action: 'query', list: 'categorymembers', cmtitle: `Category:${category}`, cmnamespace: '0', cmlimit: '500', ...cont });
    titles.push(...data.query.categorymembers.map((m) => m.title));
    cont = data.continue || null;
  } while (cont);
  return titles;
}

const cacheFile = (title) => path.join(CACHE, `${encodeURIComponent(title)}.wiki`);

async function pages(titles) {
  const out = new Map();
  const missing = [];
  for (const t of titles) {
    if (fs.existsSync(cacheFile(t))) out.set(t, fs.readFileSync(cacheFile(t), 'utf8'));
    else missing.push(t);
  }
  if (OFFLINE) return out;
  fs.mkdirSync(CACHE, { recursive: true });
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const data = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: batch.join('|') });
    for (const p of data.query.pages) {
      const text = p.revisions?.[0]?.slots?.main?.content;
      if (!text) continue;
      fs.writeFileSync(cacheFile(p.title), text);
      out.set(p.title, text);
    }
    process.stderr.write(`  fetched ${Math.min(i + 50, missing.length)}/${missing.length}\n`);
    await sleep(500);
  }
  return out;
}

async function main() {
  const series = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/series.json'), 'utf8'));
  const { aliens } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/aliens.json'), 'utf8'));
  const names = aliens.map((a) => a.name);
  const wanted = opt('--series') ? opt('--series').split(',') : series.map((s) => s.id);
  const outFile = path.join(ROOT, opt('--out') || 'data/episodes.json');
  const listFile = path.join(CACHE, 'categories.json');
  const lists = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : {};

  // Keep episodes of series not being refreshed.
  const previous = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')).episodes : [];
  const episodes = previous.filter((e) => !wanted.includes(e.series));
  const warnings = [];

  for (const id of wanted) {
    const category = CATEGORIES[id];
    if (!category) throw new Error(`No Memory Alpha category known for series "${id}"`);
    process.stderr.write(`${id}: listing ${category}\n`);
    if (!OFFLINE || !lists[id]) {
      if (OFFLINE) throw new Error(`${id}: no cached episode list; run without --offline first`);
      lists[id] = await categoryMembers(category);
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(listFile, JSON.stringify(lists, null, 1));
    }
    const texts = await pages(lists[id]);
    const presence = Object.fromEntries(aliens.map((a) => [a.name, a.presence[id]]));
    const span = series.find((s) => s.id === id);
    let n = 0;
    for (const [title, text] of texts) {
      const ep = parseEpisode(title, text, names, id);
      if (!ep) continue;
      // Species we don't list for this series at all are usually passing references; drop and report them.
      const dropped = ep.aliens.filter((a) => !presence[a]);
      if (dropped.length) warnings.push(`${id} ${ep.code} "${ep.title}": dropped ${dropped.join(', ')} (not listed for ${id} in aliens.json)`);
      ep.aliens = ep.aliens.filter((a) => presence[a]);
      if (ep.year == null) { ep.year = span.inUniverse?.[0] ?? null; ep.yearEstimated = true; }
      if (ep.year == null) { warnings.push(`${id} ${ep.code} "${ep.title}": no in-universe year, skipped`); continue; }
      episodes.push(ep);
      n++;
    }
    process.stderr.write(`${id}: ${n} episodes\n`);
  }

  episodes.sort((a, b) => a.aired.localeCompare(b.aired) || a.series.localeCompare(b.series) || a.code.localeCompare(b.code));
  const note = 'Generated by scripts/fetch-episodes.js from Memory Alpha (CC BY-NC). aired = original air date; year = in-universe year (yearEstimated: true means the series\' first in-universe year was used). aliens = species from aliens.json linked from the episode page.';
  const body = `{\n  "_note": ${JSON.stringify(note)},\n  "episodes": [\n${episodes.map((e) => `    ${JSON.stringify(e)}`).join(',\n')}\n  ]\n}\n`;
  fs.writeFileSync(outFile, body);
  for (const w of warnings) process.stderr.write(`warning: ${w}\n`);
  console.log(`Wrote ${episodes.length} episodes to ${path.relative(ROOT, outFile)} (${warnings.length} warnings)`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
