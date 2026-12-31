// The species × season heatmap. Runs in the browser like episode-chart.js, which scripts/build.js inlines before it.
// Its layouts have the same shape as the episode charts', with seasons in place of episodes (eps), so locate, moveFrom,
// placeIn, scrollFor and boxOf from episode-chart.js work on them too.
const { esc } = require('./episode-chart');

// The seasons, series by series in the order they first aired, with how many episodes each species is seen in and only
// mentioned in. Takes the output of unpackEpisodes. The season is the part of an episode's code before the "x".
function groupSeasons({ aliens, episodes }) {
  const bySeries = new Map();
  for (const e of [...episodes].sort((a, b) => a.aired.localeCompare(b.aired))) {
    const number = parseInt(e.code, 10);
    if (!bySeries.has(e.series)) bySeries.set(e.series, new Map());
    const seasons = bySeries.get(e.series);
    if (!seasons.has(number)) seasons.set(number, { series: e.series, seriesName: e.seriesName, number, from: e.aired.slice(0, 4), total: 0, seen: {}, mentioned: {} });
    const s = seasons.get(number);
    s.total++;
    s.to = e.aired.slice(0, 4);
    for (const n of e.aliens) s.seen[n] = (s.seen[n] || 0) + 1;
    for (const n of e.mentioned) s.mentioned[n] = (s.mentioned[n] || 0) + 1;
  }
  return { aliens, seasons: [...bySeries.values()].flatMap((m) => [...m.values()].sort((a, b) => a.number - b.number)) };
}

// rows[].marks maps a season's column to { seen, mentioned }, the species' episode counts in it.
function layoutSeasons({ aliens, seasons }, { series = [] } = {}) {
  const eps = series.length ? seasons.filter((s) => series.includes(s.series)) : seasons;
  const rows = aliens.map((a) => {
    const marks = new Map();
    let seen = 0, mentioned = 0;
    eps.forEach((s, i) => {
      const m = { seen: s.seen[a.name] || 0, mentioned: s.mentioned[a.name] || 0 };
      if (m.seen || m.mentioned) marks.set(i, m);
      seen += m.seen; mentioned += m.mentioned;
    });
    return { ...a, marks, seen, mentioned };
  }).filter((r) => r.marks.size)
    .sort((x, y) => y.seen - x.seen || y.mentioned - x.mentioned || x.name.localeCompare(y.name));
  const cell = 16, row = 24, left = 90, top = 50, right = 50;
  return {
    series, eps, rows, cell, row, left, top, header: 24,
    plot: eps.length * cell, width: left + eps.length * cell + right, height: top + rows.length * row + 10,
  };
}

// How strongly to colour a cell. It rises evenly with the share of the season's episodes, with no cut-offs, from a
// floor that keeps a single episode visible.
const shade = (share) => Math.round((0.15 + 0.85 * share) * 100) / 100;

function renderSeasons(c) {
  const { eps, rows, cell, row, left, top, plot, width, height } = c;
  const labels = [], breaks = [];
  eps.forEach((s, i) => {
    const x = left + i * cell;
    if (i === 0 || eps[i - 1].series !== s.series) {
      labels.push(`<text class="col" x="${x + 2}" y="${top - 32}">${esc(s.series)}</text>`);
      breaks.push(`M${x} ${top - 42}V${height - 10}`);
    }
    labels.push(`<text class="year" x="${x + cell / 2}" y="${top - 8}" text-anchor="middle">${s.number}</text>`);
  });
  const cells = rows.map((r, i) => {
    const y = top + i * row;
    const marks = [...r.marks].map(([col, m]) => {
      const x = left + col * cell;
      return m.seen ? `<rect x="${x + 1}" y="${y + 1}" width="${cell - 2}" height="${row - 2}" rx="2" fill-opacity="${shade(m.seen / eps[col].total)}"/>`
        : `<circle class="named" cx="${x + cell / 2}" cy="${y + row / 2}" r="3" stroke="${r.colour}"/>`;
    });
    return `<g fill="${r.colour}">${marks.join('')}</g><text class="count" x="${left + plot + 10}" y="${y + row / 2}" dominant-baseline="middle">${r.seen}</text>`;
  });
  const grid = rows.map((r, i) => `M${left} ${top + i * row + row / 2}H${left + plot}`).join('');
  const names = rows.map((r, i) => `<text class="row" x="${left - 10}" y="${top + i * row + row / 2}" text-anchor="end" dominant-baseline="middle">${esc(r.name)}</text>`);
  const which = c.series.length ? [...new Set(eps.map((s) => s.seriesName))].join(', ') : 'Star Trek';
  return `<div class="chart"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" width="${left}" style="margin-right:-${left}px" aria-hidden="true">`
    + `<rect class="cursor" visibility="hidden"/>${names.join('')}</svg>`
    + `<svg class="plot seasons" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Alien species by ${esc(which)} season. Use the arrow keys to move between species and seasons.">`
    + `<path class="grid" d="${grid}"/><path class="break" d="${breaks.join('')}"/>${labels.join('')}${cells.join('')}<rect class="cursor" visibility="hidden"/></svg></div>`;
}

const nameOf = (s) => (s.number === 0 ? `${s.seriesName} pilot (season 0)` : `${s.seriesName} season ${s.number}`);
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const percent = (m, s) => `${Math.round((100 * m.seen) / s.total)}%`;

function describeSeason(c, { row, col }) {
  const s = c.eps[col], r = c.rows[row];
  if (!r) {
    const list = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n, k]) => `${n} ${k}`).join(', ') || 'none';
    return `${nameOf(s)}: ${count(s.total, 'episode')}, aired ${s.from}${s.to === s.from ? '' : `–${s.to}`}. Episodes seen in: ${list(s.seen)}. Mentioned only: ${list(s.mentioned)}`;
  }
  if (s) {
    const m = r.marks.get(col);
    if (!m.seen) return `${r.name} in ${nameOf(s)}: mentioned in ${m.mentioned} of ${count(s.total, 'episode')}, never seen`;
    return `${r.name} in ${nameOf(s)}: seen in ${m.seen} of ${count(s.total, 'episode')} (${percent(m, s)})${m.mentioned ? `, mentioned only in ${m.mentioned} more` : ''}`;
  }
  const seen = [...r.marks].filter(([, m]) => m.seen);
  if (!seen.length) return `${r.name}: never seen, mentioned in ${count(r.mentioned, 'episode')}`;
  return `${r.name}: seen in ${count(r.seen, 'episode')} across ${count(seen.length, 'season')}: ${seen.map(([i, m]) => `${c.eps[i].series} ${c.eps[i].number} (${percent(m, c.eps[i])})`).join(', ')}`;
}

module.exports = { groupSeasons, layoutSeasons, renderSeasons, describeSeason, shade };
