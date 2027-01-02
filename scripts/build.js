// Generates dist/index.html, with its icons and link preview image: matrices of alien species × Star Trek series, × seasons, × individual episodes, and × each other, with charts of variety, absences, mentions and quadrants.
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { ZOOMS, esc, inkOn, quadrantLetter, orderEpisodes, packEpisodes, unpackEpisodes } = require('./lib/episode-chart');
const { layoutSeries } = require('./lib/series-chart');
const { renderSeriesTable } = require('./lib/series-table');

const ROOT = path.join(__dirname, '..');
// The page's images, copied from assets/ to sit beside it. apple-touch-icon.png is icon.svg on a dark square, for phones' home screens.
// preview.png is shown with links to the page.
const IMAGES = ['icon.svg', 'apple-touch-icon.png', 'preview.png'];
// Chosen to stay apart under the common kinds of colour blindness, and to stand out on both themes' backgrounds.
// test/colours.test.js checks both, so run it after changing one.
const QUADRANT_COLOURS = { Alpha: '#0a85ff', Beta: '#cc0011', Gamma: '#1d724f', Delta: '#e07829', '—': '#7c8594' };

const SITE = {
  name: 'Aliens across Star Trek',
  // For browser tabs and search results. The heading and link previews use the name alone.
  title: 'Aliens across Star Trek: Visualisations and Analysis',
  url: 'https://tristanhessell.github.io/star-trek-aliens/',
  description: 'Interactive charts of which alien species appear in which Star Trek series, seasons and episodes, and which appear together.',
  author: { name: 'Tristan Hessell', url: 'https://tristanhessell.github.io/' },
};

// The page's background in each theme, also used for the browser's toolbar.
const BACKGROUNDS = { light: '#fff', dark: '#111827' };
const DARK = `color-scheme: dark; --fg: #e5e7eb; --muted: #9ca3af; --band: #1f2937; --bg: ${BACKGROUNDS.dark}; --mid: #374151; --slide: 26px; --sun: 0; --moon: 1;`;

function loadData(root = ROOT) {
  const series = JSON.parse(fs.readFileSync(path.join(root, 'data/series.json'), 'utf8'));
  const { aliens } = JSON.parse(fs.readFileSync(path.join(root, 'data/aliens.json'), 'utf8'));
  const { updated, episodes } = JSON.parse(fs.readFileSync(path.join(root, 'data/episodes.json'), 'utf8'));
  return { series, aliens, episodes, updated };
}

function validate({ series, aliens, episodes = [], updated }) {
  const ids = new Set(series.map((s) => s.id));
  for (const a of aliens) {
    for (const id of Object.keys(a.mainCast || {})) {
      if (!ids.has(id)) throw new Error(`${a.name}: unknown series "${id}"`);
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
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(updated) || Number.isNaN(Date.parse(updated))) throw new Error(`data/episodes.json: bad "updated" time "${updated}"`);
}

// How the time the data last changed is written: in UTC in the page itself, then in the reader's own time zone by its script.
const TIME_FORMAT = { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' };
const formatTime = (time, timeZone) => new Date(time).toLocaleString('en-GB', { ...TIME_FORMAT, timeZone });

// The chart code as a script defining EpisodeChart and the objects for the other charts, and its data as JSON that can't close the script element early.
const inline = (name, file) => `const ${name} = (() => { const module = {};\n${fs.readFileSync(path.join(__dirname, 'lib', file), 'utf8')}\nreturn module.exports; })();`;
const chartScript = () => `${inline('EpisodeChart', 'episode-chart.js')}\nconst require = () => EpisodeChart;\n${inline('SeriesChart', 'series-chart.js')}\n${inline('SeasonChart', 'season-chart.js')}\n${inline('PairChart', 'pair-chart.js')}\n${inline('VarietyChart', 'variety-chart.js')}\n${inline('AbsenceChart', 'absence-chart.js')}\n${inline('MentionChart', 'mention-chart.js')}\n${inline('QuadrantChart', 'quadrant-chart.js')}\n${inline('LeaningChart', 'leaning-chart.js')}`;
const safeJson = (data) => JSON.stringify(data).replace(/</g, '\\u003c');
// Tells search engines and AI agents what the site is and who made it.
const structuredData = () => safeJson({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE.name,
  description: SITE.description,
  url: SITE.url,
  inLanguage: 'en',
  author: { '@type': 'Person', ...SITE.author },
});

// Minifies the page's CSS and scripts. The JSON data is already compact, and has a type, so it is left alone.
const minify = (code, loader) => esbuild.transformSync(code, { loader, minify: true, charset: 'utf8' }).code.trim();
const minifyPage = (html) => html
  .replace(/<style>([\s\S]*?)<\/style>/g, (_, css) => `<style>${minify(css, 'css')}</style>`)
  .replace(/<script>([\s\S]*?)<\/script>/g, (_, js) => `<script>${minify(js, 'js')}</script>`);

function renderPage(data) {
  const packed = packEpisodes(data, QUADRANT_COLOURS);
  // The first chart's size keeps its place until the script draws it. Its table is built in.
  // Its box needs a set width, or the minimum height would widen it, and the page with it, to keep the aspect ratio.
  const firstChart = layoutSeries(unpackEpisodes(packed)), { width, height } = firstChart;
  const legend = Object.entries(QUADRANT_COLOURS)
    .map(([q, c]) => `<span><i style="background:${c};color:${inkOn(c)}" aria-hidden="true">${quadrantLetter(q)}</i>${q === '—' ? 'Extra-dimensional' : `${q} Quadrant`}</span>`)
    .join('');
  return minifyPage(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(SITE.title)}</title>
<meta name="description" content="${esc(SITE.description)}">
<link rel="canonical" href="${SITE.url}" />
<script type="application/ld+json">${structuredData()}</script>
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(SITE.name)}">
<meta property="og:description" content="${esc(SITE.description)}">
<meta property="og:url" content="${SITE.url}">
<meta property="og:image" content="${SITE.url}preview.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A chart of dots showing how big a role species such as Vulcans, Klingons and Borg play in each Star Trek series.">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="icon.svg">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
${Object.entries(BACKGROUNDS).map(([t, c]) => `<meta name="theme-color" media="(prefers-color-scheme: ${t})" content="${c}">`).join('\n')}
<script>
  // Sets the theme, and remembers it if asked to. Runs before the page is drawn, so a saved theme doesn't flash the other one first.
  // Until a theme is picked there is no data-theme, and the page follows the device's setting.
  const THEME_KEY = 'star-trek-aliens-theme', BACKGROUNDS = ${JSON.stringify(BACKGROUNDS)};
  function setTheme(theme, save) {
    if (!(theme in BACKGROUNDS)) return;
    document.documentElement.dataset.theme = theme;
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = BACKGROUNDS[theme];
    // Storage can be blocked, in which case the choice lasts until the page is closed.
    if (save) try { localStorage.setItem(THEME_KEY, theme); } catch {}
  }
  try { setTheme(localStorage.getItem(THEME_KEY)); } catch {}
</script>
<style>
  :root { color-scheme: light; --fg: #1f2937; --muted: #6b7280; --band: #f3f4f6; --bg: ${BACKGROUNDS.light}; --mid: #e5e7eb; --more: #0891b2; --less: #db2777; --slide: 0px; --sun: 1; --moon: 0; }
  :root[data-theme="dark"] { ${DARK} }
  @media (prefers-color-scheme: dark) { :root:not([data-theme]) { ${DARK} } }
  body { margin: 0; padding: 2rem; font: 15px/1.5 system-ui, sans-serif; color: var(--fg); background: var(--bg); }
  main { max-width: 960px; margin: auto; }
  h1 { display: flex; align-items: center; gap: .6rem; font-size: 1.6rem; line-height: 1.25; }
  h1 img { flex: none; width: 1.75em; height: 1.75em; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; margin-bottom: .25rem; }
  header h1 { margin: 0; }
  /* The knob's place and icon come from the theme's variables, so they are right from the first paint. */
  .theme { flex: none; box-sizing: border-box; width: 58px; height: 32px; padding: 2px; border: 1px solid var(--muted); border-radius: 999px; background: var(--band); cursor: pointer; }
  .theme:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  .knob { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--fg); color: var(--bg); transform: translateX(var(--slide)); transition: transform .2s; }
  .knob svg { grid-area: 1 / 1; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: opacity .2s; }
  .knob .sun { opacity: var(--sun); }
  .knob .moon { opacity: var(--moon); }
  @media (prefers-reduced-motion: reduce) { .knob, .knob svg { transition: none; } }
  /* The fade between themes. Clicks go through to the page while it runs. */
  ::view-transition { pointer-events: none; }
  ::view-transition-old(root), ::view-transition-new(root) { animation-duration: .4s; }
  p { color: var(--muted); margin: 0 0 1rem; }
  .legend { display: flex; flex-wrap: wrap; gap: 1rem; font-size: 13px; color: var(--muted); margin-bottom: 1rem; }
  .legend i { display: inline-block; width: 16px; height: 16px; border-radius: 3px; margin-right: 6px; font: 600 11px/16px system-ui, sans-serif; text-align: center; }
  svg { width: 100%; height: auto; }
  svg text { fill: var(--fg); font-size: 12px; }
  svg .col { font-weight: 600; font-size: 11px; fill: var(--muted); }
  svg .count { font-size: 11px; fill: var(--muted); }
  svg .band { fill: var(--band); }
  svg .empty { fill: var(--muted); opacity: .3; }
  svg .named { fill: none; stroke-width: 1.2; stroke-opacity: .8; }
  svg .cursor { fill: var(--muted); fill-opacity: .25; }
  .scroll svg { cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; }
  .scroll:has(.keys:focus) { outline: 2px solid var(--fg); outline-offset: 2px; }
  .chart { display: flex; width: max-content; }
  .chart svg { flex: none; }
  .names { position: sticky; left: 0; z-index: 1; background: var(--bg); pointer-events: none; }
  .views { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: 1rem; }
  .views button { font: inherit; font-size: 13px; padding: .35rem .8rem; border-radius: 999px; border: 1px solid var(--muted); background: none; color: var(--fg); cursor: pointer; }
  .views button[aria-selected="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .views button:focus-visible, .view:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  .note { font-size: 13px; }
  .tools { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.5rem; margin-bottom: 1rem; font-size: 13px; color: var(--muted); }
  .tools[hidden] { display: none; }
  .tools > :not([hidden]) { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .tools button { font: inherit; min-height: 36px; padding: .35rem .8rem; border-radius: 8px; border: 1px solid var(--muted); background: var(--bg); color: var(--fg); cursor: pointer; }
  .tools button[aria-pressed="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .scroll { overflow-x: auto; }
  .scroll svg { width: auto; max-width: none; }
  .chart.fit, .fit .plot { width: 100%; }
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
  svg .letter { font-size: 10px; font-weight: 600; }
  svg .sign { fill: none; stroke: var(--fg); stroke-width: 1.75; }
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
  .table { margin-top: 1rem; font-size: 13px; }
  .table summary { width: max-content; padding: .35rem 0; cursor: pointer; }
  .table summary:focus-visible, .table .scroll:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  .table p { margin: .25rem 0 .75rem; }
  /* Small enough for every series to fit beside the names on a desktop screen. */
  table { border-collapse: separate; border-spacing: 0; font-size: 12px; }
  caption { padding: 0 .35rem .5rem; font-weight: 600; text-align: left; }
  th, td { padding: .4rem .35rem; text-align: left; white-space: nowrap; }
  thead th { vertical-align: top; }
  thead th { white-space: normal; }
  th small { display: block; color: var(--muted); font-weight: 400; }
  tbody tr:nth-child(odd) > * { background: var(--band); }
  tr > :first-child { position: sticky; left: 0; background: var(--bg); }
  footer { margin: 2rem 0 1rem; font-size: 12px; color: var(--muted); }
  /* Scrolls a focused link clear of #info, which is up to 35vh tall plus its padding. */
  footer a { color: inherit; scroll-margin-bottom: calc(35vh + 3rem); }
  footer a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  #info { position: sticky; bottom: 0; z-index: 2; margin: 1rem 0 0; padding: .75rem 1rem; border-radius: 8px; background: var(--band); color: var(--fg); min-height: 1.5em; max-height: 35vh; overflow-y: auto; box-shadow: 0 -2px 8px rgb(0 0 0 / .15); }
  @media (max-width: 600px) { body { padding: 1rem .5rem; } h1 { font-size: 1.3rem; } }
</style>
<noscript><style>.theme, .views, #info { display: none; } [data-chart] { aspect-ratio: auto !important; min-height: 0 !important; }</style></noscript>
</head>
<body>
<main>
<header>
<h1><img src="icon.svg" alt="" width="45" height="45">${esc(SITE.name)}</h1>
<button type="button" class="theme" role="switch" aria-checked="false" aria-label="Dark theme" title="Switch between light and dark"><span class="knob">
<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
</span></button>
</header>
<p>Which species appear in which series, seasons or individual episodes, and which appear together. Tap or hover a dot, species, series, season or episode for details.</p>
<div class="views" role="tablist" aria-label="Charts">
  <button type="button" role="tab" id="tab-series" aria-controls="view-series" data-view="series" aria-selected="true">By series</button>
  <button type="button" role="tab" id="tab-seasons" aria-controls="view-seasons" data-view="seasons" aria-selected="false" tabindex="-1">By season</button>
  <button type="button" role="tab" id="tab-aired" aria-controls="view-aired" data-view="aired" aria-selected="false" tabindex="-1">Episodes by air date</button>
  <button type="button" role="tab" id="tab-universe" aria-controls="view-universe" data-view="universe" aria-selected="false" tabindex="-1">Episodes in-universe</button>
  <button type="button" role="tab" id="tab-pairs" aria-controls="view-pairs" data-view="pairs" aria-selected="false" tabindex="-1">Species together</button>
  <button type="button" role="tab" id="tab-variety" aria-controls="view-variety" data-view="variety" aria-selected="false" tabindex="-1">Variety over time</button>
  <button type="button" role="tab" id="tab-absences" aria-controls="view-absences" data-view="absences" aria-selected="false" tabindex="-1">Debuts and absences</button>
  <button type="button" role="tab" id="tab-mentions" aria-controls="view-mentions" data-view="mentions" aria-selected="false" tabindex="-1">Seen or mentioned</button>
  <button type="button" role="tab" id="tab-quadrants" aria-controls="view-quadrants" data-view="quadrants" aria-selected="false" tabindex="-1">Quadrant mix</button>
</div>
<div class="legend">${legend}</div>
<div class="tools" hidden>
  <div role="group" aria-label="Zoom">Zoom ${ZOOMS.map((z, i) => `<button type="button" data-zoom="${i}" aria-pressed="${i === 0}">${z.label}</button>`).join('')}</div>
  <div role="group" aria-label="Scale" hidden>Scale <button type="button" data-scale="centred" aria-pressed="true">Centred</button><button type="button" data-scale="even" aria-pressed="false">Even</button></div>
  <div role="group" aria-label="Order" hidden>Order <button type="button" data-order="aired" aria-pressed="true">Air date</button><button type="button" data-order="universe" aria-pressed="false">In-universe</button></div>
  <div role="group" aria-label="Series">Series <button type="button" data-series="" aria-pressed="true">All</button>${data.series.filter((s) => data.episodes.some((e) => e.series === s.id)).map((s) => `<button type="button" data-series="${esc(s.id)}" aria-pressed="false" aria-label="${esc(`${s.id}: ${s.name}`)}" title="${esc(s.name)}">${esc(s.id)}</button>`).join('')}</div>
</div>
<section class="view" role="tabpanel" id="view-series" aria-labelledby="tab-series" tabindex="0" data-view="series">
<p class="note">Bigger dots mean a bigger role, worked out from the episodes a species is seen in: occasional (1–2 episodes), recurring (3 or more), or central (at least half the series' episodes, or a main-cast character). A hollow ring means the species is only mentioned in that series: named in dialogue or shown on a display, never seen.</p>
<div class="scroll" data-chart="series" style="width:100%;aspect-ratio:${width}/${height};min-height:${height}px"><noscript>The charts need JavaScript, but this one is also a table, below.</noscript></div>
<details class="table"><summary>Show as a table</summary>
<p>Roles are as in the chart. Mentioned means talked about but never seen, and a dash means neither.</p>
<div class="scroll" role="region" aria-label="Table of species by series" tabindex="0">${renderSeriesTable(firstChart)}</div>
</details>
</section>
<section class="view" role="tabpanel" id="view-seasons" aria-labelledby="tab-seasons" tabindex="0" data-view="seasons" hidden>
<p class="note">Each cell is one season, shaded by the share of its episodes the species is seen in: few<span class="scale"></span>all. A hollow ring means the species is only mentioned that season. The count on the right is episodes seen in. TOS season 0 is its pilot, <i>The Cage</i>.</p>
<div class="scroll" data-chart="seasons"></div>
</section>
<section class="view" role="tabpanel" id="view-aired" aria-labelledby="tab-aired" tabindex="0" data-view="aired" hidden>
<p class="note">${data.episodes.length} episodes, in the order they first aired. Year labels mark the air year. The ticks at the top show which series each episode is from, in separate rows where series overlap. Filled dots mark species seen in the episode, hollow rings species only mentioned; the count on the right is episodes seen in.</p>
<div class="scroll" data-chart="aired"></div>
</section>
<section class="view" role="tabpanel" id="view-universe" aria-labelledby="tab-universe" tabindex="0" data-view="universe" hidden>
<p class="note">The same episodes in in-universe chronological order, from time-travel trips to the 20th century to Discovery's 32nd century; episodes set in the same year keep air-date order. Year labels mark the in-universe year. The ticks at the top show which series each episode is from, in separate rows where series overlap. Filled dots: seen; hollow rings: only mentioned.</p>
<div class="scroll" data-chart="universe"></div>
</section>
<section class="view" role="tabpanel" id="view-pairs" aria-labelledby="tab-pairs" tabindex="0" data-view="pairs" hidden>
<p class="note">How often two species are seen in the same episode, compared with chance: less often (−)<span class="scale diverging"></span>more often (+). Grey is about what chance would give, and the strongest colours are 8 times more or less. Pairs seen together at least twice as often as chance have a +, and at most half as often a −. A small dot means the pair do meet, but too rarely to compare; blank means they never do, and wouldn't be expected to. Species that appear together are placed side by side. The count on the right is episodes seen in.</p>
<p class="note">Across all series, this mostly shows which species share a series. Pick one series to see who meets within it.</p>
<div class="scroll" data-chart="pairs"></div>
</section>
<section class="view" role="tabpanel" id="view-variety" aria-labelledby="tab-variety" tabindex="0" data-view="variety" hidden>
<p class="note">How many of the ${data.aliens.length} species in these charts are seen in each episode, in the order they first aired or in in-universe chronological order. Each dot is an episode; the line is the average of the 25 episodes around it. Labels at the top mark each series' first aired episode, and the years below them are air years or in-universe years, to match the order. Series often overlap, so pick one to follow it alone.</p>
<div class="scroll" data-chart="variety"></div>
</section>
<section class="view" role="tabpanel" id="view-absences" aria-labelledby="tab-absences" tabindex="0" data-view="absences" hidden>
<p class="note">When each species was seen, by air date, in order of first appearance. Bars are stretches with no break of more than a year; thin lines are the gaps between them. In the shaded years there were no episodes at all, so nobody could appear. The number on the right is the most episodes missed in one gap. With some series picked, first appearances and absences are within those series.</p>
<div class="scroll" data-chart="absences"></div>
</section>
<section class="view" role="tabpanel" id="view-mentions" aria-labelledby="tab-mentions" tabindex="0" data-view="mentions" hidden>
<p class="note">How often each species is on screen or only talked about. Filled bars count the episodes it is seen in; hollow bars, the episodes that mention it without showing it. The number on the right is the share of its episodes that only mention it, with the most talked-about species first.</p>
<div class="scroll" data-chart="mentions"></div>
</section>
<section class="view" role="tabpanel" id="view-quadrants" aria-labelledby="tab-quadrants" tabindex="0" data-view="quadrants" hidden>
<p class="note">Which quadrant each series leans towards, on a map of the galaxy. The lines cross at the average for all of Star Trek, so a dot in the Gamma corner means more Gamma species than usual, not mostly Gamma species. On the centred scale, the corners are the same size, so each half of an axis has its own scale. On the even scale, each axis has one scale all the way along. Humans, who are in every episode, and Q, who has no home quadrant, are left out. Pick a series to follow it from season to season.</p>
<div class="scroll" data-chart="leaning"></div>
<p class="note next">Where each series' species come from, humans included. An appearance is one species seen in one episode, so main characters' species weigh the most. Species count towards their home quadrant wherever they are met: Voyager's Vulcan and half-Klingon officers still count as Alpha and Beta.</p>
<div class="scroll" data-chart="quadrants"></div>
</section>
<footer>Made by <a href="${SITE.author.url}">${esc(SITE.author.name)}</a>. Episode data (episode lists, air dates, in-universe years and species) comes from <a href="https://memory-alpha.fandom.com/">Memory Alpha</a>, used under the <a href="https://creativecommons.org/licenses/by-nc/4.0/">Creative Commons Attribution-NonCommercial</a> licence. Data last updated <time datetime="${data.updated}">${formatTime(data.updated, 'UTC')}</time>. This is a non-commercial fan project and is not affiliated with Memory Alpha, Fandom, CBS Studios or Paramount. Star Trek and related marks are trademarks of CBS Studios Inc.</footer>
<div id="info" aria-live="polite">Tap a dot, species name, series, season or episode for details.</div>
</main>
<script type="application/json" id="episodes">${safeJson(packed)}</script>
<script>
${chartScript()}
</script>
<script>
  const themeSwitch = document.querySelector('.theme'), deviceDark = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (document.documentElement.dataset.theme || (deviceDark.matches ? 'dark' : 'light')) === 'dark';
  const showTheme = () => themeSwitch.setAttribute('aria-checked', isDark());
  const switchTheme = () => { setTheme(isDark() ? 'light' : 'dark', true); showTheme(); };
  // Fades the whole page from one theme to the other as a single picture, so thousands of dots don't each need their own transition.
  // Changes at once where the browser can't do that, or the device asks for less motion.
  themeSwitch.addEventListener('click', () => {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return switchTheme();
    // A second click during a fade cuts it short, which rejects this promise. The theme still changes.
    document.startViewTransition(switchTheme).ready.catch(() => {});
  });
  deviceDark.addEventListener('change', showTheme);
  showTheme();
  const updated = document.querySelector('footer time');
  updated.textContent = new Date(updated.dateTime).toLocaleString('en-GB', ${JSON.stringify(TIME_FORMAT)});
  const info = document.getElementById('info');
  const hint = info.textContent;
  document.querySelector('.views').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.getAttribute('aria-selected') === 'true') return;
    // The details are about the view being left, so clear them along with its selection.
    for (const chart of Object.values(drawn)) chart.clear();
    info.textContent = hint;
    document.querySelectorAll('.views button').forEach((x) => { x.setAttribute('aria-selected', x === b); x.tabIndex = x === b ? 0 : -1; });
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== b.dataset.view; });
    drawCharts();
  });
  // The tabs are one tab stop. Arrow keys, Home and End move between them, opening each as it gets focus.
  document.querySelector('.views').addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const tabs = [...document.querySelectorAll('.views button')], i = tabs.indexOf(e.target), last = tabs.length - 1;
    const to = { ArrowLeft: i ? i - 1 : last, ArrowRight: i < last ? i + 1 : 0, Home: 0, End: last }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    tabs[to].focus();
    tabs[to].click();
  });
  const hover = matchMedia('(hover: hover)').matches;
  let episodes, seasons, years;
  // How to draw each chart that isn't a list of episodes. They fit most screens at one size, so they have no zoom.
  const others = {
    // Always shows every series, so the filter and the other tools don't apply to it.
    series: { layout: () => SeriesChart.layoutSeries(episodes), render: SeriesChart.renderSeries, describe: SeriesChart.describeSeries, fixed: true },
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
  const shown = { zoom: 0, series: [], even: false, order: 'aired' }, drawn = {};
  const tools = document.querySelector('.tools');
  // Draws the charts in the open view, which can have more than one.
  function drawCharts() {
    const boxes = document.querySelectorAll('.view:not([hidden]) [data-chart]');
    tools.hidden = others[boxes[0].dataset.chart]?.fixed;
    // These aren't coloured by quadrant.
    document.querySelector('.legend').hidden = ['pairs', 'variety'].includes(boxes[0]?.dataset.chart);
    tools.querySelector('[aria-label="Scale"]').hidden = ![...boxes].some((x) => x.dataset.chart === 'leaning');
    tools.querySelector('[aria-label="Order"]').hidden = ![...boxes].some((x) => x.dataset.chart === 'variety');
    boxes.forEach(drawChart);
  }
  tools.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.zoom) shown.zoom = +b.dataset.zoom;
    else if (b.dataset.scale) shown.even = b.dataset.scale === 'even';
    else if (b.dataset.order) shown.order = b.dataset.order;
    else {
      // Each series button adds or removes its series. With none left, all are shown, as with the All button.
      const id = b.dataset.series;
      shown.series = !id ? [] : shown.series.includes(id) ? shown.series.filter((s) => s !== id) : [...shown.series, id];
    }
    tools.querySelectorAll('[data-zoom]').forEach((x) => x.setAttribute('aria-pressed', +x.dataset.zoom === shown.zoom));
    tools.querySelectorAll('[data-scale]').forEach((x) => x.setAttribute('aria-pressed', (x.dataset.scale === 'even') === shown.even));
    tools.querySelectorAll('[data-order]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.order === shown.order));
    tools.querySelectorAll('[data-series]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.series ? shown.series.includes(x.dataset.series) : !shown.series.length));
    drawCharts();
  });
  // Draws a chart when its tab is opened, unless it is already drawn with these settings.
  function drawChart(box) {
    const order = box.dataset.chart, was = drawn[order];
    const kind = others[order] || { layout: () => EpisodeChart.layoutChart(episodes, order, shown), render: EpisodeChart.renderChart, describe: EpisodeChart.describe };
    tools.querySelector('[aria-label="Zoom"]').hidden = order in others;
    if (was && (kind.fixed || (was.zoom === shown.zoom && was.even === shown.even && was.order === shown.order && String(was.series) === String(shown.series)))) return;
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
  drawCharts();
</script>
</body>
</html>
`);
}

function build(outDir = path.join(ROOT, 'dist')) {
  const data = loadData();
  validate(data);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), renderPage(data));
  for (const image of IMAGES) fs.copyFileSync(path.join(ROOT, 'assets', image), path.join(outDir, image));
  return path.join(outDir, 'index.html');
}

if (require.main === module) console.log(`Wrote ${path.relative(ROOT, build())}`);

module.exports = { QUADRANT_COLOURS, BACKGROUNDS, loadData, validate, orderEpisodes, renderPage, build };
