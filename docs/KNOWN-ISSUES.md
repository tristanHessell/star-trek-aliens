# Known issues and data concerns

Concerns found while generating `data/episodes.json` with `npm run fetch` (940 episodes, December 2026). Each item says how it shows up and what would fix it. Ordered by impact.

## 1. Memory Alpha attribution is missing from the page (licence)

Memory Alpha content is licensed CC BY-NC. The episode data is derived from it, but the published page (`dist/index.html`) never credits Memory Alpha or names the licence. The credit is only in the `_note` field of `data/episodes.json`.

**Fix:** add a footer to `renderPage` in `scripts/build.js` that credits Memory Alpha with a link and names CC BY-NC. Keep the site non-commercial.

## 2. "Appears in" really means "linked from the episode page"

A species counts for an episode if the page's summary, cast list or References section links to it. The References section lists everything *mentioned*, so a species that is only named in dialogue or seen on a display counts the same as one on screen. Examples:

- *Upper Decks* and *The New Next Generation* (LD 5x08, 5x10) each list 7–9 species.
- Trill shows up in 29 of 50 Lower Decks episodes.

The species × episode grid therefore overstates presence, especially for Lower Decks, Prodigy and DS9, whose pages have long References lists.

**Fix options:** count only the Summary and cast sections and ignore References (fewer false positives, more misses), or label the view honestly as "appears in or is referenced". Either way, spot-check a sample of episodes against the episodes themselves.

## 3. `aliens.json` contradicts the episode data

`aliens.json` was hand-curated and is now out of step with the fetched episodes.

**Species the fetcher dropped** because `aliens.json` doesn't list them for that series (94 warnings in total). The most frequent:

| Series | Species dropped (episode count) |
|---|---|
| PRO | Andorian (15), Trill (9), Kazon (6), Bajoran (5), Caitian (5), Talaxian (3), Xindi, Hirogen, Gorn, Denobulan, Changeling (2 each) |
| DIS | Cardassian (9), Bajoran (9), Betazoid (7), Ferengi (6), Gorn (5), Illyrian (3) |
| PIC | Orion (8), Ferengi (7), Tellarite (6), Hirogen (2) |
| DS9 | Tellarite (4), Orion (3) |
| Others | TNG Tribble (2), SNW Tribble (2), SNW Q (2), SNW Caitian (2), LD Xindi (2), LD Denobulan (2), ENT Cardassian (2) |

Some of these are probably real appearances, for example Prodigy season 2's Andorians. Others are only references (Q in SNW, Cardassians in ENT). The full list is printed by `npm run fetch`.

**Presence levels that don't match the episode counts:**

| Species | Series | `aliens.json` level | Episodes linked | Concern |
|---|---|---|---|---|
| Tellarite | PRO | 1 occasional | 39 / 39 | Jankom Pog is main cast, so this should be 3 |
| Klingon | SNW | 1 | 18 / 40 | probably 2 |
| Vulcan | PIC | 1 | 19 / 30 | probably 2 |
| Vulcan / Klingon | PRO | 1 | 17 / 39, 13 / 39 | probably 2 |
| Trill / Borg / Tellarite | LD | 1 | 29, 19, 16 / 50 | probably references, see §2 |
| Caitian | TAS | 3 main cast | 6 / 22 | M'Ress is often uncredited or not linked; check |
| Aenar | SNW | 3 | 11 / 40 | Hemmer leaves after season 1; maybe 2 |
| Borg, Ocampa | VOY | 3 | 71, 63 / 168 | 3 is fair; Kes and Seven are each in only some seasons |
| Trill | VOY | 1 | 0 / 168 | no episode found; check, or remove |
| Jem'Hadar | PRO | 2 recurring | 0 / 39 | no episode found; check, or remove |
| Hirogen, Kelpien | LD | 1 | 0 / 50 | no episode found; check, or remove |

**Fix:** decide whether the series view should be derived from the episode data. That removes the contradiction, but it inherits §2. If not, review the rows above by hand. Either way, adding a species to a series in `aliens.json` and running `npm run fetch -- --offline` brings back the episodes the fetcher dropped.

## 4. In-universe years: estimates and approximations

- **29 episodes have no year on their page.** They use their series' first year, so they are placed too early, and the details panel marks them "estimated". The worst cases:
  - Lower Decks season 4–5 episodes placed in 2380 (they are set around 2381–2382).
  - Prodigy season 2 placed in 2383 (it is set around 2384–2385).
  - *Living Witness* (VOY) placed in 2371. Most of it is set centuries later.
  - *Storm Front*, Parts I and II (ENT) placed in 2151. They are set in 1944.

  **Fix:** add a per-episode override file (for example `data/episode-overrides.json`, keyed by series and code) that the fetcher applies after parsing.
- **Episodes that span several years** get the first linked year on the page. For example, *All Good Things...* spans 2364, 2370 and 2395, and *Endgame* spans 2378 and 2404.
- **TNG-era stardate fallback**: `2323 + floor(stardate / 1000)` is an approximation and can be off by a year.
- **Time-travel episodes** are placed in the year they're mostly set, so Picard season 2 (2024) sorts before Enterprise. This is intended, but it reads oddly next to the series view.

## 5. Air dates and episode codes

- **Codes follow Memory Alpha's numbering**, which for TOS is *production* order: *The Man Trap* is 1x05 although it aired first. Within TOS, codes don't match broadcast order.
- **"First aired" date:** *The Cage* is dated 1988 (its first complete broadcast), so in the air-date view one TOS episode sits among early TNG.
- **Streaming series:** for streaming series the date is the US premiere. International dates can differ by a day.

## 6. Character → species map (`data/characters.json`)

- **Mixed heritage:** characters of mixed species count as fully one: B'Elanna Torres → Klingon, Spock → Vulcan.
- **Ambiguous page titles:** "Zero", "Rom" and "Q" are matched by exact link target. A link to a different page with the same title would count wrongly. Seven of Nine is deliberately left out (human, ex-Borg).
- **Every appearance counts:** a character counts in every episode whose page links them, including mirror-universe versions, holograms and references in passing.
- **Incomplete list:** the map covers about 50 characters. Recurring characters who are missing make their species' episodes undercount.

## 7. Fetcher fragility

- **Depends on Memory Alpha internals:** the fetcher relies on Memory Alpha's internal `Module:EpisodeData/{CP,N,Y,M,D}` pages and their Lua table layout, read with regular expressions. A change on the wiki's side would break it or quietly return less. The unit tests use hand-written sample text, not real pages.
- **Unchecked link forms:** species links such as `[[Klingon Empire]]` or `[[Romulan Star Empire]]` are not matched. That is deliberate (they're polities, not species), but it hasn't been checked against real pages.
- **Windows:** `npm run fetch` sets `NODE_USE_ENV_PROXY=1` with POSIX shell syntax, so the command fails on Windows `cmd.exe`.
- **Not refreshed automatically:** the Pages workflow doesn't run the fetch, so `data/episodes.json` changes only when someone reruns it.

**Fix:** add a check that fails the fetch when an episode count or the number of species linked per series falls sharply compared with the committed data, and use `cross-env`, or a Node-side check, for the environment variable.

## 8. Page weight and usability

- **Page weight:** `dist/index.html` is about 2.9 MB of inline SVG (two 940-column charts). It loads slowly on mobile.
- **Tap targets:** at 5 px per episode, single episodes are hard to tap.
- **Series labels:** short runs of a series in the in-universe view get no label, only shading.

**Fix ideas:** render the episode charts client-side from embedded JSON, or add zoom, or filter by series or season.
