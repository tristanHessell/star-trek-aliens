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
    out.push(`<text class="col" x="${x}" y="${top - 12}" text-anchor="middle"><title>${esc(s.name)} (${s.start}–${s.end ?? 'present'})</title>${esc(s.id)}</text>`);
  });
  rows.forEach((a, r) => {
    const y = top + r * cell + cell / 2;
    const colour = QUADRANT_COLOURS[a.quadrant];
    if (r % 2 === 0) out.push(`<rect class="band" x="0" y="${y - cell / 2}" width="${width}" height="${cell}"/>`);
    out.push(`<text class="row" x="${left - 10}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(a.name)}</text>`);
    series.forEach((s, i) => {
      const level = a.presence[s.id];
      const cx = left + i * cell + cell / 2;
      if (!level) { out.push(`<circle class="empty" cx="${cx}" cy="${y}" r="2"/>`); return; }
      out.push(`<circle cx="${cx}" cy="${y}" r="${4 + level * 3}" fill="${colour}" fill-opacity="${0.35 + level * 0.2}"><title>${esc(a.name)} in ${esc(s.name)}: ${LEVEL_LABEL[level]}</title></circle>`);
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
</style>
</head>
<body>
<main>
<h1>Aliens across Star Trek</h1>
<p>Which species appear in which series. Bigger dots mean a bigger role: occasional, recurring, or main cast. Hover a dot for details.</p>
<div class="legend">${legend}</div>
${renderSvg(data)}
</main>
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
