// When each species first and last appeared, and its absences in between. Runs in the browser like episode-chart.js, which
// scripts/build.js inlines before it. Its layouts have the same shape as the episode charts', with calendar years as the
// columns (eps), so the pointer and keyboard code works on them. Bars are drawn at exact air dates within those columns.
const { esc, orderEpisodes } = require('./episode-chart');

// A break is more than a year unseen. Shorter ones are mostly those between seasons. A break is only an absence if there
// were episodes to miss: nobody could appear while the show was off air.
const BREAK = 1;
// Years with no episodes at all are shaded when they last longer than this.
const OFF_AIR = 2;

const DAY = 24 * 60 * 60 * 1000;
const yearsBetween = (a, b) => (Date.parse(b.aired) - Date.parse(a.aired)) / (365.25 * DAY);
// An air date as a year with a fraction: 1996-07-02 is about 1996.5.
function dateOf(e) {
  const y = +e.aired.slice(0, 4), start = Date.UTC(y, 0, 1);
  return y + (Date.parse(e.aired) - start) / (Date.UTC(y + 1, 0, 1) - start);
}

// The calendar years the episodes span. Kept between layouts, so that a place in one can be found in the next.
function groupYears({ aliens, episodes }) {
  const sorted = orderEpisodes(episodes, 'aired');
  const first = +sorted[0].aired.slice(0, 4), last = +sorted.at(-1).aired.slice(0, 4);
  return { aliens, episodes: sorted, years: Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i })) };
}

// rows[].marks maps a year's column to { seen, back, gap }: the episodes the species is seen in that year, the break they
// end if there is one, and for a year without any, the break it is part of. rows[].absences has the most missed first.
function layoutAbsences({ aliens, episodes, years }, { series = [] } = {}) {
  const within = series.length ? episodes.filter((e) => series.includes(e.series)) : episodes;
  const from = +within[0].aired.slice(0, 4), to = +within.at(-1).aired.slice(0, 4);
  const eps = years.filter((y) => y.year >= from && y.year <= to);
  const offAir = within.slice(1).map((e, i) => [within[i], e]).filter(([a, b]) => yearsBetween(a, b) > OFF_AIR);
  const place = new Map(within.map((e, i) => [e, i]));
  const rows = aliens.map((a) => {
    const seen = within.filter((e) => e.aliens.includes(a.name));
    if (!seen.length) return null;
    const breaks = [], spans = [[seen[0], seen[0]]], marks = new Map();
    seen.slice(1).forEach((e, i) => {
      const before = seen[i], years = yearsBetween(before, e);
      if (years > BREAK) { breaks.push({ before, after: e, years, missed: place.get(e) - place.get(before) - 1 }); spans.push([e, e]); } else spans.at(-1)[1] = e;
    });
    const first = +seen[0].aired.slice(0, 4), last = +seen.at(-1).aired.slice(0, 4);
    eps.forEach(({ year }, i) => {
      if (year < first || year > last) return;
      const inYear = seen.filter((e) => +e.aired.slice(0, 4) === year);
      marks.set(i, inYear.length ? { seen: inYear, back: breaks.find((x) => inYear.includes(x.after)) }
        : { seen: [], gap: breaks.find((x) => +x.before.aired.slice(0, 4) < year && +x.after.aired.slice(0, 4) > year) });
    });
    return { ...a, marks, seen, spans, absences: breaks.filter((x) => x.missed).sort((x, y) => y.missed - x.missed) };
  }).filter(Boolean).sort((x, y) => place.get(x.seen[0]) - place.get(y.seen[0]) || y.seen.length - x.seen.length || x.name.localeCompare(y.name));
  const cell = Math.min(60, Math.max(13, Math.floor(780 / eps.length))), row = 24, left = 90, top = 50, right = 70;
  return {
    series, eps, rows, within, offAir, cell, row, left, top, header: 24,
    plot: eps.length * cell, width: left + eps.length * cell + right, height: top + rows.length * row + 10,
  };
}

function renderAbsences(c) {
  const { eps, rows, within, offAir, cell, row, left, top, plot, width, height } = c;
  const x = (e) => Math.round((left + (dateOf(e) - eps[0].year) * cell) * 10) / 10;
  const labels = [], ticks = [];
  let end = -Infinity;
  eps.forEach(({ year }, i) => {
    const at = left + i * cell;
    // Label every fifth year when they are close together.
    if ((cell < 30 && year % 5) || at < end) return;
    labels.push(`<text class="year" x="${at + 2}" y="${top - 8}">${year}</text>`);
    ticks.push(`M${at} ${top - 18}V${height - 10}`);
    end = at + 28;
  });
  const off = offAir.map(([a, b]) => `<rect class="band" x="${x(a)}" y="${top - 38}" width="${x(b) - x(a)}" height="${height - top + 28}"/>`
    + `<text class="year" x="${(x(a) + x(b)) / 2}" y="${top - 26}" text-anchor="middle">${x(b) - x(a) > 70 ? 'no episodes' : ''}</text>`);
  const lines = rows.map((r, i) => {
    const y = top + i * row + row / 2;
    const bars = r.spans.map(([a, b]) => `<rect x="${x(a) - 2}" y="${y - 6}" width="${Math.round((x(b) - x(a) + 4) * 10) / 10}" height="12" rx="2"/>`).join('');
    return `<g fill="${r.colour}" stroke="${r.colour}"><path class="gone" d="M${x(r.seen[0])} ${y}H${x(r.seen.at(-1))}"/><g stroke="none">${bars}</g></g>`
      + `<text class="count" x="${left + plot + 10}" y="${y}" dominant-baseline="middle">${r.absences.length ? r.absences[0].missed : '–'}</text>`;
  });
  const names = rows.map((r, i) => `<text class="row" x="${left - 10}" y="${top + i * row + row / 2}" text-anchor="end" dominant-baseline="middle">${esc(r.name)}</text>`);
  const which = c.series.length ? [...new Set(within.map((e) => e.seriesName))].join(', ') : 'Star Trek';
  return `<div class="chart"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" width="${left}" style="margin-right:-${left}px" aria-hidden="true">`
    + `<rect class="cursor" visibility="hidden"/>${names.join('')}</svg>`
    + `<svg class="plot absences" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="When each alien species was seen in ${esc(which)}, by air year. Use the arrow keys to move between species and years.">`
    + `${off.join('')}<path class="grid" d="${ticks.join('')}"/>${labels.join('')}<text class="col" x="${left + plot + 10}" y="${top - 8}">missed</text>${lines.join('')}<rect class="cursor" visibility="hidden"/></svg></div>`;
}

const count = (n) => `${n} episode${n === 1 ? '' : 's'}`;
const titled = (e) => `${e.series} "${e.title}" (${e.aired.slice(0, 4)})`;
const lasting = (a) => `${a.years.toFixed(1)} years, ${a.missed ? `missing ${count(a.missed)}` : 'with no episodes to miss'}`;

function describeAbsence(c, { row, col }) {
  const r = c.rows[row], y = c.eps[col];
  if (!r) {
    const inYear = c.within.filter((e) => +e.aired.slice(0, 4) === y.year);
    if (!inYear.length) return `${y.year}: no episodes`;
    const debuts = c.rows.filter((x) => inYear.includes(x.seen[0])).map((x) => x.name);
    const back = c.rows.flatMap((x) => x.absences.filter((a) => inYear.includes(a.after)).map((a) => `${x.name} (${a.years.toFixed(1)} years)`));
    return `${y.year}: ${count(inYear.length)} of ${[...new Set(inYear.map((e) => e.series))].join(', ')}. First seen: ${debuts.join(', ') || 'none'}. Back after an absence: ${back.join(', ') || 'none'}`;
  }
  if (!y) {
    const gaps = r.absences.slice(0, 3).map((a) => `${titled(a.before)} to ${titled(a.after)}: ${lasting(a)}`);
    return `${r.name}: seen in ${count(r.seen.length)}, first in ${titled(r.seen[0])}, last in ${titled(r.seen.at(-1))}. Longest absences: ${gaps.join('; ') || 'none'}`;
  }
  const m = r.marks.get(col);
  if (m.gap) return `${r.name}: not seen in ${y.year}, between ${titled(m.gap.before)} and ${titled(m.gap.after)} (${lasting(m.gap)})`;
  if (!m.seen.length) return `${r.name}: not seen in ${y.year}`;
  const [first] = m.seen;
  const note = first === r.seen[0] ? `, for the first time in ${titled(first)}` : m.back ? `, back in ${titled(m.back.after)} after ${lasting(m.back)}` : '';
  return `${r.name} in ${y.year}: seen in ${count(m.seen.length)}${note}`;
}

module.exports = { groupYears, layoutAbsences, renderAbsences, describeAbsence };
