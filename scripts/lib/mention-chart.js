// Paired bars for each species: the episodes it is seen in, and those that only mention it. Runs in the browser like
// episode-chart.js, which scripts/build.js inlines before it. Its layouts have the same shape as the episode charts', with
// a single column holding a species' two bars, so the pointer and keyboard code works on them.
const { esc } = require('./episode-chart');

const COLUMN = { name: 'Episodes' };

// Species mostly talked about come first: they are ordered by the share of their episodes that only mention them.
function layoutMentions({ aliens, episodes }, { series = [] } = {}) {
  const within = series.length ? episodes.filter((e) => series.includes(e.series)) : episodes;
  const rows = aliens.map((a) => {
    const seen = within.filter((e) => e.aliens.includes(a.name)), mentioned = within.filter((e) => e.mentioned.includes(a.name));
    return { ...a, seen, mentioned, share: mentioned.length / (seen.length + mentioned.length), marks: new Map([[0, 'both']]) };
  }).filter((r) => r.seen.length + r.mentioned.length)
    .sort((x, y) => y.share - x.share || y.mentioned.length - x.mentioned.length || y.seen.length - x.seen.length || x.name.localeCompare(y.name));
  const row = 30, left = 90, top = 40, right = 70, cell = 780;
  return {
    series, eps: [COLUMN], rows, within, cell, row, left, top, header: 0, longest: Math.max(...rows.map((r) => Math.max(r.seen.length, r.mentioned.length))),
    plot: cell, width: left + cell + right, height: top + rows.length * row + 10,
  };
}

const percent = (share) => `${Math.round(share * 100)}%`;

function renderMentions(c) {
  const { rows, within, longest, row, left, top, plot, width, height } = c;
  // Leaves room for the number at the end of the longest bar.
  const long = (n) => Math.round((n / longest) * (plot - 40) * 10) / 10;
  const bars = rows.map((r, i) => {
    const y = top + i * row, n = r.seen.length, m = r.mentioned.length;
    return (n ? `<rect x="${left}" y="${y + 3}" width="${long(n)}" height="11" rx="2" fill="${r.colour}"/>` : '')
      + `<text class="count" x="${left + long(n) + 6}" y="${y + 9}" dominant-baseline="middle">${n}</text>`
      + (m ? `<rect class="named" x="${left + 0.6}" y="${y + 16.6}" width="${Math.max(1, long(m) - 1.2)}" height="8.8" rx="2" stroke="${r.colour}"/>` : '')
      + `<text class="count" x="${left + long(m) + 6}" y="${y + 22}" dominant-baseline="middle">${m}</text>`
      + `<text class="row" x="${left + plot + 10}" y="${y + row / 2}" dominant-baseline="middle">${percent(r.share)}</text>`;
  });
  const bands = rows.map((_, i) => (i % 2 ? '' : `<rect class="band" x="0" y="${top + i * row}" width="${width}" height="${row}"/>`)).join('');
  const names = rows.map((r, i) => `<text class="row" x="${left - 10}" y="${top + i * row + row / 2}" text-anchor="end" dominant-baseline="middle">${esc(r.name)}</text>`);
  const which = c.series.length ? [...new Set(within.map((e) => e.seriesName))].join(', ') : 'Star Trek';
  return `<div class="chart"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" width="${left}" style="margin-right:-${left}px" aria-hidden="true">`
    + `${bands}<rect class="cursor" visibility="hidden"/>${names.join('')}</svg>`
    + `<svg class="plot mentions" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" tabindex="0" role="application" aria-label="Episodes of ${esc(which)} each alien species is seen in, and only mentioned in. Use the up and down arrow keys to move between species.">`
    + `${bands}<text class="col" x="${left}" y="${top - 12}">episodes</text><text class="col" x="${left + plot + 10}" y="${top - 12}">mentioned</text>${bars.join('')}<rect class="cursor" visibility="hidden"/></svg></div>`;
}

const count = (n) => `${n} episode${n === 1 ? '' : 's'}`;

function describeMentions(c, { row }) {
  const r = c.rows[row];
  if (!r) return `${count(c.within.length)}, with ${c.rows.length} species seen or mentioned`;
  // How many episodes of each series, most first.
  const bySeries = (eps) => {
    const n = new Map();
    for (const e of eps) n.set(e.series, (n.get(e.series) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([s, k]) => `${s} ${k}`).join(', ');
  };
  const part = (verb, eps) => (eps.length ? `${verb} in ${count(eps.length)} (${bySeries(eps)})` : `never ${verb}`);
  return `${r.name}: ${part('seen', r.seen)}; ${part('only mentioned', r.mentioned)}. ${percent(r.share)} of their episodes only mention them`;
}

module.exports = { layoutMentions, renderMentions, describeMentions };
