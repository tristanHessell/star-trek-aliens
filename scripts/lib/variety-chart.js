// How many species are seen in each episode, in air-date or in-universe order, with a moving average. Runs in the browser like
// episode-chart.js, which scripts/build.js inlines before it. Its layouts have the same shape as the episode charts', with
// the whole plot as a single row, so the pointer and keyboard code picks the episode at the pointer's horizontal position.
const { ORDERS, esc, orderEpisodes } = require('./episode-chart');

// Episodes in the moving average: the episode itself and up to 12 either side, about a season.
const EITHER_SIDE = 12;

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// The average of each value and those within `side` places of it. Near the ends there are fewer to average.
const smooth = (values, side) => values.map((_, i) => mean(values.slice(Math.max(0, i - side), i + side + 1)));

function layoutVariety({ episodes }, { series = [], order = 'aired' } = {}) {
  const eps = orderEpisodes(series.length ? episodes.filter((e) => series.includes(e.series)) : episodes, order);
  const counts = eps.map((e) => e.aliens.length);
  const max = Math.max(2, ...counts), unit = 26;
  const left = 40, top = 90, right = 20, row = (max + 1) * unit;
  // Where each series starts: the episode it premiered with. In in-universe order that isn't always its earliest, which can be a time-travel trip.
  const premieres = new Map();
  eps.forEach((e, i) => { if (!premieres.has(e.series) || e.aired < eps[premieres.get(e.series)].aired) premieres.set(e.series, i); });
  const starts = new Map([...premieres].sort((a, b) => a[1] - b[1]));
  // Fills the page's width, but keeps the episodes of a short series from spreading too far apart.
  const cell = Math.min(12, 880 / eps.length);
  return {
    order, series, eps, starts, counts, average: smooth(counts, EITHER_SIDE), max, unit, cell, row, left, top, header: 18,
    rows: [{ name: 'Species per episode', marks: new Map(eps.map((_, i) => [i, 'seen'])) }],
    plot: eps.length * cell, width: left + eps.length * cell + right, height: top + row + 10,
  };
}

function renderVariety(c) {
  const { eps, counts, average, max, unit, cell, row, left, top, plot, width, height } = c;
  const x = (i) => Math.round((left + (i + 0.5) * cell) * 10) / 10;
  const y = (n) => Math.round((top + row - (n + 0.5) * unit) * 10) / 10;
  const labels = [], breaks = [];
  // Mark where each series starts, on the first of three lines with room for its label.
  const ends = [-Infinity, -Infinity, -Infinity];
  let year, yearEnd = -Infinity;
  eps.forEach((e, i) => {
    const at = left + i * cell;
    if (c.starts.get(e.series) === i) {
      const line = Math.max(0, ends.findIndex((end) => at >= end));
      ends[line] = at + 32;
      labels.push(`<text class="col" x="${at + 3}" y="${52 - line * 16}">${esc(e.series)}</text>`);
      breaks.push(`M${at} ${43 - line * 16}V${top + row}`);
    }
    const now = ORDERS[c.order].mark(e);
    if (now !== year && at >= yearEnd) { labels.push(`<text class="year" x="${at + 2}" y="${top - 6}">${now}</text>`); year = now; yearEnd = at + 32; }
  });
  const scale = Array.from({ length: max + 1 }, (_, n) => n).filter((n) => n % 2 === 0);
  const dots = eps.map((_, i) => `<circle cx="${x(i)}" cy="${y(counts[i])}" r="${cell > 5 ? 4 : 2.5}"/>`);
  const line = average.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('');
  const which = c.series.length ? [...new Set(eps.map((e) => e.seriesName))].join(', ') : 'Star Trek';
  return `<div class="chart"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" width="${left}" style="margin-right:-${left}px" aria-hidden="true">`
    + `<rect class="cursor" visibility="hidden"/>${scale.map((n) => `<text class="count" x="${left - 10}" y="${y(n)}" text-anchor="end" dominant-baseline="middle">${n}</text>`).join('')}</svg>`
    + `<svg class="plot variety" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Number of alien species seen in each ${esc(which)} episode, ordered ${ORDERS[c.order].label}. Use the left and right arrow keys to move between episodes.">`
    + `<path class="grid" d="${scale.map((n) => `M${left} ${y(n)}H${left + plot}`).join('')}"/><path class="break" d="${breaks.join('')}"/>`
    + `${labels.join('')}<g class="each">${dots.join('')}</g><path class="average" d="${line}"/><rect class="cursor" visibility="hidden"/></svg></div>`;
}

const species = (n) => `${n} species`;

function describeVariety(c, { col }) {
  const e = c.eps[col];
  if (e) {
    return `${e.seriesName} ${e.code} "${e.title}" (aired ${e.aired}, set in ${e.year}${e.yearEstimated ? ' (estimated)' : ''}): ${species(e.aliens.length)} seen${e.aliens.length ? `: ${e.aliens.join(', ')}` : ''}. Average around it: ${c.average[col].toFixed(1)}`;
  }
  const most = Math.max(...c.counts), top = c.eps.filter((x) => x.aliens.length === most);
  const bySeries = [...c.starts.keys()].map((s) => `${s} ${mean(c.eps.filter((x) => x.series === s).map((x) => x.aliens.length)).toFixed(1)}`);
  return `Average species per episode: ${bySeries.join(', ')}. Most in one episode: ${most}, in ${top.slice(0, 3).map((x) => `${x.series} ${x.code} "${x.title}"`).join(', ')}${top.length > 3 ? ` and ${top.length - 3} more` : ''}`;
}

module.exports = { smooth, layoutVariety, renderVariety, describeVariety };
