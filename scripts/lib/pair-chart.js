// The species × species matrix: which species are seen in the same episodes, and whether that is more or less often than
// chance would give. Runs in the browser like episode-chart.js, which scripts/build.js inlines before it. Its layouts have
// the same shape as the episode charts', with species as the columns (eps), so the pointer and keyboard code works on them.
const { esc } = require('./episode-chart');

// With fewer episodes than this both shared and expected, a pair is too rare to say whether chance explains it.
const ENOUGH = 3;
// Colour is strongest at this many doublings from chance: 8 times as often, or an eighth.
const FULL = 3;
// Cells at least one doubling from chance, so twice as often or half, also get a + or −.
const SIGNED = 1 / FULL;

// How a pair compares with chance, on a scale from -1 (far less often) through 0 (as expected) to 1 (far more often), or
// null if there are too few episodes. Expected is how many they would share if each turned up independently of the other.
function compare(shared, expected) {
  if (Math.max(shared, expected) < ENOUGH) return null;
  return Math.max(-1, Math.min(1, Math.log2(shared / expected) / FULL));
}

// Orders species so that ones seen together are side by side: repeatedly joins the two groups with the highest average
// score, turning each group to put its best-matching ends together.
function cluster(names, score) {
  let groups = names.map((n) => [n]);
  const average = (g, h) => g.reduce((t, a) => t + h.reduce((u, b) => u + score(a, b), 0), 0) / (g.length * h.length);
  while (groups.length > 1) {
    let best = [-Infinity];
    groups.forEach((g, i) => groups.slice(i + 1).forEach((h, j) => {
      const s = average(g, h);
      if (s > best[0]) best = [s, g, h];
    }));
    const [, g, h] = best, flip = (x) => [...x].reverse();
    const [a, b] = [[g, h], [g, flip(h)], [flip(g), h], [flip(g), flip(h)]]
      .reduce((x, y) => (score(y[0].at(-1), y[1][0]) > score(x[0].at(-1), x[1][0]) ? y : x));
    groups = [[...a, ...b], ...groups.filter((x) => x !== g && x !== h)];
  }
  return groups[0] || [];
}

// Takes the output of unpackEpisodes. rows[].marks maps a column to { shared, expected, level }, or to { self: true } where
// a species meets itself.
function layoutPairs({ aliens, episodes }, { series = [] } = {}) {
  const within = series.length ? episodes.filter((e) => series.includes(e.series)) : episodes;
  const seen = new Map(), together = new Map();
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const e of within) for (const a of e.aliens) { add(seen, a); for (const b of e.aliens) add(together, `${a}|${b}`); }
  const pair = (a, b) => {
    const shared = together.get(`${a}|${b}`) || 0, expected = (seen.get(a) * seen.get(b)) / within.length;
    return { shared, expected, level: compare(shared, expected) };
  };
  const order = cluster(aliens.map((a) => a.name).filter((n) => seen.has(n)), (a, b) => pair(a, b).level ?? 0);
  const eps = order.map((n) => aliens.find((a) => a.name === n));
  const rows = eps.map((a, i) => ({ ...a, seen: seen.get(a.name), marks: new Map(eps.map((b, j) => [j, i === j ? { self: true } : pair(a.name, b.name)])) }));
  const cell = 24, row = 24, left = 90, top = 90, right = 50;
  return {
    series, eps, rows, cell, row, left, top, header: 84, total: within.length,
    seriesNames: [...new Set(within.map((e) => e.seriesName))],
    plot: eps.length * cell, width: left + eps.length * cell + right, height: top + rows.length * row + 10,
  };
}

function renderPairs(c) {
  const { eps, rows, cell, row, left, top, plot, width, height } = c;
  const signs = [];
  const cells = rows.map((r, i) => {
    const y = top + i * row;
    return [...r.marks].map(([col, m]) => {
      const x = left + col * cell;
      const box = (attrs) => `<rect x="${x + 1}" y="${y + 1}" width="${cell - 2}" height="${row - 2}" rx="2" ${attrs}/>`;
      if (m.self) return box('class="self"');
      if (m.level === null) return m.shared ? `<circle class="few" cx="${x + cell / 2}" cy="${y + row / 2}" r="2"/>` : '';
      if (Math.abs(m.level) >= SIGNED) signs.push(`M${x + cell / 2 - 4} ${y + row / 2}h8${m.level > 0 ? 'm-4 -4v8' : ''}`);
      return box(`style="fill:color-mix(in srgb,var(--${m.level < 0 ? 'less' : 'more'}) ${Math.round(Math.abs(m.level) * 100)}%,var(--mid))"`);
    }).join('') + `<text class="count" x="${left + plot + 10}" y="${y + row / 2}" dominant-baseline="middle">${r.seen}</text>`;
  });
  const names = rows.map((r, i) => `<text class="row" x="${left - 10}" y="${top + i * row + row / 2}" text-anchor="end" dominant-baseline="middle">${esc(r.name)}</text>`);
  const heads = eps.map((a, i) => { const x = left + i * cell + cell / 2; return `<text class="row" transform="translate(${x} ${top - 8}) rotate(-90)" dominant-baseline="middle">${esc(a.name)}</text>`; });
  const which = c.series.length ? c.seriesNames.join(', ') : 'Star Trek';
  return `<div class="chart"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" width="${left}" style="margin-right:-${left}px" aria-hidden="true">`
    + `<rect class="cursor" visibility="hidden"/>${names.join('')}</svg>`
    + `<svg class="plot pairs" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Alien species seen together in ${esc(which)} episodes. Use the arrow keys to move between pairs of species.">`
    + `${heads.join('')}${cells.join('')}<path class="sign" d="${signs.join('')}"/><rect class="cursor" visibility="hidden"/></svg></div>`;
}

const count = (n) => `${n} episode${n === 1 ? '' : 's'}`;
const rough = (n) => (n < 0.1 ? 'under 0.1' : n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n)));

function describePair(c, { row, col }) {
  const r = c.rows[row === -1 ? col : row];
  const m = row === -1 || col === -1 ? { self: true } : r.marks.get(col);
  if (m.self) {
    const others = [...r.marks].filter(([, x]) => x.shared).map(([i, x]) => ({ name: c.eps[i].name, ...x, ratio: x.shared / x.expected }));
    const list = (xs, text) => xs.slice(0, 5).map((x) => `${x.name} (${text(x)})`).join(', ') || 'none';
    const most = [...others].sort((a, b) => b.shared - a.shared);
    // Half as often again as chance, so that pairs about as frequent as expected aren't listed.
    const above = others.filter((x) => x.level !== null && x.ratio >= 1.5).sort((a, b) => b.ratio - a.ratio);
    return `${r.name}: seen in ${count(r.seen)}. Most often with: ${list(most, (x) => x.shared)}. Furthest above chance: ${list(above, (x) => `${rough(x.ratio)}×`)}`;
  }
  const other = c.rows[col], chance = rough(m.expected), ratio = m.shared / m.expected;
  const start = `${r.name} and ${other.name}: ${m.shared ? `together in ${count(m.shared)}` : 'never together'}`;
  const verdict = m.level === null ? `too few to compare with chance (${chance} expected)`
    : !m.shared ? `where chance would give ${chance}`
      : ratio >= 1.2 ? `${rough(ratio)} times the ${chance} expected by chance`
        : ratio <= 0.8 ? `fewer than the ${chance} expected by chance` : `about the ${chance} expected by chance`;
  return `${start}, ${verdict}. ${r.name} is seen in ${r.seen}, ${other.name} in ${other.seen}`;
}

module.exports = { compare, cluster, layoutPairs, renderPairs, describePair };
