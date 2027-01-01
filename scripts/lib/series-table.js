// The species × series chart as a plain table, for screen readers and for crawlers and AI agents that don't run JavaScript.
// Written into the page by scripts/build.js, from the chart's own layout so that the two always agree.
const { esc } = require('./episode-chart');

const WORDS = ['Mentioned', 'Occasional', 'Recurring', 'Central'];

function renderSeriesTable({ eps, rows }) {
  const heads = eps.map((s) => `<th scope="col">${esc(s.id)}<small>${esc(s.name)}</small></th>`);
  const lines = rows.map((r) => `<tr><th scope="row">${esc(r.name)}</th><td>${r.quadrant === '—' ? 'None' : esc(r.quadrant)}</td>`
    + `${[...r.marks.values()].map(({ level }) => `<td>${WORDS[level] ?? '–'}</td>`).join('')}</tr>`);
  return `<table><caption>Species by Star Trek series</caption>`
    + `<thead><tr><th scope="col">Species</th><th scope="col">Home quadrant</th>${heads.join('')}</tr></thead><tbody>${lines.join('')}</tbody></table>`;
}

module.exports = { WORDS, renderSeriesTable };
