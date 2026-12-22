// The species × episode chart. Runs in the browser: scripts/build.js inlines this file into the page, next to the
// data from packEpisodes, and the page draws each chart when its tab is first opened. Tests import it directly.
//
// Hundreds of dots share one <path> per species, so the chart stays small. What is under the pointer is worked out
// from its position (locate), not from an element per dot.

// Episode orderings: by original air date, or by in-universe year (ties broken by air date).
const byAired = (a, b) => (a.aired < b.aired ? -1 : a.aired > b.aired ? 1 : 0);
const ORDERS = {
  aired: { label: 'by air date', sort: byAired, mark: (e) => e.aired.slice(0, 4) },
  universe: { label: 'in-universe', sort: (a, b) => a.year - b.year || byAired(a, b), mark: (e) => String(e.year) },
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function orderEpisodes(episodes, order) {
  return [...episodes].sort(ORDERS[order].sort);
}

// Compact form of the data for embedding in the page: arrays, with series and species as indexes.
function packEpisodes({ series, aliens, episodes }, colours) {
  const s = new Map(series.map((x, i) => [x.id, i]));
  const a = new Map(aliens.map((x, i) => [x.name, i]));
  const ids = (names) => (names || []).map((n) => a.get(n));
  return {
    series: series.map((x) => [x.id, x.name]),
    aliens: aliens.map((x) => [x.name, colours[x.quadrant]]),
    episodes: episodes.map((e) => [s.get(e.series), e.code, e.title, e.aired, e.year, e.yearEstimated ? 1 : 0, ids(e.aliens), ids(e.mentioned)]),
  };
}

function unpackEpisodes({ series, aliens, episodes }) {
  const names = (ids) => ids.map((i) => aliens[i][0]);
  return {
    aliens: aliens.map(([name, colour]) => ({ name, colour })),
    episodes: episodes.map(([s, code, title, aired, year, est, seen, mentioned]) => ({
      series: series[s][0], seriesName: series[s][1], code, title, aired, year, yearEstimated: !!est, aliens: names(seen), mentioned: names(mentioned),
    })),
  };
}

// Everything needed to draw a chart and look things up in it. rows[].marks maps an episode's column to 'seen' or 'mentioned'.
function layoutChart({ aliens, episodes }, order) {
  const eps = orderEpisodes(episodes, order);
  const marksOf = new Map(aliens.map((a) => [a.name, new Map()]));
  eps.forEach((e, i) => {
    for (const n of e.mentioned) marksOf.get(n).set(i, 'mentioned');
    for (const n of e.aliens) marksOf.get(n).set(i, 'seen');
  });
  const rows = aliens.map((a) => {
    const marks = marksOf.get(a.name);
    const seen = [...marks.values()].filter((m) => m === 'seen').length;
    return { ...a, marks, seen, mentioned: marks.size - seen };
  }).filter((r) => r.marks.size)
    .sort((x, y) => y.seen - x.seen || y.mentioned - x.mentioned || x.name.localeCompare(y.name));
  // Dense layout when there are many episodes (the full fetched list is ~900).
  const dense = eps.length > 150;
  const cell = dense ? 5 : 16, row = 24, left = 120, top = 74, right = 60;
  return {
    order, eps, rows, dense, cell, row, left, top, header: 30, dot: dense ? 2.4 : 5,
    plot: eps.length * cell, width: left + eps.length * cell + right, height: top + rows.length * row + 20,
  };
}

// Path data for a row of circles.
function circles(xs, y, r) {
  const ring = ` ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  return xs.map((x) => `M${Math.round((x - r) * 10) / 10}${ring}`).join('');
}

function renderChart(c) {
  const { eps, rows, cell, row, left, top, header, dot, plot, width, height } = c;
  const right = left + plot;
  const labels = [], bands = [], ticks = [], tick = c.dense ? 1 : 2;
  // Shade every other run of consecutive episodes from one series, and label the runs and changes of year.
  let shade = false, lastMark, seriesEnd = -Infinity, markEnd = -Infinity;
  eps.forEach((e, i) => {
    const x = left + i * cell;
    if (i === 0 || eps[i - 1].series !== e.series) {
      shade = !shade;
      let len = 1;
      while (eps[i + len] && eps[i + len].series === e.series) len++;
      if (shade) bands.push(`M${x} ${top - header}h${len * cell}V${height}h${-len * cell}z`);
      // Label a run only if it is wide enough to hold the label, so short interleaved runs don't mislabel long ones.
      if (x >= seriesEnd && len * cell >= 26) { labels.push(`<text class="col" x="${x + 2}" y="${top - 36}">${esc(e.series)}</text>`); seriesEnd = x + 34; }
    }
    const mark = ORDERS[c.order].mark(e);
    if (mark !== lastMark && x >= markEnd) {
      labels.push(`<text class="year" x="${x + 2}" y="${top - 52}">${mark}</text>`);
      lastMark = mark; markEnd = x + 32;
    }
    ticks.push(`M${x + (cell - tick) / 2} ${top - 22}h${tick}v14h${-tick}z`);
  });
  const lines = rows.map((r, i) => {
    const y = top + i * row + row / 2;
    const dots = (kind, radius) => circles([...r.marks].filter(([, m]) => m === kind).map(([col]) => left + col * cell + cell / 2), y, radius);
    return `<text class="row" x="${left - 10}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(r.name)}</text>`
      + `<path d="${dots('seen', dot)}" fill="${r.colour}" fill-opacity="0.85"/>`
      + `<path class="named" d="${dots('mentioned', dot - 0.6)}" stroke="${r.colour}"/>`
      + `<text class="count" x="${right + 10}" y="${y}" dominant-baseline="middle">${r.seen}</text>`;
  });
  const grid = rows.map((r, i) => `M${left} ${top + i * row + row / 2}H${right}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Alien species by Star Trek episode, ordered ${ORDERS[c.order].label}. Use the arrow keys to move between species and episodes.">`
    + `<path class="band" d="${bands.join('')}"/><rect class="cursor" visibility="hidden"/><path class="tick" d="${ticks.join('')}"/><path class="grid" d="${grid}"/>`
    + `${labels.join('')}${lines.join('')}</svg>`;
}

// A place in the chart is { row, col }. Row -1 is the strip of episode ticks; col -1 is the species names.

// The place at a point in the chart's own coordinates, or null if nothing is there.
function locate(c, x, y) {
  const row = y < c.top ? (y >= c.top - c.header ? -1 : null) : Math.floor((y - c.top) / c.row);
  const col = x < c.left ? (x >= 0 ? -1 : null) : Math.floor((x - c.left) / c.cell);
  if (row === null || col === null || row >= c.rows.length || col >= c.eps.length) return null;
  if (row === -1) return col === -1 ? null : { row, col };
  return col === -1 || c.rows[row].marks.has(col) ? { row, col } : null;
}

// The box to highlight for a place.
function boxOf(c, { row, col }) {
  return {
    x: col === -1 ? 0 : c.left + col * c.cell, y: row === -1 ? c.top - c.header : c.top + row * c.row,
    width: col === -1 ? c.left : c.cell, height: row === -1 ? c.header : c.row,
  };
}

function describe(c, { row, col }) {
  const e = c.eps[col], r = c.rows[row];
  const est = e?.yearEstimated ? ' (estimated)' : '';
  if (!r) return `${e.seriesName} ${e.code} "${e.title}": aired ${e.aired}, set in ${e.year}${est}. Seen: ${e.aliens.join(', ') || 'none'}. Mentioned: ${e.mentioned.join(', ') || 'none'}`;
  if (e) return `${r.name} ${r.marks.get(col)} in ${e.series} ${e.code} "${e.title}" (aired ${e.aired}, set in ${e.year}${est})`;
  const list = (kind) => [...r.marks].filter(([, m]) => m === kind).map(([i]) => `${c.eps[i].series} ${c.eps[i].code}`).join(', ') || 'none';
  return `${r.name}: seen in ${r.seen}: ${list('seen')}; mentioned only in ${r.mentioned}: ${list('mentioned')}`;
}

// Where a key press goes from a place, or null if the key does nothing here. Along a species' row, left and right step
// between its marked episodes. Up and down go to the marked episode nearest to column `near`, so passing through
// a sparse row doesn't lose your place.
function moveFrom(c, at, key, near = at.col) {
  const { row, col } = at;
  const cols = row === -1 ? c.eps.map((_, i) => i) : [-1, ...c.rows[row].marks.keys()];
  if (key === 'Home') return { row, col: cols[0] };
  if (key === 'End') return { row, col: cols[cols.length - 1] };
  if (key === 'ArrowLeft') return { row, col: cols[Math.max(0, cols.indexOf(col) - 1)] };
  if (key === 'ArrowRight') return { row, col: cols[Math.min(cols.length - 1, cols.indexOf(col) + 1)] };
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
  const to = Math.max(-1, Math.min(c.rows.length - 1, row + (key === 'ArrowUp' ? -1 : 1)));
  if (to === row) return at;
  if (to === -1) return { row: to, col: Math.max(0, near) };
  if (near === -1) return { row: to, col: -1 };
  return { row: to, col: [...c.rows[to].marks.keys()].reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a)) };
}

module.exports = { ORDERS, esc, orderEpisodes, packEpisodes, unpackEpisodes, layoutChart, renderChart, locate, boxOf, describe, moveFrom };
