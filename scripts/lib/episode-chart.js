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
    series: series.map((x) => [x.id, x.name, x.start, x.end]),
    aliens: aliens.map((x) => [x.name, colours[x.quadrant], x.quadrant, ...(x.mainCast ? [x.mainCast] : [])]),
    episodes: episodes.map((e) => [s.get(e.series), e.code, e.title, e.aired, e.year, e.yearEstimated ? 1 : 0, ids(e.aliens), ids(e.mentioned)]),
  };
}

function unpackEpisodes({ series, aliens, episodes }) {
  const names = (ids) => ids.map((i) => aliens[i][0]);
  return {
    series: series.map(([id, name, start, end]) => ({ id, name, start, end })),
    aliens: aliens.map(([name, colour, quadrant, mainCast]) => ({ name, colour, quadrant, mainCast })),
    episodes: episodes.map(([s, code, title, aired, year, est, seen, mentioned]) => ({
      series: series[s][0], seriesName: series[s][1], code, title, aired, year, yearEstimated: !!est, aliens: names(seen), mentioned: names(mentioned),
    })),
  };
}

// Zoom levels: the width of an episode in px, and the radius of its dots.
const ZOOMS = [{ label: 'Small', cell: 5, dot: 2.4 }, { label: 'Medium', cell: 12, dot: 4 }, { label: 'Large', cell: 24, dot: 6 }];
// How far, in px, a tap can be from a dot and still pick it. Twice this is about the size of a fingertip.
const SNAP = 22;

// The strip above the plot has a tick per episode, in lanes: series whose episodes interleave get a lane each, so that a
// label can say whose ticks they are. Sizes in px: a lane's height, the room a label needs, how far apart a series'
// episodes can be and still share a lane without a new label, and how often a label repeats along a lane.
const LANE = 26, LABEL = 30, GAP = 150, REPEAT = 200;

// Each episode's lane, and where the labels go. Every tick belongs to the nearest label to its left in its lane.
function layoutLanes(eps, cell) {
  const spans = [], latest = new Map();
  eps.forEach((e, i) => {
    let span = latest.get(e.series);
    if (!span || (i - span.cols.at(-1)) * cell > GAP) {
      span = { series: e.series, cols: [] };
      spans.push(span);
      latest.set(e.series, span);
    }
    span.cols.push(i);
  });
  const ends = [], laneOf = [], labels = [];
  for (const { series, cols } of spans) {
    const x = cols[0] * cell;
    let lane = ends.findIndex((end) => end <= x);
    if (lane === -1) lane = ends.length;
    let last = -Infinity;
    for (const col of cols) {
      laneOf[col] = lane;
      if (col * cell - last >= REPEAT) { labels.push({ series, lane, col }); last = col * cell; }
    }
    ends[lane] = Math.max((cols.at(-1) + 1) * cell, last + LABEL);
  }
  return { count: ends.length, laneOf, labels };
}

// Everything needed to draw a chart, of the given series or of all if none are given, and look things up in it. rows[].marks maps an episode's column to 'seen' or 'mentioned'.
function layoutChart({ aliens, episodes }, order, { zoom = 0, series = [] } = {}) {
  const eps = orderEpisodes(series.length ? episodes.filter((e) => series.includes(e.series)) : episodes, order);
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
  const { cell, dot } = ZOOMS[zoom];
  const lanes = layoutLanes(eps, cell);
  const row = 24, left = 106, header = lanes.count * LANE + 4, top = header + 24, right = 60;
  return {
    order, series, eps, rows, cell, row, left, top, header, lanes, dot,
    plot: eps.length * cell, width: left + eps.length * cell + right, height: top + rows.length * row + 20,
  };
}

// Black or white, whichever stands out more on a colour (WCAG contrast).
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) > (light + 0.05) / 0.05 ? '#fff' : '#000';
}

// The letter that stands for a quadrant wherever its colour is used, so that nothing relies on telling colours apart.
const quadrantLetter = (quadrant) => (quadrant === '—' ? 'X' : quadrant[0]);

// A species' name beside its row, then its quadrant's letter on the quadrant's colour.
function speciesLabel({ name, quadrant, colour }, left, y) {
  return `<text class="row" x="${left - 28}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(name)}</text>`
    + `<rect x="${left - 23}" y="${y - 7}" width="14" height="14" rx="3" fill="${colour}"/>`
    + `<text class="letter" x="${left - 16}" y="${y}" text-anchor="middle" dominant-baseline="central" style="fill:${inkOn(colour)}">${quadrantLetter(quadrant)}</text>`;
}

// Path data for a row of circles.
function circles(xs, y, r) {
  const ring = ` ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  return xs.map((x) => `M${Math.round((x - r) * 10) / 10}${ring}`).join('');
}

// The plot, and the species names as a separate strip over its left end, which CSS keeps in view as the plot scrolls.
function renderChart(c) {
  const { eps, rows, cell, row, left, top, header, lanes, dot, plot, width, height } = c;
  const right = left + plot;
  const which = c.series.length ? [...new Set(eps.map((e) => e.seriesName))].join(', ') : 'Star Trek';
  const laneTop = (lane) => top - header + lane * LANE;
  const labels = lanes.labels.map((l) => `<text class="col" x="${left + l.col * cell}" y="${laneTop(l.lane) + 12}">${esc(l.series)}</text>`);
  const bands = [], ticks = [], tick = cell > 5 ? 2 : 1;
  // Shade every other run of consecutive episodes from one series, and label the changes of year.
  let shade = false, lastMark, markEnd = -Infinity;
  eps.forEach((e, i) => {
    const x = left + i * cell;
    if (i === 0 || eps[i - 1].series !== e.series) {
      shade = !shade;
      let len = 1;
      while (eps[i + len] && eps[i + len].series === e.series) len++;
      if (shade) bands.push(`M${x} ${top - header}h${len * cell}V${height}h${-len * cell}z`);
    }
    const mark = ORDERS[c.order].mark(e);
    if (mark !== lastMark && x >= markEnd) {
      labels.push(`<text class="year" x="${x + 2}" y="${top - header - 8}">${mark}</text>`);
      lastMark = mark; markEnd = x + 32;
    }
    ticks.push(`M${x + (cell - tick) / 2} ${laneTop(lanes.laneOf[i]) + 16}h${tick}v9h${-tick}z`);
  });
  const lines = rows.map((r, i) => {
    const y = top + i * row + row / 2;
    const dots = (kind, radius) => circles([...r.marks].filter(([, m]) => m === kind).map(([col]) => left + col * cell + cell / 2), y, radius);
    return `<path d="${dots('seen', dot)}" fill="${r.colour}" fill-opacity="0.85"/>`
      + `<path class="named" d="${dots('mentioned', dot - 0.6)}" stroke="${r.colour}"/>`
      + `<text class="count" x="${right + 10}" y="${y}" dominant-baseline="middle">${r.seen}</text>`;
  });
  const grid = rows.map((r, i) => `M${left} ${top + i * row + row / 2}H${right}`).join('');
  const names = rows.map((r, i) => speciesLabel(r, left, top + i * row + row / 2));
  return `<div class="chart"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" width="${left}" style="margin-right:-${left}px" aria-hidden="true">`
    + `<rect class="cursor" visibility="hidden"/>${names.join('')}</svg>`
    + `<svg class="plot" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Alien species by ${esc(which)} episode, ordered ${ORDERS[c.order].label}. Use the arrow keys to move between species and episodes.">`
    + `<path class="band" d="${bands.join('')}"/><rect class="cursor" visibility="hidden"/><path class="tick" d="${ticks.join('')}"/><path class="grid" d="${grid}"/>`
    + `${labels.join('')}${lines.join('')}</svg></div>`;
}

// A place in the chart is { row, col }. Row -1 is the strip of episode ticks; col -1 is the species names.

// The place at a point in the chart's own coordinates, or null if nothing is there. With snap, a point in a gap finds
// the nearest dot in its row that is within that many px.
function locate(c, x, y, snap = 0) {
  const row = y < c.top ? (y >= c.top - c.header ? -1 : null) : Math.floor((y - c.top) / c.row);
  const col = x < c.left ? (x >= 0 ? -1 : null) : Math.floor((x - c.left) / c.cell);
  if (row === null || col === null || row >= c.rows.length || col >= c.eps.length) return null;
  if (row === -1) return col === -1 ? null : { row, col };
  if (col === -1 || c.rows[row].marks.has(col)) return { row, col };
  let best = null, distance = snap;
  for (const m of c.rows[row].marks.keys()) {
    const d = Math.abs(c.left + (m + 0.5) * c.cell - x);
    if (d <= distance) { best = { row, col: m }; distance = d; }
  }
  return best;
}

// The same species and episode in another layout of the same data, or null if it isn't there.
function placeIn(from, to, { row, col }) {
  const r = row === -1 ? -1 : to.rows.findIndex((x) => x.name === from.rows[row].name);
  const e = col === -1 ? -1 : to.eps.indexOf(from.eps[col]);
  return (row !== -1 && r === -1) || (col !== -1 && e === -1) ? null : { row: r, col: e };
}

// Where to scroll a new layout so that what was on screen stays put: the selected episode if it was in view, or else the
// one in the middle. A chart that was at its start, or whose episode is now filtered out, goes to the start.
function scrollFor(from, to, scrollLeft, viewWidth, at) {
  const middle = (c, col) => c.left + (col + 0.5) * c.cell;
  let x = at && at.col !== -1 ? middle(from, at.col) : -1;
  // The names cover the left end of the view.
  if (x < scrollLeft + from.left || x > scrollLeft + viewWidth) {
    if (scrollLeft <= 0) return 0;
    x = scrollLeft + (from.left + viewWidth) / 2;
  }
  const col = Math.max(0, Math.min(from.eps.length - 1, Math.floor((x - from.left) / from.cell)));
  const now = to.eps.indexOf(from.eps[col]);
  return now === -1 ? 0 : Math.max(0, middle(to, now) - (x - scrollLeft));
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

module.exports = { ORDERS, ZOOMS, SNAP, esc, orderEpisodes, packEpisodes, unpackEpisodes, layoutChart, renderChart, locate, placeIn, scrollFor, boxOf, describe, moveFrom, inkOn, quadrantLetter, speciesLabel };
