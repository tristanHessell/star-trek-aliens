// Describes the difference between two versions of data/episodes.json as Markdown, for the pull request that
// .github/workflows/refresh-data.yml opens.

// GitHub allows 65,536 characters in a description; this leaves room for what the workflow adds.
const MAX_LENGTH = 50_000;

// Titles and codes come from a public wiki, so they are shown as code: no links, mentions or other formatting.
const code = (s) => `\`${String(s).replace(/[`\s]+/g, ' ').trim()}\``;
const nameOf = (e) => `${e.series} ${code(`${e.code} ${e.title}`)}`;
const keyOf = (e) => `${e.series}|${e.title}`;

const statusOf = (e, species) => (e.aliens.includes(species) ? 'seen' : (e.mentioned || []).includes(species) ? 'mentioned' : 'absent');
const year = (e) => `${e.year}${e.yearEstimated ? ' (estimated)' : ''}`;

function changesTo(before, after) {
  const out = [];
  if (before.code !== after.code) out.push(`code ${code(before.code)} → ${code(after.code)}`);
  if (before.aired !== after.aired) out.push(`aired ${before.aired} → ${after.aired}`);
  if (year(before) !== year(after)) out.push(`set in ${year(before)} → ${year(after)}`);
  for (const s of new Set([before, after].flatMap((e) => [...e.aliens, ...(e.mentioned || [])]))) {
    const [was, now] = [statusOf(before, s), statusOf(after, s)];
    if (was !== now) out.push(`${s} ${was} → ${now}`);
  }
  return out;
}

function summariseChanges(previous, next) {
  const [old, now] = [previous, next].map((all) => new Map(all.map((e) => [keyOf(e), e])));
  const added = next.filter((e) => !old.has(keyOf(e))).map((e) => `${nameOf(e)}, aired ${e.aired}: ${e.aliens.join(', ') || 'no tracked species'}`);
  const removed = previous.filter((e) => !now.has(keyOf(e))).map(nameOf);
  const changed = next.filter((e) => old.has(keyOf(e))).map((e) => [e, changesTo(old.get(keyOf(e)), e)])
    .filter(([, c]) => c.length).map(([e, c]) => `${nameOf(e)}: ${c.join('; ')}`);
  const section = (title, lines) => (lines.length ? [`## ${title} (${lines.length})`, '', ...lines.map((l) => `- ${l}`), ''] : []);
  const text = [
    ...section('New episodes', added), ...section('Removed episodes', removed), ...section('Changed episodes', changed),
  ].join('\n');
  if (text.length > MAX_LENGTH) return `${text.slice(0, text.lastIndexOf('\n', MAX_LENGTH))}\n\nThis list was cut short. The file's diff has the rest.\n`;
  return text || 'No episodes changed.\n';
}

module.exports = { summariseChanges };
