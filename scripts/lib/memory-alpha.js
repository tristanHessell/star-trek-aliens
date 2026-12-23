// Parsing helpers for Memory Alpha episode pages (MediaWiki wikitext). No network here, so it can be unit tested.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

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

// In-universe year: a linked year in the infobox date ("1709.2 ([[2266]])", "[[1944]]"), else a plain year,
// else a five-digit (TNG-era onwards) stardate in the date or stardate field, else null.
function parseYear(fields) {
  const raw = fields.date || fields.year || '';
  // Linked years first, since four-digit TOS stardates look like years.
  const linked = raw.match(/\[\[([1-3]\d{3})(?:\|[^\]]*)?\]\]/);
  if (linked) return Number(linked[1]);
  const y = plain(raw).replace(/\d+\.\d+/g, '').match(/\b([1-3]\d{3})\b/);
  if (y) return Number(y[1]);
  const sd = plain(`${raw} ${fields.stardate || ''}`).match(/\b([4-6]\d{4})(?:\.\d+)?\b/);
  if (sd) return 2323 + Math.floor(Number(sd[1]) / 1000);
  return null;
}

// Every link target on the page, without anchors, first letter upper-cased like MediaWiki does. {{dis|Stiles|Lieutenant}}
// is a link to "Stiles (Lieutenant)"; a third part, if any, is only the text to show.
function linkTargets(wikitext) {
  const out = new Set();
  const text = wikitext.replace(/\{\{\s*dis\s*\|([^{}|]+)\|([^{}|]+)(?:\|[^{}]*)?\}\}/gi, (_, name, which) => `[[${name.trim()} (${which.trim()})]]`);
  for (const m of text.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
    const t = m[1].trim().replace(/_/g, ' ');
    out.add(t.charAt(0).toUpperCase() + t.slice(1));
  }
  return out;
}

// Split a page into where it shows what is on screen and where it lists what is only named. "seen" is the Summary
// and the "Links and references" cast lists (starring, guests, background characters); "named" is its References
// section (and subsections such as "LCARS references"). Quotes, background notes and external links are left out.
function storySections(wikitext) {
  const heads = [...wikitext.matchAll(/^(=+)\s*(.+?)\s*\1\s*$/gm)].map((m) => ({ level: m[1].length, name: m[2].toLowerCase(), at: m.index, body: m.index + m[0].length }));
  const until = (i, pred) => { const n = heads.slice(i + 1).find(pred); return n ? n.at : undefined; };
  const seen = [], named = [];
  heads.forEach((h, i) => {
    if (h.name === 'summary') seen.push(wikitext.slice(h.body, until(i, (n) => n.level <= h.level)));
    else if (h.name === 'links and references') {
      // Cast lists: from the heading up to its References or External links subsection.
      seen.push(wikitext.slice(h.body, until(i, (n) => n.level <= h.level || /references$|external links/.test(n.name))));
    } else if (h.name === 'references' || (h.name.endsWith(' references') && h.level > 2)) {
      named.push(wikitext.slice(h.body, until(i, (n) => n.level <= h.level)));
    }
  });
  return { seen: seen.join('\n'), named: named.join('\n') };
}

// Species (by aliens.json name) that a page title stands for: the species page itself or one of its plural or
// "(species)" forms.
function speciesNamed(title, names) {
  return names.filter((n) => [n, `${n}s`, `${n} (species)`, `${n}s (species)`].includes(title));
}

// Species (by aliens.json name) that a title names as a whole word: "Cerritos Andorian ops ensign 001" is Andorian, and
// "Unnamed Klingons (24th century)" Klingon, but "Q'mau" is not Q.
function speciesInTitle(title, names) {
  return names.filter((n) => new RegExp(`(^|[\\s(-])${n}s?(?=$|[\\s)-])`).test(title));
}

// Character pages linked from an episode's cast lists: links after "as" ("[[Actor]] as [[Character]]"), on
// sub-lines under an actor ("** [[Character]]"), and in Background characters lists. Actor links are left out.
function castCharacters(wikitext) {
  const lr = wikitext.split(/^==\s*Links and references\s*==\s*$/m)[1];
  if (!lr) return [];
  const cast = lr.split(/^===?\s*(?:References|External links)\s*===?\s*$/m)[0];
  const out = new Set();
  let background = false;
  for (const line of cast.split('\n')) {
    const head = line.match(/^=+\s*(.+?)\s*=+\s*$/);
    if (head) { background = /background/i.test(head[1]); continue; }
    const as = line.search(/\bas\b/);
    const part = as >= 0 && /^\*[^*]/.test(line) ? line.slice(as) : /^\*\*/.test(line) || (background && /^\*/.test(line)) ? line : '';
    for (const t of linkTargets(part)) out.add(t);
  }
  return [...out];
}

// The character pages to look up for the wanted episodes: those they link to anywhere that are in the cast list of any
// episode, of any series. Worf counts in a Prodigy summary because he is in the cast lists of other series.
function charactersToLookUp(wantedTexts, allTexts) {
  const linked = new Set(wantedTexts.flatMap((t) => [...linkTargets(t)]));
  return [...new Set(allTexts.flatMap(castCharacters))].filter((c) => linked.has(c));
}

// Species (by aliens.json name) of a character page: every tracked species linked from its sidebar's species
// field ("[[Vulcan]]/[[Human]] [[hybrid]]" is Vulcan) outside qualifiers in brackets, with `characters` mapping subspecies pages to species.
// Links to unnamed characters ("Klingon 24th criminal 001") lead to a shared page with no species field ("Unnamed Klingons
// (24th century)"). They are the species named in the link, or else in the title of an "Unnamed …" page. Returns null
// when none of these gives a species.
function characterSpecies(title, wikitext, names, characters = {}, link = title) {
  const field = wikitext.match(/^\s*\|\s*species\s*=(.*)$/m);
  if (field) {
    // Qualifiers don't count: "[[Human]] {{small|(with residual [[Borg]] DNA)}}", "(later hybridized with [[Gorn]])".
    let value = field[1];
    for (let prev; prev !== value;) { prev = value; value = value.replace(/\{\{small\|[^{}]*\}\}|\([^()]*\)/gi, ''); }
    const found = new Set();
    for (const t of linkTargets(value)) {
      for (const n of speciesNamed(t, names)) found.add(n);
      for (const n of [].concat(characters[t] ?? [])) found.add(n);
    }
    return names.filter((n) => found.has(n));
  }
  const byLink = speciesInTitle(link, names);
  if (byLink.length) return byLink;
  const byPage = title.startsWith('Unnamed ') ? speciesInTitle(title, names) : [];
  return byPage.length ? byPage : null;
}

// Species (by aliens.json name) on a set of link targets: the species page itself ("Klingon", "Klingons",
// "Klingon (species)"), its page of unnamed members ("Unnamed Klingons"), or a character or subspecies page
// listed in `characters` (page title -> species name, or a list of them for mixed heritage).
function speciesLinked(targets, names, characters = {}) {
  const via = new Set(Object.entries(characters).filter(([c]) => targets.has(c)).flatMap(([, sp]) => [].concat(sp)));
  return names.filter((n) => via.has(n) || [n, `${n}s`, `${n} (species)`, `${n}s (species)`, `Unnamed ${n}s`].some((v) => targets.has(v)));
}

// Species seen in the episode (linked from its summary or cast lists) and species only mentioned (linked only
// from its References). A page with none of those sections counts every link as seen.
function speciesIn(wikitext, names, characters = {}) {
  const { seen, named } = storySections(wikitext);
  const aliens = speciesLinked(linkTargets(seen || named ? seen : wikitext), names, characters);
  const mentioned = speciesLinked(linkTargets(named), names, characters).filter((n) => !aliens.includes(n));
  return { aliens, mentioned };
}

// Parse a Lua data module of the form `return { ["Key"] = value, … }` or `return { TOS = { "a", "b" }, … }`.
function parseLuaTable(src) {
  const str = (q) => q.slice(1, -1).replace(/\\(.)/g, '$1');
  const out = {};
  const nested = /(\w+)\s*=\s*\{([^{}]*)\}/g;
  let m, any = false;
  while ((m = nested.exec(src))) {
    any = true;
    out[m[1]] = [...m[2].matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((x) => (x[1] ?? x[2]).replace(/\\(.)/g, '$1'));
  }
  if (any) return out;
  for (const e of src.matchAll(/\[\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\]\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+)/g)) {
    out[str(e[1])] = /^["']/.test(e[2]) ? str(e[2]) : Number(e[2]);
  }
  return out;
}

// Episode list for every series from Memory Alpha's EpisodeData modules (CP = titles per series, N = code, Y/M/D = air date).
function episodeIndex({ CP, N, Y, M, D }) {
  const out = [];
  for (const [series, titles] of Object.entries(CP)) {
    for (const title of titles) {
      if (Y[title] == null || M[title] == null || D[title] == null) continue;
      out.push({ series, title, code: N[title] || '?', aired: `${Y[title]}-${String(M[title]).padStart(2, '0')}-${String(D[title]).padStart(2, '0')}` });
    }
  }
  return out;
}

// The in-universe year and species of one episode page.
function parseEpisodePage(wikitext, names, characters) {
  return { year: parseYear(sidebarFields(wikitext)), ...speciesIn(wikitext, names, characters) };
}

module.exports = { plain, sidebarFields, parseAirDate, parseYear, linkTargets, storySections, speciesNamed, castCharacters, charactersToLookUp, characterSpecies, speciesLinked, speciesIn, parseLuaTable, episodeIndex, parseEpisodePage };
