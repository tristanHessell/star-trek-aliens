// Generates dist/index.html: matrices of alien species × Star Trek series, × seasons, × individual episodes, and × each other, with charts of variety, absences, mentions and quadrants.
const fs = require('node:fs');
const path = require('node:path');
const { ZOOMS, esc, orderEpisodes, packEpisodes } = require('./lib/episode-chart');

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

function rank(aliens) {
  const levels = (a) => Object.values(a.presence).filter((l) => l > 0);
  const score = (a) => levels(a).length * 10 + levels(a).reduce((x, y) => x + y, 0);
  return [...aliens].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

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

// The chart code as a script defining EpisodeChart and the objects for the other charts, and its data as JSON that can't close the script element early.
const inline = (name, file) => `const ${name} = (() => { const module = {};\n${fs.readFileSync(path.join(__dirname, 'lib', file), 'utf8')}\nreturn module.exports; })();`;
const chartScript = () => `${inline('EpisodeChart', 'episode-chart.js')}\nconst require = () => EpisodeChart;\n${inline('SeasonChart', 'season-chart.js')}\n${inline('PairChart', 'pair-chart.js')}\n${inline('VarietyChart', 'variety-chart.js')}\n${inline('AbsenceChart', 'absence-chart.js')}\n${inline('MentionChart', 'mention-chart.js')}\n${inline('QuadrantChart', 'quadrant-chart.js')}\n${inline('LeaningChart', 'leaning-chart.js')}`;
const chartData = (data) => JSON.stringify(packEpisodes(data, QUADRANT_COLOURS)).replace(/</g, '\\u003c');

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
  :root { color-scheme: light dark; --fg: #1f2937; --muted: #6b7280; --band: #f3f4f6; --bg: #fff; --mid: #e5e7eb; --more: #0891b2; --less: #db2777; }
  @media (prefers-color-scheme: dark) { :root { --fg: #e5e7eb; --muted: #9ca3af; --band: #1f2937; --bg: #111827; --mid: #374151; } }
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
  svg .cursor { fill: var(--muted); fill-opacity: .25; }
  .scroll svg { cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; }
  svg .tap { cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; }
  svg .tap.on .hit, svg .tap:focus-visible .hit { fill: var(--muted); fill-opacity: .25; }
  .scroll:has(.keys:focus) { outline: 2px solid var(--fg); outline-offset: 2px; }
  .chart { display: flex; width: max-content; }
  .chart svg { flex: none; }
  .names { position: sticky; left: 0; z-index: 1; background: var(--bg); pointer-events: none; }
  .views { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: 1rem; }
  .views button { font: inherit; font-size: 13px; padding: .35rem .8rem; border-radius: 999px; border: 1px solid var(--muted); background: none; color: var(--fg); cursor: pointer; }
  .views button[aria-selected="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .note { font-size: 13px; }
  .tools { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.5rem; margin-bottom: 1rem; font-size: 13px; color: var(--muted); }
  .tools[hidden] { display: none; }
  .tools > :not([hidden]) { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .tools button { font: inherit; min-height: 36px; padding: .35rem .8rem; border-radius: 8px; border: 1px solid var(--muted); background: var(--bg); color: var(--fg); cursor: pointer; }
  .tools button[aria-pressed="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .scroll { overflow-x: auto; }
  .scroll svg { width: auto; max-width: none; }
  svg .year { font-size: 10px; fill: var(--muted); }
  svg .break { stroke: var(--muted); stroke-opacity: .5; }
  .seasons .cursor, .pairs .cursor, .absences .cursor, .quadrants .cursor, .leaning .cursor { fill: none; stroke: var(--fg); stroke-width: 2; }
  .scale { display: inline-block; width: 80px; height: 10px; margin: 0 .4em; border-radius: 2px; background: linear-gradient(to right, color-mix(in srgb, var(--fg) 15%, transparent), var(--fg)); }
  .scale.diverging { width: 120px; background: linear-gradient(to right, var(--less), var(--mid), var(--more)); }
  svg .self { fill: none; stroke: var(--muted); stroke-opacity: .4; }
  svg .each { fill: var(--muted); fill-opacity: .4; }
  svg .average { fill: none; stroke: var(--more); stroke-width: 2.5; stroke-linejoin: round; }
  .variety text { paint-order: stroke; stroke: var(--bg); stroke-width: 5px; }
  .variety .cursor { stroke: var(--muted); stroke-opacity: .6; }
  svg .gone { stroke-width: 1.5; stroke-opacity: .55; }
  svg .part { font-size: 11px; font-weight: 600; }
  .note.next { margin-top: 2rem; }
  svg .corner { font-size: 13px; font-weight: 600; fill: var(--muted); }
  svg .middle { stroke: var(--muted); }
  svg .whole { fill: var(--fg); stroke: var(--bg); stroke-width: 2; }
  svg .season { fill: var(--bg); stroke: var(--fg); stroke-width: 2; }
  svg .path { fill: none; stroke: var(--fg); stroke-width: 2; stroke-opacity: .5; stroke-linejoin: round; }
  svg .leader { stroke: var(--muted); }
  svg .series { font-weight: 600; }
  .leaning text { paint-order: stroke; stroke: var(--bg); stroke-width: 3px; stroke-opacity: .7; }
  svg .few { fill: var(--muted); }
  .legend[hidden] { display: none; }
  svg .tick { fill: var(--muted); }
  svg .grid { stroke: var(--muted); stroke-opacity: .15; }
  footer { margin: 2rem 0 1rem; font-size: 12px; color: var(--muted); }
  footer a { color: inherit; }
  #info { position: sticky; bottom: 0; z-index: 2; margin: 1rem 0 0; padding: .75rem 1rem; border-radius: 8px; background: var(--band); color: var(--fg); min-height: 1.5em; max-height: 35vh; overflow-y: auto; box-shadow: 0 -2px 8px rgb(0 0 0 / .15); }
  @media (max-width: 600px) { body { padding: 1rem .5rem; } h1 { font-size: 1.3rem; } }
</style>
</head>
<body>
<main>
<h1>Aliens across Star Trek</h1>
<p>Which species appear in which series, seasons or individual episodes, and which appear together. Tap or hover a dot, species, series, season or episode for details.</p>
<div class="views" role="tablist">
  <button role="tab" data-view="series" aria-selected="true">By series</button>
  <button role="tab" data-view="seasons" aria-selected="false">By season</button>
  <button role="tab" data-view="aired" aria-selected="false">Episodes by air date</button>
  <button role="tab" data-view="universe" aria-selected="false">Episodes in-universe</button>
  <button role="tab" data-view="pairs" aria-selected="false">Species together</button>
  <button role="tab" data-view="variety" aria-selected="false">Variety over time</button>
  <button role="tab" data-view="absences" aria-selected="false">Debuts and absences</button>
  <button role="tab" data-view="mentions" aria-selected="false">Seen or mentioned</button>
  <button role="tab" data-view="quadrants" aria-selected="false">Quadrant mix</button>
</div>
<div class="legend">${legend}</div>
<div class="tools" hidden>
  <div role="group" aria-label="Zoom">Zoom ${ZOOMS.map((z, i) => `<button type="button" data-zoom="${i}" aria-pressed="${i === 0}">${z.label}</button>`).join('')}</div>
  <div role="group" aria-label="Scale" hidden>Scale <button type="button" data-scale="centred" aria-pressed="true">Centred</button><button type="button" data-scale="even" aria-pressed="false">Even</button></div>
  <div role="group" aria-label="Series">Series <button type="button" data-series="" aria-pressed="true">All</button>${data.series.filter((s) => data.episodes.some((e) => e.series === s.id)).map((s) => `<button type="button" data-series="${esc(s.id)}" aria-pressed="false" aria-label="${esc(`${s.id}: ${s.name}`)}" title="${esc(s.name)}">${esc(s.id)}</button>`).join('')}</div>
</div>
<section class="view" data-view="series">
<p class="note">Bigger dots mean a bigger role, worked out from the episodes a species is seen in: occasional (1–2 episodes), recurring (3 or more), or central (at least half the series' episodes, or a main-cast character). A hollow ring means the species is only mentioned in that series: named in dialogue or shown on a display, never seen.</p>
${renderSvg(data)}
</section>
<section class="view" data-view="seasons" hidden>
<p class="note">Each cell is one season, shaded by the share of its episodes the species is seen in: few<span class="scale"></span>all. A hollow ring means the species is only mentioned that season. The count on the right is episodes seen in. TOS season 0 is its pilot, <i>The Cage</i>.</p>
<div class="scroll" data-chart="seasons"></div>
</section>
<section class="view" data-view="aired" hidden>
<p class="note">${data.episodes.length} episodes, in the order they first aired. Year labels mark the air year; shaded columns group each series. Filled dots mark species seen in the episode, hollow rings species only mentioned; the count on the right is episodes seen in.</p>
<div class="scroll" data-chart="aired"></div>
</section>
<section class="view" data-view="universe" hidden>
<p class="note">The same episodes in in-universe chronological order, from time-travel trips to the 20th century to Discovery's 32nd century; episodes set in the same year keep air-date order. Year labels mark the in-universe year. Filled dots: seen; hollow rings: only mentioned.</p>
<div class="scroll" data-chart="universe"></div>
</section>
<section class="view" data-view="pairs" hidden>
<p class="note">How often two species are seen in the same episode, compared with chance: less often<span class="scale diverging"></span>more often. Grey is about what chance would give, and the strongest colours are 8 times more or less. A small dot means the pair do meet, but too rarely to compare; blank means they never do, and wouldn't be expected to. Species that appear together are placed side by side. The count on the right is episodes seen in.</p>
<p class="note">Across all series, this mostly shows which species share a series. Pick one series to see who meets within it.</p>
<div class="scroll" data-chart="pairs"></div>
</section>
<section class="view" data-view="variety" hidden>
<p class="note">How many of the ${data.aliens.length} species in these charts are seen in each episode, in the order they first aired. Each dot is an episode; the line is the average of the 25 episodes around it. Labels at the top mark where each series starts. Several series often aired at once, so pick one to follow it alone.</p>
<div class="scroll" data-chart="variety"></div>
</section>
<section class="view" data-view="absences" hidden>
<p class="note">When each species was seen, by air date, in order of first appearance. Bars are stretches with no break of more than a year; thin lines are the gaps between them. In the shaded years there were no episodes at all, so nobody could appear. The number on the right is the most episodes missed in one gap. With some series picked, first appearances and absences are within those series.</p>
<div class="scroll" data-chart="absences"></div>
</section>
<section class="view" data-view="mentions" hidden>
<p class="note">How often each species is on screen or only talked about. Filled bars count the episodes it is seen in; hollow bars, the episodes that mention it without showing it. The number on the right is the share of its episodes that only mention it, with the most talked-about species first.</p>
<div class="scroll" data-chart="mentions"></div>
</section>
<section class="view" data-view="quadrants" hidden>
<p class="note">Which quadrant each series leans towards, on a map of the galaxy. The lines cross at the average for all of Star Trek, so a dot in the Gamma corner means more Gamma species than usual, not mostly Gamma species. On the centred scale, the corners are the same size, so each half of an axis has its own scale. On the even scale, each axis has one scale all the way along. Humans, who are in every episode, and Q, who has no home quadrant, are left out. Pick a series to follow it from season to season.</p>
<div class="scroll" data-chart="leaning"></div>
<p class="note next">Where each series' species come from, humans included. An appearance is one species seen in one episode, so main characters' species weigh the most. Species count towards their home quadrant wherever they are met: Voyager's Vulcan and half-Klingon officers still count as Alpha and Beta.</p>
<div class="scroll" data-chart="quadrants"></div>
</section>
<footer>Episode data (episode lists, air dates, in-universe years and species) comes from <a href="https://memory-alpha.fandom.com/">Memory Alpha</a>, used under the <a href="https://creativecommons.org/licenses/by-nc/4.0/">Creative Commons Attribution-NonCommercial</a> licence. This is a non-commercial fan project and is not affiliated with Memory Alpha, Fandom, CBS Studios or Paramount. Star Trek and related marks are trademarks of CBS Studios Inc.</footer>
<div id="info" aria-live="polite">Tap a dot, species name, series, season or episode for details.</div>
</main>
<script type="application/json" id="episodes">${chartData(data)}</script>
<script>
${chartScript()}
</script>
<script>
  const info = document.getElementById('info');
  const hint = info.textContent;
  let on;
  document.querySelector('.views').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.getAttribute('aria-selected') === 'true') return;
    // The details are about the view being left, so clear them along with its selection.
    show(null);
    for (const chart of Object.values(drawn)) chart.clear();
    info.textContent = hint;
    document.querySelectorAll('.views button').forEach((x) => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== b.dataset.view; });
    drawCharts();
  });
  const show = (g) => { if (on) on.classList.remove('on'); on = g; if (!g) return; g.classList.add('on'); info.textContent = g.dataset.tip; };
  const hover = matchMedia('(hover: hover)').matches;
  let episodes, seasons, years;
  // How to draw each chart that isn't a list of episodes. They fit most screens at one size, so they have no zoom.
  const others = {
    seasons: { layout: () => SeasonChart.layoutSeasons(seasons ??= SeasonChart.groupSeasons(episodes), shown), render: SeasonChart.renderSeasons, describe: SeasonChart.describeSeason },
    pairs: { layout: () => PairChart.layoutPairs(episodes, shown), render: PairChart.renderPairs, describe: PairChart.describePair },
    variety: { layout: () => VarietyChart.layoutVariety(episodes, shown), render: VarietyChart.renderVariety, describe: VarietyChart.describeVariety },
    absences: { layout: () => AbsenceChart.layoutAbsences(years ??= AbsenceChart.groupYears(episodes), shown), render: AbsenceChart.renderAbsences, describe: AbsenceChart.describeAbsence },
    mentions: { layout: () => MentionChart.layoutMentions(episodes, shown), render: MentionChart.renderMentions, describe: MentionChart.describeMentions },
    quadrants: { layout: () => QuadrantChart.layoutQuadrants(episodes, shown), render: QuadrantChart.renderQuadrants, describe: QuadrantChart.describeQuadrants,
      locate: QuadrantChart.locatePart, boxOf: QuadrantChart.partBox },
    leaning: { layout: (space) => LeaningChart.layoutLeaning(episodes, { ...shown, space }), render: LeaningChart.renderLeaning, describe: LeaningChart.describeLeaning,
      locate: LeaningChart.locateDot, boxOf: LeaningChart.dotBox, start: LeaningChart.START, move: LeaningChart.moveDot, placeIn: LeaningChart.dotIn },
  };
  const shown = { zoom: 0, series: [], even: false }, drawn = {};
  const tools = document.querySelector('.tools');
  // Draws the charts in the open view, which can have more than one.
  function drawCharts() {
    const boxes = document.querySelectorAll('.view:not([hidden]) [data-chart]');
    tools.hidden = !boxes.length;
    // These aren't coloured by quadrant.
    document.querySelector('.legend').hidden = ['pairs', 'variety'].includes(boxes[0]?.dataset.chart);
    tools.querySelector('[aria-label="Scale"]').hidden = ![...boxes].some((x) => x.dataset.chart === 'leaning');
    boxes.forEach(drawChart);
  }
  tools.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.zoom) shown.zoom = +b.dataset.zoom;
    else if (b.dataset.scale) shown.even = b.dataset.scale === 'even';
    else {
      // Each series button adds or removes its series. With none left, all are shown, as with the All button.
      const id = b.dataset.series;
      shown.series = !id ? [] : shown.series.includes(id) ? shown.series.filter((s) => s !== id) : [...shown.series, id];
    }
    tools.querySelectorAll('[data-zoom]').forEach((x) => x.setAttribute('aria-pressed', +x.dataset.zoom === shown.zoom));
    tools.querySelectorAll('[data-scale]').forEach((x) => x.setAttribute('aria-pressed', (x.dataset.scale === 'even') === shown.even));
    tools.querySelectorAll('[data-series]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.series ? shown.series.includes(x.dataset.series) : !shown.series.length));
    drawCharts();
  });
  // Draws a chart when its tab is opened, unless it is already drawn with these settings.
  function drawChart(box) {
    const order = box.dataset.chart, was = drawn[order];
    const kind = others[order] || { layout: () => EpisodeChart.layoutChart(episodes, order, shown), render: EpisodeChart.renderChart, describe: EpisodeChart.describe };
    tools.querySelector('[aria-label="Zoom"]').hidden = order in others;
    if (was && was.zoom === shown.zoom && was.even === shown.even && String(was.series) === String(shown.series)) return;
    episodes ??= EpisodeChart.unpackEpisodes(JSON.parse(document.getElementById('episodes').textContent));
    const chart = kind.layout(box.clientWidth);
    const scroll = was && !kind.placeIn ? EpisodeChart.scrollFor(was.chart, chart, box.scrollLeft, box.clientWidth, was.at) : 0;
    const now = drawn[order] = { ...shown, chart, at: null };
    box.innerHTML = kind.render(chart);
    box.scrollLeft = scroll;
    const svg = box.querySelector('.plot'), names = box.querySelector('.names');
    const cursors = [names, svg].map((x) => x.querySelector('.cursor'));
    let cursor;
    let at = null, near, pointer = false;
    const start = kind.start || { row: 0, col: -1 };
    // The outline, and starting on the first species, are for keyboard use only, not for a tap that focuses the chart.
    svg.addEventListener('pointerdown', () => { pointer = true; svg.classList.remove('keys'); });
    svg.addEventListener('blur', () => { pointer = false; });
    const select = (place) => {
      at = now.at = place;
      for (const c of cursors) c.setAttribute('visibility', 'hidden');
      if (!at) return;
      // Another chart in the same view shares the details panel, so only one of them has a selection.
      for (const other of Object.values(drawn)) if (other !== now) other.clear();
      cursor = cursors[at.col === -1 ? 0 : 1];
      cursor.setAttribute('visibility', 'visible');
      for (const [k, v] of Object.entries((kind.boxOf || EpisodeChart.boxOf)(chart, at))) cursor.setAttribute(k, v);
      info.textContent = kind.describe(chart, at);
    };
    now.clear = () => { select(null); near = undefined; };
    // Scrolls sideways to the selected dot, clear of the names.
    const revealDot = () => {
      if (!at || at.col === -1) return;
      const c = cursor.getBoundingClientRect(), left = names.getBoundingClientRect().right, right = box.getBoundingClientRect().right;
      if (c.left < left) box.scrollLeft -= left - c.left + 40;
      else if (c.right > right) box.scrollLeft += c.right - right + 40;
    };
    // Scrolls to the selection, also clear of the details panel stuck to the bottom of the window.
    const reveal = () => {
      revealDot();
      const c = cursor.getBoundingClientRect(), bottom = info.getBoundingClientRect().top;
      if (c.top < 0) scrollBy(0, c.top - 10);
      else if (c.bottom > bottom) scrollBy(0, c.bottom - bottom + 10);
    };
    const under = (e, snap) => {
      const r = svg.getBoundingClientRect(), scale = chart.width / r.width;
      // Over the names, which stay put while the plot scrolls beneath them, measure from their own edge.
      const n = names.getBoundingClientRect(), left = e.clientX < n.right ? n.left : r.left;
      return (kind.locate || EpisodeChart.locate)(chart, (e.clientX - left) * scale, (e.clientY - r.top) * scale, snap * scale);
    };
    svg.addEventListener('click', (e) => { select(under(e, EpisodeChart.SNAP)); near = at?.col; revealDot(); });
    if (hover) svg.addEventListener('mousemove', (e) => { const p = under(e, 0); if (p && (p.row !== at?.row || p.col !== at?.col)) { select(p); near = p.col; } });
    svg.addEventListener('focus', () => { if (pointer) return; svg.classList.add('keys'); if (!at) { select(start); near = start.col; reveal(); } });
    svg.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const to = (kind.move || EpisodeChart.moveFrom)(chart, at || start, e.key, near);
      if (!to) return;
      e.preventDefault();
      svg.classList.add('keys');
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') near = to.col;
      select(to); reveal();
    });
    if (was?.at) {
      select((kind.placeIn || EpisodeChart.placeIn)(was.chart, chart, was.at)); near = at?.col;
      if (!at) info.textContent = hint;
    }
  }
  document.querySelectorAll('svg').forEach((svg) => {
    svg.addEventListener('click', (e) => show(e.target.closest('.tap')));
    svg.addEventListener('focusin', (e) => show(e.target.closest('.tap')));
    if (hover) svg.addEventListener('mouseover', (e) => { const g = e.target.closest('.tap'); if (g) show(g); });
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

module.exports = { loadData, derivePresence, validate, rank, orderEpisodes, renderSvg, renderPage, build };
