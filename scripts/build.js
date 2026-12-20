// Generates dist/index.html: a matrix of alien species × Star Trek series.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const QUADRANT_COLOURS = { Alpha: '#3b82f6', Beta: '#dc2626', Gamma: '#16a34a', Delta: '#d97706', '—': '#8b5cf6' };
const LEVEL_LABEL = { 1: 'occasional', 2: 'recurring', 3: 'main cast / central' };

function loadData(root = ROOT) {
  const series = JSON.parse(fs.readFileSync(path.join(root, 'data/series.json'), 'utf8'));
  const { aliens } = JSON.parse(fs.readFileSync(path.join(root, 'data/aliens.json'), 'utf8'));
  return { series, aliens };
}

function validate({ series, aliens }) {
  const ids = new Set(series.map((s) => s.id));
  for (const a of aliens) {
    for (const [id, level] of Object.entries(a.presence)) {
      if (!ids.has(id)) throw new Error(`${a.name}: unknown series "${id}"`);
      if (![1, 2, 3].includes(level)) throw new Error(`${a.name}: bad level ${level} for ${id}`);
    }
    if (!(a.quadrant in QUADRANT_COLOURS)) throw new Error(`${a.name}: unknown quadrant "${a.quadrant}"`);
  }
}

function rank(aliens) {
  const score = (a) => Object.keys(a.presence).length * 10 + Object.values(a.presence).reduce((x, y) => x + y, 0);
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
    const where = series.filter((s) => a.presence[s.id]).map((s) => `${s.id} (${LEVEL_LABEL[a.presence[s.id]]})`).join(', ');
    out.push(`<g class="tap" tabindex="0" data-tip="${esc(`${a.name}: ${where}`)}"><rect class="hit" x="0" y="${y - cell / 2}" width="${left}" height="${cell}"/><text class="row" x="${left - 10}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(a.name)}</text></g>`);
    series.forEach((s, i) => {
      const level = a.presence[s.id];
      const cx = left + i * cell + cell / 2;
      const tip = level ? `${a.name} in ${s.name}: ${LEVEL_LABEL[level]}` : `${a.name} not in ${s.name}`;
      const dot = level
        ? `<circle cx="${cx}" cy="${y}" r="${4 + level * 3}" fill="${colour}" fill-opacity="${0.35 + level * 0.2}"/>`
        : `<circle class="empty" cx="${cx}" cy="${y}" r="2"/>`;
      out.push(`<g class="tap" tabindex="0" data-tip="${esc(tip)}"><title>${esc(tip)}</title><rect class="hit" x="${cx - cell / 2}" y="${y - cell / 2}" width="${cell}" height="${cell}"/>${dot}</g>`);
    });
    const n = Object.keys(a.presence).length;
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
  main { max-width: 720px; margin: auto; }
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
  svg .hit { fill: transparent; }
  svg .tap { cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; }
  svg .tap.on .hit, svg .tap:focus-visible .hit { fill: var(--muted); fill-opacity: .25; }
  #info { position: sticky; bottom: 0; margin: 1rem 0 0; padding: .75rem 1rem; border-radius: 8px; background: var(--band); color: var(--fg); min-height: 1.5em; box-shadow: 0 -2px 8px rgb(0 0 0 / .15); }
  @media (max-width: 600px) { body { padding: 1rem .5rem; } h1 { font-size: 1.3rem; } }
</style>
</head>
<body>
<main>
<h1>Aliens across Star Trek</h1>
<p>Which species appear in which series. Bigger dots mean a bigger role: occasional, recurring, or main cast. Tap or hover a dot, species or series for details.</p>
<div class="legend">${legend}</div>
${renderSvg(data)}
<div id="info" aria-live="polite">Tap a dot, species name or series for details.</div>
</main>
<script>
  const info = document.getElementById('info');
  let on;
  const show = (g) => { if (on) on.classList.remove('on'); on = g; if (!g) return; g.classList.add('on'); info.textContent = g.dataset.tip; };
  document.querySelector('svg').addEventListener('click', (e) => show(e.target.closest('.tap')));
  document.querySelector('svg').addEventListener('focusin', (e) => show(e.target.closest('.tap')));
  if (matchMedia('(hover: hover)').matches) {
    document.querySelector('svg').addEventListener('mouseover', (e) => { const g = e.target.closest('.tap'); if (g) show(g); });
  }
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

module.exports = { loadData, validate, rank, renderSvg, renderPage, build };
