// Which quadrant each series leans towards, on a quadrant chart whose corners are the galaxy's quadrants, laid out as on
// Star Trek maps. Picking series draws each one's path from season to season. Runs in the browser like episode-chart.js,
// which scripts/build.js inlines before it.
//
// A place is { row, col }: row is a series, col 0 is the series as a whole, and the other columns are its seasons. The dots
// aren't in a grid, so this has its own locate, box and move functions.
const { esc } = require('./episode-chart');

// Gamma and Delta are the top half of the galaxy, Beta and Delta the right half.
const CORNERS = [
  { id: 'Gamma', right: false, top: true }, { id: 'Delta', right: true, top: true },
  { id: 'Alpha', right: false, top: false }, { id: 'Beta', right: true, top: false },
];
// Humans are in every episode, so they would pull every series towards Alpha.
const LEFT_OUT = 'Human';
const START = { row: 0, col: 0 };

// How many appearances come from each quadrant, and so the shares that place a dot: x is Beta and Delta, y is Gamma and
// Delta. Species with no home quadrant aren't counted. Null if there is nothing to count.
function tally(episodes, quadrantOf) {
  const n = Object.fromEntries(CORNERS.map((q) => [q.id, 0]));
  let total = 0;
  for (const e of episodes) for (const a of e.aliens) if (a !== LEFT_OUT && quadrantOf.get(a) in n) { n[quadrantOf.get(a)]++; total++; }
  return total ? { n, total, x: (n.Beta + n.Delta) / total, y: (n.Gamma + n.Delta) / total } : null;
}

const cornerOf = (p, average) => CORNERS.find((q) => q.right === p.x > average.x && q.top === p.y > average.y).id;

const LEFT = 76, TOP = 16, RIGHT = 8;
// Space between the edges of the plot and the ends of the axes, so that dots at 0% aren't cut off.
const PAD = 26;

// The lines are at the average. Normally they cross in the middle, so each half of an axis has its own scale. With even,
// each axis has one scale all the way along, so the corners differ in size. Fits the space it is given, so that all four corners are in view on a phone.
function layoutLeaning({ aliens, episodes }, { series = [], space = 960, even = false } = {}) {
  const halfWidth = Math.max(130, Math.min(430, Math.floor((space - LEFT - RIGHT) / 2)));
  const halfHeight = Math.max(180, Math.min(280, Math.round(halfWidth * 0.65)));
  const quadrantOf = new Map(aliens.map((a) => [a.name, a.quadrant]));
  const colours = Object.fromEntries(CORNERS.map((q) => [q.id, aliens.find((a) => a.quadrant === q.id)?.colour]));
  const sorted = [...episodes].sort((a, b) => a.aired.localeCompare(b.aired));
  const average = tally(sorted, quadrantOf);
  const all = [...new Set(sorted.map((e) => e.series))].map((id) => {
    const eps = sorted.filter((e) => e.series === id);
    const seasons = [...new Set(eps.map((e) => parseInt(e.code, 10)))].sort((a, b) => a - b)
      .map((season) => ({ season, ...tally(eps.filter((e) => parseInt(e.code, 10) === season), quadrantOf) }));
    return { name: id, fullName: eps[0].seriesName, whole: tally(eps, quadrantOf), seasons: seasons.filter((s) => s.total) };
  }).filter((r) => r.whole);
  // The average and the ends of the axes come from every series, so dots don't move when the choice of series changes.
  const every = all.flatMap((r) => [r.whole, ...r.seasons]);
  const end = (k) => Math.min(1, Math.max(Math.ceil(Math.max(...every.map((p) => p[k])) * 10), Math.floor(average[k] * 10) + 1) / 10);
  const ends = { x: end('x'), y: end('y') };
  const along = (v, mid, max, half) => {
    if (even) return PAD + (v / max) * 2 * (half - PAD);
    return v <= mid ? (mid ? PAD + (v / mid) * (half - PAD) : half) : half + ((v - mid) / (max - mid)) * (half - PAD);
  };
  const px = (v) => LEFT + along(v, average.x, ends.x, halfWidth);
  const py = (v) => TOP + 2 * halfHeight - along(v, average.y, ends.y, halfHeight);
  const place = (p, r) => ({ ...p, cx: px(p.x), cy: py(p.y), r, corner: cornerOf(p, average) });
  const rows = all.filter((r) => !series.length || series.includes(r.name)).map((r) => ({
    ...r, dots: [place(r.whole, 6), ...(series.length ? r.seasons.map((s) => place(s, 4)) : [])],
  }));
  return {
    series, rows, average, ends, colours, px, py, midX: px(average.x), midY: py(average.y), halfWidth, halfHeight, left: LEFT,
    // Names for the columns, by which a selection is found again after the choice of series changes.
    eps: ['whole', ...new Set(rows.flatMap((r) => r.seasons.map((s) => s.season)))],
    plot: 2 * halfWidth, width: LEFT + 2 * halfWidth + RIGHT, height: TOP + 2 * halfHeight + 50,
  };
}

// The dot nearest to a point, if it is close enough.
function locateDot(c, x, y, snap = 0) {
  let best = null, distance = Math.max(snap, 12);
  c.rows.forEach((r, row) => r.dots.forEach((d, col) => {
    const far = Math.hypot(d.cx - x, d.cy - y);
    if (far < distance) { best = { row, col }; distance = far; }
  }));
  return best;
}

function dotBox(c, { row, col }) {
  const d = c.rows[row].dots[col], r = d.r + 4;
  return { x: d.cx - r, y: d.cy - r, width: 2 * r, height: 2 * r, rx: r };
}

// Left and right step through a series and its seasons, up and down through the series.
function moveDot(c, { row, col }, key) {
  const last = c.rows[row].dots.length - 1;
  if (key === 'Home') return { row, col: 0 };
  if (key === 'End') return { row, col: last };
  if (key === 'ArrowLeft') return { row, col: Math.max(0, col - 1) };
  if (key === 'ArrowRight') return { row, col: Math.min(last, col + 1) };
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
  const to = Math.max(0, Math.min(c.rows.length - 1, row + (key === 'ArrowUp' ? -1 : 1)));
  return { row: to, col: Math.min(col, c.rows[to].dots.length - 1) };
}

// The same series and season in another layout, or null if it isn't there.
function dotIn(from, to, { row, col }) {
  const r = to.rows.findIndex((x) => x.name === from.rows[row].name);
  return r === -1 || !to.rows[r].dots[col] ? null : { row: r, col };
}

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// Puts each label in the free space nearest its dot, trying further out where dots crowd together.
function placeLabels(c, labels, dots, taken) {
  const { halfWidth, halfHeight } = c;
  const placed = [...taken, ...dots.map((d) => ({ x: d.cx - d.r - 1, y: d.cy - d.r - 1, w: 2 * d.r + 2, h: 2 * d.r + 2 }))];
  return labels.map(({ dot, text, whole }) => {
    const w = text.length * (whole ? 8.5 : 7) + 2, h = 14;
    let best;
    for (const gap of [3, 12, 22, 34, 48]) for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8, dx = Math.cos(angle), dy = Math.sin(angle);
      const x = dot.cx + dx * (dot.r + gap + w / 2), y = dot.cy + dy * (dot.r + gap + h / 2);
      const box = { x: x - w / 2, y: y - h / 2, w, h };
      const outside = box.x < LEFT || box.x + w > LEFT + 2 * halfWidth || box.y < TOP || box.y + h > TOP + 2 * halfHeight;
      // A label nearer to another dot than to its own looks like that one's.
      const near = (d) => Math.hypot(d.cx - Math.max(box.x, Math.min(box.x + w, d.cx)), d.cy - Math.max(box.y, Math.min(box.y + h, d.cy))) - d.r;
      const unclear = dots.some((d) => d !== dot && near(d) < near(dot) + 3);
      const cost = placed.reduce((sum, p) => sum + overlap(box, p), 0) * 10 + gap + (unclear ? 30 : 0) + (outside ? 1e6 : 0);
      if (!best || cost < best.cost) best = { cost, box, x, y, gap, dx, dy };
    }
    placed.push(best.box);
    return { ...best, dot, text, whole };
  });
}

const fixed = (v) => v.toFixed(1);
const percent = (share) => (share > 0 && share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`);

function renderLeaning(c) {
  const { rows, average, ends, colours, px, py, midX, midY, left, width, height, halfWidth, halfHeight } = c;
  const right = left + 2 * halfWidth, bottom = TOP + 2 * halfHeight;
  const taken = [];
  const corners = CORNERS.map((q) => {
    const x = q.right ? midX : left, y = q.top ? TOP : midY;
    const tx = q.right ? right - 10 : left + 10, ty = q.top ? TOP + 20 : midY + 20;
    taken.push({ x: q.right ? tx - 120 : tx, y: ty - 14, w: 120, h: 20 });
    return `<rect x="${fixed(x)}" y="${fixed(y)}" width="${fixed(q.right ? right - midX : midX - left)}" height="${fixed(q.top ? midY - TOP : bottom - midY)}" fill="${colours[q.id] || 'none'}" fill-opacity="0.12"/>`
      + `<text class="corner" x="${tx}" y="${ty}" text-anchor="${q.right ? 'end' : 'start'}">${q.id}${midX - left < 130 ? '' : ' Quadrant'}</text>`;
  });
  // Ticks every 10%, or 20% on a narrow chart, leaving out any too close to the average.
  const ticks = (max, at, mid, step = 1) => Array.from({ length: Math.floor(Math.round(max * 10) / step) + 1 }, (_, i) => (i * step) / 10).filter((v) => Math.abs(at(v) - mid) > (at === px ? 52 : 20));
  const axes = ticks(ends.x, px, midX, halfWidth < 250 ? 2 : 1).map((v) => `<text class="count" x="${fixed(px(v))}" y="${bottom + 16}" text-anchor="middle">${percent(v)}</text>`)
    .concat(ticks(ends.y, py, midY).map((v) => `<text class="count" x="${left - 8}" y="${fixed(py(v))}" text-anchor="end" dominant-baseline="middle">${percent(v)}</text>`));
  axes.push(`<text class="col" x="${fixed(midX)}" y="${bottom + 16}" text-anchor="middle">average ${percent(average.x)}</text>`,
    `<text class="col" x="${left - 8}" y="${fixed(midY - 7)}" text-anchor="end" dominant-baseline="middle">average</text><text class="col" x="${left - 8}" y="${fixed(midY + 7)}" text-anchor="end" dominant-baseline="middle">${percent(average.y)}</text>`,
    `<text class="col" x="${left + halfWidth}" y="${bottom + 38}" text-anchor="middle">Beta and Delta species, share of appearances →</text>`,
    `<text class="col" transform="translate(12 ${TOP + halfHeight}) rotate(-90)" text-anchor="middle">Gamma and Delta species, share of appearances →</text>`);
  const paths = rows.filter((r) => r.dots.length > 2).map((r) => `<path class="path" d="M${r.dots.slice(1).map((d) => `${fixed(d.cx)} ${fixed(d.cy)}`).join('L')}"/>`);
  // Labels also keep off the paths, given as small squares along them.
  for (const r of rows) for (let i = 2; i < r.dots.length; i++) {
    const [a, b] = [r.dots[i - 1], r.dots[i]], n = Math.ceil(Math.hypot(b.cx - a.cx, b.cy - a.cy) / 6) || 1;
    for (let k = 0; k <= n; k++) taken.push({ x: a.cx + ((b.cx - a.cx) * k) / n - 1, y: a.cy + ((b.cy - a.cy) * k) / n - 1, w: 2, h: 2 });
  }
  const circle = (d, whole) => `<circle class="${whole ? 'whole' : 'season'}" cx="${fixed(d.cx)}" cy="${fixed(d.cy)}" r="${d.r}"/>`;
  const dots = rows.map((r) => circle(r.dots[0], true)).concat(rows.flatMap((r) => r.dots.slice(1).map((d) => circle(d, false))));
  // With several paths, the first season also names its series.
  const labels = placeLabels(c, rows.map((r) => ({ dot: r.dots[0], text: r.name, whole: true }))
    .concat(rows.flatMap((r) => r.dots.slice(1).map((dot, i) => ({ dot, text: i === 0 && rows.length > 1 ? `${r.name} S${dot.season}` : `S${dot.season}` })))),
  rows.flatMap((r) => r.dots), taken).map((l) => {
    const { dot, box } = l;
    // A line from the dot to the nearest point of a label that is away from it.
    const tx = Math.max(box.x, Math.min(box.x + box.w, dot.cx)), ty = Math.max(box.y, Math.min(box.y + box.h, dot.cy));
    return (l.gap > 3 ? `<path class="leader" d="M${fixed(dot.cx + l.dx * dot.r)} ${fixed(dot.cy + l.dy * dot.r)}L${fixed(tx)} ${fixed(ty)}"/>` : '')
      + `<text class="${l.whole ? 'series' : 'count'}" x="${fixed(l.x)}" y="${fixed(l.y)}" text-anchor="middle" dominant-baseline="central">${esc(l.text)}</text>`;
  });
  // The page's code expects a strip of names beside the plot. The names here are on the dots, so it is empty.
  return `<div class="chart"><svg class="names" width="0" height="0" aria-hidden="true"><rect class="cursor" visibility="hidden"/></svg>`
    + `<svg class="plot leaning" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Which quadrant each series' species lean towards, compared with the average. Use the up and down arrow keys to move between series${c.series.length ? ', and left and right between seasons' : ''}.">`
    + `${corners.join('')}<path class="middle" d="M${fixed(midX)} ${TOP}V${bottom}M${left} ${fixed(midY)}H${right}"/>${axes.join('')}${paths.join('')}${dots.join('')}${labels.join('')}<rect class="cursor" visibility="hidden"/></svg></div>`;
}

function describeLeaning(c, { row, col }) {
  const r = c.rows[row], d = r.dots[col];
  const shares = CORNERS.map((q) => [q.id, d.n[q.id]]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${percent(n / d.total)}`);
  return `${r.fullName}${col ? ` season ${d.season}` : ''}: in the ${d.corner} corner. ${d.total} non-human appearance${d.total === 1 ? '' : 's'}: ${shares.join(', ')}`;
}

module.exports = { START, layoutLeaning, locateDot, dotBox, moveDot, dotIn, renderLeaning, describeLeaning };
