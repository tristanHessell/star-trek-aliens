// The species × series matrix: dot size shows how big a role a species plays in a series. Runs in the browser like
// episode-chart.js, which scripts/build.js inlines before it. Its layout has the same shape as the episode charts', with
// series as the columns (eps), so the pointer and keyboard code works on it. Every cell has a mark, even an empty one, so
// that each can be selected.
const { esc } = require('./episode-chart');

const LEVEL_LABEL = { 0: 'mentioned only', 1: 'occasional', 2: 'recurring', 3: 'main cast / central' };

// A species' level in a series, from the share of the series' episodes it is seen in: at least half is central
// (3), three or more episodes is recurring (2), fewer is occasional (1). aliens.json can raise a series to 3
// with mainCast, for main characters who are in only part of a run (Kes, Seven of Nine). Species only mentioned
// in a series get level 0.
const CENTRAL_SHARE = 0.5, RECURRING_EPISODES = 3;

function derivePresence({ series, aliens, episodes }) {
  const bySeries = series.map((s) => [s.id, episodes.filter((e) => e.series === s.id)]);
  return aliens.map((a) => {
    const presence = {}, counts = {};
    for (const [id, eps] of bySeries) {
      const seen = eps.filter((e) => e.aliens.includes(a.name)).length;
      const mentioned = eps.filter((e) => (e.mentioned || []).includes(a.name)).length;
      if (!seen && !mentioned && !a.mainCast?.[id]) continue;
      counts[id] = { seen, mentioned, total: eps.length };
      presence[id] = a.mainCast?.[id] || seen >= CENTRAL_SHARE * eps.length ? 3 : seen >= RECURRING_EPISODES ? 2 : seen ? 1 : 0;
    }
    return { ...a, presence, counts };
  });
}

// Species in the most series first, then those with the biggest roles.
function rank(aliens) {
  const levels = (a) => Object.values(a.presence).filter((l) => l > 0);
  const score = (a) => levels(a).length * 10 + levels(a).reduce((x, y) => x + y, 0);
  return [...aliens].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

// Takes the output of unpackEpisodes. rows[].marks maps a series' column to the species' { level, seen, mentioned, total }
// in it, or to {} if it is neither seen nor mentioned there.
function layoutSeries({ series, aliens, episodes }) {
  const rows = rank(derivePresence({ series, aliens, episodes })).map((a) => ({
    ...a, marks: new Map(series.map((s, i) => [i, s.id in a.presence ? { level: a.presence[s.id], ...a.counts[s.id] } : {}])),
  }));
  const cell = 34, row = 34, left = 120, top = 70, right = 140;
  return {
    eps: series, rows, cell, row, left, top, header: top,
    plot: series.length * cell, width: left + series.length * cell + right, height: top + rows.length * row + 20,
  };
}

// Unlike the other charts, this one scales to fit the page, so the names' strip is sized as a share of the width.
function renderSeries(c) {
  const { eps, rows, cell, row, left, top, plot, width, height } = c;
  const hit = (at, x, y, w, h) => `<rect class="hit" x="${x}" y="${y}" width="${w}" height="${h}"><title>${esc(describeSeries(c, at))}</title></rect>`;
  const heads = eps.map((s, i) => {
    const x = left + i * cell;
    return `<text class="col" x="${x + cell / 2}" y="${top - 12}" text-anchor="middle">${esc(s.id)}</text>${hit({ row: -1, col: i }, x, 0, cell, top)}`;
  });
  const bands = (w) => `<path class="band" d="${rows.map((r, i) => (i % 2 ? '' : `M0 ${top + i * row}h${w}v${row}h${-w}z`)).join('')}"/>`;
  const lines = rows.map((r, i) => {
    const y = top + i * row + row / 2;
    const cells = [...r.marks].map(([col, { level }]) => {
      const x = left + col * cell, cx = x + cell / 2;
      const dot = level ? `<circle cx="${cx}" cy="${y}" r="${4 + level * 3}" fill="${r.colour}" fill-opacity="${0.35 + level * 0.2}"/>`
        : level === 0 ? `<circle class="named" cx="${cx}" cy="${y}" r="4" stroke="${r.colour}"/>`
          : `<circle class="empty" cx="${cx}" cy="${y}" r="2"/>`;
      return dot + hit({ row: i, col }, x, y - row / 2, cell, row);
    });
    const n = [...r.marks.values()].filter((m) => m.level > 0).length, x = left + plot + 12;
    return `${cells.join('')}<rect x="${x}" y="${y - 6}" width="${n * 8}" height="12" rx="3" fill="${r.colour}" fill-opacity="0.7"/>`
      + `<text class="count" x="${x + n * 8 + 6}" y="${y}" dominant-baseline="middle">${n}</text>`;
  });
  const names = rows.map((r, i) => `<text class="row" x="${left - 10}" y="${top + i * row + row / 2}" text-anchor="end" dominant-baseline="middle">${esc(r.name)}</text>`);
  const share = `${(100 * left) / width}%`;
  return `<div class="chart fit"><svg class="names" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${left} ${height}" style="width:${share};margin-right:-${share}" aria-hidden="true">`
    + `${bands(left)}<rect class="cursor" visibility="hidden"/>${names.join('')}</svg>`
    + `<svg class="plot" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" tabindex="0" role="application" aria-label="Alien species by Star Trek series. Use the arrow keys to move between species and series.">`
    + `${bands(width)}<rect class="cursor" visibility="hidden"/>${heads.join('')}${lines.join('')}`
    + `<text class="col" x="${left + plot + 12}" y="${top - 12}">series</text></svg></div>`;
}

function describeSeries(c, { row, col }) {
  const s = c.eps[col], r = c.rows[row];
  if (!r) return `${s.name} (${s.start}–${s.end ?? 'present'})`;
  if (!s) return `${r.name}: ${[...r.marks].filter(([, m]) => 'level' in m).map(([i, m]) => `${c.eps[i].id} (${LEVEL_LABEL[m.level]})`).join(', ')}`;
  const { level, seen, mentioned, total } = r.marks.get(col), cast = r.mainCast?.[s.id];
  if (level === undefined) return `${r.name} not in ${s.name}`;
  const tally = `seen in ${seen} of ${total} episodes${mentioned ? `, mentioned only in ${mentioned} more` : ''}${cast ? `; main cast: ${cast}` : ''}`;
  return `${r.name} in ${s.name}: ${level ? LEVEL_LABEL[level] : 'mentioned, never seen'} (${tally})`;
}

module.exports = { derivePresence, rank, layoutSeries, renderSeries, describeSeries };
