// Parsing helpers for Memory Alpha episode pages (MediaWiki wikitext). No network here, so it can be unit tested.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

// Memory Alpha category holding each series' episode pages.
const CATEGORIES = {
  TOS: 'TOS episodes', TAS: 'TAS episodes', TNG: 'TNG episodes', DS9: 'DS9 episodes', VOY: 'VOY episodes',
  ENT: 'ENT episodes', DIS: 'DIS episodes', PIC: 'PIC episodes', LD: 'LD episodes', PRO: 'PRO episodes', SNW: 'SNW episodes',
};

// Drop wiki markup: [[a|b]] -> b, [[a]] -> a, {{x|y}} -> y, <ref>…</ref>, other tags and bold/italic quotes.
function plain(s) {
  return String(s)
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\{\{(?:[^}|]*\|)*([^}|]*)\}\}/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// The fields of the page's {{sidebar episode|…}} infobox, keyed by lower-case name, with markup left in.
function sidebarFields(wikitext) {
  const start = wikitext.search(/\{\{\s*sidebar episode/i);
  if (start < 0) return {};
  let depth = 0, end = start;
  for (let i = start; i < wikitext.length - 1; i++) {
    const two = wikitext.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; i++; } else if (two === '}}' || two === ']]') { depth--; i++; if (depth === 0) { end = i + 1; break; } }
  }
  const body = wikitext.slice(start + 2, end - 2);
  // Split on top-level pipes only.
  const parts = []; let cur = ''; depth = 0;
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue; }
    if (body[i] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  parts.push(cur);
  const fields = {};
  for (const p of parts.slice(1)) {
    const m = p.match(/^\s*([\w ]+?)\s*=([\s\S]*)$/);
    if (m) fields[m[1].toLowerCase()] = m[2].trim();
  }
  return fields;
}

// "8 September 1966" (or ISO, or "September 8, 1966") -> "1966-09-08"; null when not parseable.
function parseAirDate(raw) {
  const s = plain(raw).toLowerCase();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2}) (\w+),? (\d{4})/) || s.match(/(\w+) (\d{1,2}),? (\d{4})/);
  if (!m) return null;
  const [day, month] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
  const mi = MONTHS.indexOf(month);
  if (mi < 0) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// In-universe year: from the infobox date, else from a five-digit (TNG-era) stardate, else null.
function parseYear(fields) {
  const date = plain(fields.date || fields.year || '');
  const y = date.match(/\b(2[0-9]\d\d|3[0-2]\d\d)\b/);
  if (y) return Number(y[1]);
  const sd = plain(fields.stardate || '').match(/\b(4\d{4}|5\d{4})(?:\.\d+)?\b/);
  if (sd) return 2323 + Math.floor(Number(sd[1]) / 1000);
  return null;
}

// Every link target on the page, without anchors, first letter upper-cased like MediaWiki does.
function linkTargets(wikitext) {
  const out = new Set();
  for (const m of wikitext.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
    const t = m[1].trim().replace(/_/g, ' ');
    out.add(t.charAt(0).toUpperCase() + t.slice(1));
  }
  return out;
}

// Text of the "Species" section(s) of the references, if the page has one.
function speciesSections(wikitext) {
  const re = /^(=+)\s*(?:Species|Species references)\s*\1\s*$/gim;
  const chunks = [];
  let m;
  while ((m = re.exec(wikitext))) {
    const rest = wikitext.slice(m.index + m[0].length);
    const next = rest.search(/^=+[^=].*=+\s*$/m);
    chunks.push(next < 0 ? rest : rest.slice(0, next));
  }
  return chunks.join('\n');
}

// Species (by aliens.json name) linked from the episode page. Links in a Species section count first;
// pages without one fall back to any link to a known species, or to its "<name> people" style variants.
function speciesIn(wikitext, names) {
  const section = speciesSections(wikitext);
  const targets = linkTargets(section || wikitext);
  const found = [];
  for (const n of names) {
    const variants = [n, `${n}s`, `${n} species`, `${n}s (species)`, `${n} (species)`];
    if (variants.some((v) => targets.has(v))) found.push(n);
  }
  return found;
}

// One episode record (or null if the page is not an episode of a known series).
function parseEpisode(title, wikitext, names, seriesId) {
  const f = sidebarFields(wikitext);
  const aired = parseAirDate(f.airdate || f['air date'] || '');
  if (!aired) return null;
  const season = (plain(f.season || '').match(/\d+/) || [])[0];
  const number = (plain(f.episode || f.number || '').match(/\d+/) || [])[0];
  const code = season && number ? `${season}x${String(number).padStart(2, '0')}` : (plain(f.production || '') || '?');
  return {
    series: seriesId,
    code,
    title: title.replace(/ \(episode\)$/, ''),
    aired,
    year: parseYear(f),
    aliens: speciesIn(wikitext, names),
  };
}

module.exports = { CATEGORIES, plain, sidebarFields, parseAirDate, parseYear, linkTargets, speciesIn, parseEpisode };
