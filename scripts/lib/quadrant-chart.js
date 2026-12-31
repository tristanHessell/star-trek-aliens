// Which quadrants each series' species come from, as a stacked bar per series. Runs in the browser like episode-chart.js,
// which scripts/build.js inlines before it. Its layouts have the same shape as the episode charts', with quadrants as the
// columns (eps), but the parts of a bar differ in width, so it has its own locatePart and partBox.
const { esc } = require('./episode-chart');

const QUADRANTS = [['Alpha', 'Alpha Quadrant'], ['Beta', 'Beta Quadrant'], ['Gamma', 'Gamma Quadrant'], ['Delta', 'Delta Quadrant'], ['—', 'Extra-dimensional']]
  .map(([id, name]) => ({ id, name }));

// An appearance is one species seen in one episode, so an episode with three species counts three times.
// rows[].marks maps a quadrant's column to { n, share, start, species }, where start is the share before it in the bar.
function layoutQuadrants({ aliens, episodes }, { series = [] } = {}) {
  const quadrantOf = new Map(aliens.map((a) => [a.name, QUADRANTS.findIndex((q) => q.id === a.quadrant)]));
  const colours = QUADRANTS.map((q) => aliens.find((a) => a.quadrant === q.id)?.colour);
  const within = [...(series.length ? episodes.filter((e) => series.includes(e.series)) : episodes)].sort((a, b) => a.aired.localeCompare(b.aired));
  const makeRow = (name, fullName, eps) => {
    const species = QUADRANTS.map(() => ({}));
    let total = 0;
    for (const e of eps) for (const a of e.aliens) { const s = species[quadrantOf.get(a)]; s[a] = (s[a] || 0) + 1; total++; }
    const marks = new Map();
    let start = 0;
    species.forEach((s, i) => {
      const n = Object.values(s).reduce((x, y) => x + y, 0);
      if (!n) return;
      marks.set(i, { n, share: n / total, start, species: s });
      start += n / total;
    });
    return { name, fullName, total, marks };
  };
  const ids = [...new Set(within.map((e) => e.series))];
  const rows = ids.map((id) => { const eps = within.filter((e) => e.series === id); return makeRow(id, eps[0].seriesName, eps); }).filter((r) => r.total);
  if (rows.length > 1) rows.push(makeRow('Together', series.length ? 'The chosen series together' : 'All series together', within));
  const row = 34, left = 80, top = 40, right = 80, plot = 780;
  return {
    series, eps: QUADRANTS, rows, colours, cell: plot / QUADRANTS.length, row, left, top, header: 0,
    plot, width: left + plot + right, height: top + rows.length * row + 10,
  };
}

// The part of a bar at a point, in the same terms as locate in episode-chart.js.
function locatePart(c, x, y) {
  const row = Math.floor((y - c.top) / c.row);
  if (row < 0 || row >= c.rows.length || x < 0 || x > c.left + c.plot) return null;
  if (x < c.left) return { row, col: -1 };
  const at = (x - c.left) / c.plot;
  const cols = [...c.rows[row].marks];
  return { row, col: (cols.find(([, m]) => at < m.start + m.share) || cols.at(-1))[0] };
}

function partBox(c, { row, col }) {
  // Moving up from the first bar goes to row -1, where the episode charts have their ticks. Here it stays on that bar.
  const on = Math.max(0, row), m = c.rows[on].marks.get(col);
  return { x: m ? c.left + m.start * c.plot : 0, y: c.top + on * c.row, width: m ? m.share * c.plot : c.left, height: c.row };
}

// Black or white, whichever stands out more on a colour (WCAG contrast).
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) > (light + 0.05) / 0.05 ? '#fff' : '#000';
}

const percent = (share) => (share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`);

function renderQuadrants(c) {
  const { rows, colours, row, left, top, plot, width, height } = c;
  const bars = rows.map((r, i) => {
    const y = top + i * row;
    return [...r.marks].map(([col, m]) => {
      const x = left + m.start * plot, w = m.share * plot;
      // A gap between parts, but never so wide that it hides a thin one.
      return `<rect x="${x.toFixed(1)}" y="${y + 5}" width="${Math.max(1, w - 2).toFixed(1)}" height="${row - 10}" rx="${w > 8 ? 2 : 0}" fill="${colours[col]}"/>`
        + (w >= 34 ? `<text class="part" x="${(x + w / 2 - 1).toFixed(1)}" y="${y + row / 2}" text-anchor="middle" dominant-baseline="middle" style="fill:${inkOn(colours[col])}">${percent(m.share)}</text>` : '');
    }).join('') + `<text class="count" x="${left + plot + 10}" y="${y + row / 2}" dominant-baseline="middle">${r.total}</text>`;
  });
  const names = rows.map((r, i) => `<text class="row" x="${left - 10}" y="${top + i * row + row / 2}" text-anchor="end" dominant-baseline="middle">${esc(r.name)}</text>`);
  return `<div class="chart"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" width="${left}" style="margin-right:-${left}px" aria-hidden="true">`
    + `<rect class="cursor" visibility="hidden"/>${names.join('')}</svg>`
    + `<svg class="plot quadrants" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Share of each series' alien appearances by home quadrant. Use the arrow keys to move between series and quadrants.">`
    + `<text class="col" x="${left}" y="${top - 12}">share of appearances</text><text class="col" x="${left + plot + 10}" y="${top - 12}">total</text>${bars.join('')}<rect class="cursor" visibility="hidden"/></svg></div>`;
}

function describeQuadrants(c, { row, col }) {
  const r = c.rows[Math.max(0, row)], m = r.marks.get(col);
  if (!m) return `${r.fullName}: ${r.total} appearances by species: ${[...r.marks].map(([i, x]) => `${c.eps[i].name} ${percent(x.share)}`).join(', ')}`;
  const species = Object.entries(m.species).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n, k]) => `${n} ${k}`);
  return `${r.fullName}, ${c.eps[col].name}: ${m.n} of ${r.total} appearances (${percent(m.share)}): ${species.join(', ')}`;
}

module.exports = { layoutQuadrants, locatePart, partBox, inkOn, renderQuadrants, describeQuadrants };
