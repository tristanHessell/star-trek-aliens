// Generates dist/index.html: matrices of alien species × Star Trek series, and × individual episodes.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const QUADRANT_COLOURS = { Alpha: '#3b82f6', Beta: '#dc2626', Gamma: '#16a34a', Delta: '#d97706', '—': '#8b5cf6' };
const LEVEL_LABEL = { 1: 'occasional', 2: 'recurring', 3: 'main cast / central' };

// A species' level in a series, from the share of the series' episodes it is seen in: at least half is central
// (3), three or more episodes is recurring (2), fewer is occasional (1). aliens.json can raise a series to 3
// with mainCast, for main characters who are in only part of a run (Kes, Seven of Nine). Species only mentioned
// in a series get level 0.
const CENTRAL_SHARE = 0.5, RECURRING_EPISODES = 3;

function derivePresence({ series, aliens, episodes }) {
  return aliens.map((a) => {
    const presence = {}, counts = {};
    for (const s of series) {
      const eps = episodes.filter((e) => e.series === s.id);
      const seen = eps.filter((e) => e.aliens.includes(a.name)).length;
      const mentioned = eps.filter((e) => (e.mentioned || []).includes(a.name)).length;
      if (!seen && !mentioned && !a.mainCast?.[s.id]) continue;
      counts[s.id] = { seen, mentioned, total: eps.length };
      presence[s.id] = a.mainCast?.[s.id] || seen >= CENTRAL_SHARE * eps.length ? 3 : seen >= RECURRING_EPISODES ? 2 : seen ? 1 : 0;
    }
    return { ...a, presence, counts };
  });
}

function loadData(root = ROOT) {
  const series = JSON.parse(fs.readFileSync(path.join(root, 'data/series.json'), 'utf8'));
  const { aliens } = JSON.parse(fs.readFileSync(path.join(root, 'data/aliens.json'), 'utf8'));
  const { episodes } = JSON.parse(fs.readFileSync(path.join(root, 'data/episodes.json'), 'utf8'));
  return { series, aliens: derivePresence({ series, aliens, episodes }), episodes };
}

function validate({ series, aliens, episodes = [] }) {
  const ids = new Set(series.map((s) => s.id));
  for (const a of aliens) {
    for (const id of Object.keys(a.mainCast || {})) {
      if (!ids.has(id)) throw new Error(`${a.name}: unknown series "${id}"`);
    }
    for (const [id, level] of Object.entries(a.presence || {})) {
      if (![0, 1, 2, 3].includes(level)) throw new Error(`${a.name}: bad level ${level} for ${id}`);
    }
    if (!(a.quadrant in QUADRANT_COLOURS)) throw new Error(`${a.name}: unknown quadrant "${a.quadrant}"`);
  }
  const names = new Set(aliens.map((a) => a.name));
  for (const e of episodes) {
    const label = `${e.series} ${e.code} "${e.title}"`;
    if (!ids.has(e.series)) throw new Error(`${label}: unknown series "${e.series}"`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.aired) || Number.isNaN(Date.parse(e.aired))) throw new Error(`${label}: bad air date "${e.aired}"`);
    if (!Number.isInteger(e.year)) throw new Error(`${label}: bad in-universe year "${e.year}"`);
    for (const n of [...e.aliens, ...(e.mentioned || [])]) {
      if (!names.has(n)) throw new Error(`${label}: unknown species "${n}"`);
    }
  }
}

// Episode orderings: by original air date, or by in-universe year (ties broken by air date).
const ORDERS = {
  aired: { label: 'by air date', sort: (a, b) => a.aired.localeCompare(b.aired), mark: (e) => e.aired.slice(0, 4) },
  universe: { label: 'in-universe', sort: (a, b) => a.year - b.year || a.aired.localeCompare(b.aired), mark: (e) => String(e.year) },
};

function orderEpisodes(episodes, order) {
  return [...episodes].sort(ORDERS[order].sort);
}

function renderEpisodeSvg({ aliens, episodes, series }, order) {
  const eps = orderEpisodes(episodes, order);
  const seenIn = (a) => eps.filter((e) => e.aliens.includes(a.name)).length;
  const namedIn = (a) => eps.filter((e) => (e.mentioned || []).includes(a.name)).length;
  const rows = aliens.map((a) => ({ a, n: seenIn(a), m: namedIn(a) })).filter((r) => r.n || r.m)
    .sort((x, y) => y.n - x.n || y.m - x.m || x.a.name.localeCompare(y.a.name));
  const seriesName = Object.fromEntries(series.map((s) => [s.id, s.name]));
  // Dense layout when there are many episodes (the full fetched list is ~900).
  const dense = eps.length > 150;
  const cell = dense ? 5 : 16, row = 24, left = 120, top = 74, right = 60, dot = dense ? 2.4 : 5;
  const width = left + eps.length * cell + right;
  const height = top + rows.length * row + 20;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" role="img" aria-label="Alien species by Star Trek episode, ordered ${ORDERS[order].label}">`);
  // Shade each run of consecutive episodes from one series, and label the run and changes of year.
  let shade = false, lastMark, seriesEnd = -Infinity, markEnd = -Infinity;
  eps.forEach((e, i) => {
    const x = left + i * cell;
    if (i === 0 || eps[i - 1].series !== e.series) {
      shade = !shade;
      // Label a run only if it is wide enough to hold the label, so short interleaved runs don't mislabel long ones.
      let len = 1;
      while (eps[i + len] && eps[i + len].series === e.series) len++;
      if (x >= seriesEnd && len * cell >= 26) { out.push(`<text class="col" x="${x + 2}" y="${top - 36}">${esc(e.series)}</text>`); seriesEnd = x + 34; }
    }
    if (shade) out.push(`<rect class="band" x="${x}" y="${top - 30}" width="${cell}" height="${height - top + 30}"/>`);
    const mark = ORDERS[order].mark(e);
    if (mark !== lastMark && x >= markEnd) {
      out.push(`<text class="year" x="${x + 2}" y="${top - 52}">${mark}</text>`);
      lastMark = mark; markEnd = x + 32;
    }
    const tip = `${seriesName[e.series]} ${e.code} "${e.title}": aired ${e.aired}, set in ${e.year}${e.yearEstimated ? ' (estimated)' : ''}. Seen: ${e.aliens.join(', ') || 'none'}. Mentioned: ${(e.mentioned || []).join(', ') || 'none'}`;
    out.push(`<g class="tap" tabindex="0" data-tip="${esc(tip)}"><title>${esc(tip)}</title><rect class="hit" x="${x}" y="${top - 30}" width="${cell}" height="${30}"/><rect class="tick" x="${x + cell / 2 - (dense ? 0.5 : 1)}" y="${top - 22}" width="${dense ? 1 : 2}" height="14"/></g>`);
  });
  rows.forEach(({ a, n, m }, r) => {
    const y = top + r * row + row / 2;
    const colour = QUADRANT_COLOURS[a.quadrant];
    const list = (f) => eps.filter(f).map((e) => `${e.series} ${e.code}`).join(', ') || 'none';
    const where = `seen in ${n}: ${list((e) => e.aliens.includes(a.name))}; mentioned only in ${m}: ${list((e) => (e.mentioned || []).includes(a.name))}`;
    out.push(`<line class="grid" x1="${left}" x2="${left + eps.length * cell}" y1="${y}" y2="${y}"/>`);
    out.push(`<g class="tap" tabindex="0" data-tip="${esc(`${a.name}: ${where}`)}"><rect class="hit" x="0" y="${y - row / 2}" width="${left}" height="${row}"/><text class="row" x="${left - 10}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(a.name)}</text></g>`);
    eps.forEach((e, i) => {
      const seen = e.aliens.includes(a.name);
      if (!seen && !(e.mentioned || []).includes(a.name)) return;
      const cx = left + i * cell + cell / 2;
      const tip = `${a.name} ${seen ? 'seen' : 'mentioned'} in ${e.series} ${e.code} "${e.title}" (aired ${e.aired}, set in ${e.year}${e.yearEstimated ? ' (estimated)' : ''})`;
      const mark = seen
        ? `<circle cx="${cx}" cy="${y}" r="${dot}" fill="${colour}" fill-opacity="0.85"/>`
        : `<circle class="named" cx="${cx}" cy="${y}" r="${dot - 0.6}" stroke="${colour}"/>`;
      out.push(`<g class="tap" tabindex="0" data-tip="${esc(tip)}"><rect class="hit" x="${cx - cell / 2}" y="${y - row / 2}" width="${cell}" height="${row}"/>${mark}</g>`);
    });
    out.push(`<text class="count" x="${left + eps.length * cell + 10}" y="${y}" dominant-baseline="middle">${n}</text>`);
  });
  out.push('</svg>');
  return out.join('\n');
}

function rank(aliens) {
  const levels = (a) => Object.values(a.presence).filter((l) => l > 0);
  const score = (a) => levels(a).length * 10 + levels(a).reduce((x, y) => x + y, 0);
  return [...aliens].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function renderSvg({ series, aliens }) {
  const rows = rank(aliens);
  const cell = 34, left = 120, top = 70, right = 140;
  const width = left + series.length * cell + right;
  const height = top + rows.length * cell + 20;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Alien species by Star Trek series">`);
  series.forEach((s, i) => {
    const x = left + i * cell + cell / 2;
    const tip = `${s.name} (${s.start}–${s.end ?? 'present'})`;
    out.push(`<g class="tap" tabindex="0" data-tip="${esc(tip)}"><rect class="hit" x="${x - cell / 2}" y="0" width="${cell}" height="${top}"/><text class="col" x="${x}" y="${top - 12}" text-anchor="middle"><title>${esc(tip)}</title>${esc(s.id)}</text></g>`);
  });
  rows.forEach((a, r) => {
    const y = top + r * cell + cell / 2;
    const colour = QUADRANT_COLOURS[a.quadrant];
    if (r % 2 === 0) out.push(`<rect class="band" x="0" y="${y - cell / 2}" width="${width}" height="${cell}"/>`);
    const where = series.filter((s) => s.id in a.presence).map((s) => `${s.id} (${a.presence[s.id] ? LEVEL_LABEL[a.presence[s.id]] : 'mentioned only'})`).join(', ');
    out.push(`<g class="tap" tabindex="0" data-tip="${esc(`${a.name}: ${where}`)}"><rect class="hit" x="0" y="${y - cell / 2}" width="${left}" height="${cell}"/><text class="row" x="${left - 10}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(a.name)}</text></g>`);
    series.forEach((s, i) => {
      const level = a.presence[s.id];
      const c = a.counts?.[s.id];
      const cx = left + i * cell + cell / 2;
      const tally = c ? ` (seen in ${c.seen} of ${c.total} episodes${c.mentioned ? `, mentioned only in ${c.mentioned} more` : ''}${a.mainCast?.[s.id] ? `; main cast: ${a.mainCast[s.id]}` : ''})` : '';
      const tip = level ? `${a.name} in ${s.name}: ${LEVEL_LABEL[level]}${tally}`
        : level === 0 ? `${a.name} in ${s.name}: mentioned, never seen${tally}` : `${a.name} not in ${s.name}`;
      const dot = level
        ? `<circle cx="${cx}" cy="${y}" r="${4 + level * 3}" fill="${colour}" fill-opacity="${0.35 + level * 0.2}"/>`
        : level === 0 ? `<circle class="named" cx="${cx}" cy="${y}" r="4" stroke="${colour}"/>`
          : `<circle class="empty" cx="${cx}" cy="${y}" r="2"/>`;
      out.push(`<g class="tap" tabindex="0" data-tip="${esc(tip)}"><title>${esc(tip)}</title><rect class="hit" x="${cx - cell / 2}" y="${y - cell / 2}" width="${cell}" height="${cell}"/>${dot}</g>`);
    });
    const n = Object.values(a.presence).filter((l) => l > 0).length;
    const bx = left + series.length * cell + 12;
    out.push(`<rect x="${bx}" y="${y - 6}" width="${n * 8}" height="12" rx="3" fill="${colour}" fill-opacity="0.7"/>`);
    out.push(`<text class="count" x="${bx + n * 8 + 6}" y="${y}" dominant-baseline="middle">${n}</text>`);
  });
  out.push(`<text class="col" x="${left + series.length * cell + 12}" y="${top - 12}">series</text>`);
  out.push('</svg>');
  return out.join('\n');
}

function renderPage(data) {
  const legend = Object.entries(QUADRANT_COLOURS)
    .map(([q, c]) => `<span><i style="background:${c}"></i>${q === '—' ? 'Extra-dimensional' : `${q} Quadrant`}</span>`)
    .join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aliens across Star Trek</title>
<style>
  :root { color-scheme: light dark; --fg: #1f2937; --muted: #6b7280; --band: #f3f4f6; --bg: #fff; }
  @media (prefers-color-scheme: dark) { :root { --fg: #e5e7eb; --muted: #9ca3af; --band: #1f2937; --bg: #111827; } }
  body { margin: 0; padding: 2rem; font: 15px/1.5 system-ui, sans-serif; color: var(--fg); background: var(--bg); }
  main { max-width: 960px; margin: auto; }
  h1 { margin: 0 0 .25rem; font-size: 1.6rem; }
  p { color: var(--muted); margin: 0 0 1rem; }
  .legend { display: flex; flex-wrap: wrap; gap: 1rem; font-size: 13px; color: var(--muted); margin-bottom: 1rem; }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; }
  svg { width: 100%; height: auto; }
  svg text { fill: var(--fg); font-size: 12px; }
  svg .col { font-weight: 600; font-size: 11px; fill: var(--muted); }
  svg .count { font-size: 11px; fill: var(--muted); }
  svg .band { fill: var(--band); }
  svg .empty { fill: var(--muted); opacity: .3; }
  svg .named { fill: none; stroke-width: 1.2; stroke-opacity: .8; }
  svg .hit { fill: transparent; }
  svg .tap { cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; }
  svg .tap.on .hit, svg .tap:focus-visible .hit { fill: var(--muted); fill-opacity: .25; }
  .views { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: 1rem; }
  .views button { font: inherit; font-size: 13px; padding: .35rem .8rem; border-radius: 999px; border: 1px solid var(--muted); background: none; color: var(--fg); cursor: pointer; }
  .views button[aria-selected="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .note { font-size: 13px; }
  .scroll { overflow-x: auto; }
  .scroll svg { width: auto; max-width: none; }
  svg .year { font-size: 10px; fill: var(--muted); }
  svg .tick { fill: var(--muted); }
  svg .grid { stroke: var(--muted); stroke-opacity: .15; }
  footer { margin: 2rem 0 1rem; font-size: 12px; color: var(--muted); }
  footer a { color: inherit; }
  #info { position: sticky; bottom: 0; margin: 1rem 0 0; padding: .75rem 1rem; border-radius: 8px; background: var(--band); color: var(--fg); min-height: 1.5em; box-shadow: 0 -2px 8px rgb(0 0 0 / .15); }
  @media (max-width: 600px) { body { padding: 1rem .5rem; } h1 { font-size: 1.3rem; } }
</style>
</head>
<body>
<main>
<h1>Aliens across Star Trek</h1>
<p>Which species appear in which series, or in individual episodes. Tap or hover a dot, species, series or episode for details.</p>
<div class="views" role="tablist">
  <button role="tab" data-view="series" aria-selected="true">By series</button>
  <button role="tab" data-view="aired" aria-selected="false">Episodes by air date</button>
  <button role="tab" data-view="universe" aria-selected="false">Episodes in-universe</button>
</div>
<div class="legend">${legend}</div>
<section class="view" data-view="series">
<p class="note">Bigger dots mean a bigger role, worked out from the episodes a species is seen in: occasional (1–2 episodes), recurring (3 or more), or central (at least half the series' episodes, or a main-cast character). A hollow ring means the species is only mentioned in that series: named in dialogue or shown on a display, never seen.</p>
${renderSvg(data)}
</section>
<section class="view" data-view="aired" hidden>
<p class="note">${data.episodes.length} episodes, in the order they first aired. Year labels mark the air year; shaded columns group each series. Filled dots mark species seen in the episode, hollow rings species only mentioned; the count on the right is episodes seen in.</p>
<div class="scroll">${renderEpisodeSvg(data, 'aired')}</div>
</section>
<section class="view" data-view="universe" hidden>
<p class="note">The same episodes in in-universe chronological order, from time-travel trips to the 20th century to Discovery's 32nd century; episodes set in the same year keep air-date order. Year labels mark the in-universe year. Filled dots: seen; hollow rings: only mentioned.</p>
<div class="scroll">${renderEpisodeSvg(data, 'universe')}</div>
</section>
<footer>Episode data (episode lists, air dates, in-universe years and species) comes from <a href="https://memory-alpha.fandom.com/">Memory Alpha</a>, used under the <a href="https://creativecommons.org/licenses/by-nc/4.0/">Creative Commons Attribution-NonCommercial</a> licence. This is a non-commercial fan project and is not affiliated with Memory Alpha, Fandom, CBS Studios or Paramount. Star Trek and related marks are trademarks of CBS Studios Inc.</footer>
<div id="info" aria-live="polite">Tap a dot, species name, series or episode for details.</div>
</main>
<script>
  const info = document.getElementById('info');
  let on;
  document.querySelector('.views').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    document.querySelectorAll('.views button').forEach((x) => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== b.dataset.view; });
  });
  const show = (g) => { if (on) on.classList.remove('on'); on = g; if (!g) return; g.classList.add('on'); info.textContent = g.dataset.tip; };
  document.querySelectorAll('svg').forEach((svg) => {
    svg.addEventListener('click', (e) => show(e.target.closest('.tap')));
    svg.addEventListener('focusin', (e) => show(e.target.closest('.tap')));
    if (matchMedia('(hover: hover)').matches) svg.addEventListener('mouseover', (e) => { const g = e.target.closest('.tap'); if (g) show(g); });
  });
</script>
</body>
</html>
`;
}

function build(outDir = path.join(ROOT, 'dist')) {
  const data = loadData();
  validate(data);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), renderPage(data));
  return path.join(outDir, 'index.html');
}

if (require.main === module) console.log(`Wrote ${path.relative(ROOT, build())}`);

module.exports = { loadData, derivePresence, validate, rank, orderEpisodes, renderSvg, renderEpisodeSvg, renderPage, build };
