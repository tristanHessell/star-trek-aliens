// Guards data/episodes.json against a fetch that quietly returned less, such as after a change to the wiki's page layout.

// What to count in each series, and the share of it that may go before it is a problem. Episodes hardly ever go away;
// the rest shift a little as wiki pages are edited.
const COUNTS = [
  { label: 'episodes', allowed: 0.05, count: (eps) => eps.length },
  { label: 'episodes with their own in-universe date', allowed: 0.2, count: (eps) => eps.filter((e) => !e.yearEstimated).length },
  { label: 'species seen', allowed: 0.2, count: (eps) => new Set(eps.flatMap((e) => e.aliens)).size },
  { label: 'sightings of species', allowed: 0.2, count: (eps) => eps.reduce((n, e) => n + e.aliens.length, 0) },
  { label: 'mentions of species', allowed: 0.2, count: (eps) => eps.reduce((n, e) => n + (e.mentioned || []).length, 0) },
];
// A drop of only one or two is never a problem, so that small series don't trip over a single edit, unless nothing is left.
const SMALL_DROP = 2;

// Describes each count that fell sharply in the given series, from the previous episodes to the new ones.
function sharpDrops(previous, next, seriesIds) {
  return seriesIds.flatMap((id) => {
    const [before, after] = [previous, next].map((all) => all.filter((e) => e.series === id));
    return COUNTS.flatMap(({ label, allowed, count }) => {
      const was = count(before), now = count(after), drop = was - now;
      const sharp = drop > 0 && (now === 0 || (drop > SMALL_DROP && drop > was * allowed));
      return sharp ? [`${id}: ${label} fell from ${was} to ${now}`] : [];
    });
  });
}

module.exports = { sharpDrops };
