# Known issues and data concerns

Concerns found while generating `data/episodes.json` with `npm run fetch` (940 episodes, December 2026). Each item says how it shows up and what would fix it. Ordered by impact.

## 1. In-universe years: estimates and approximations

- **Missing years:** 22 episodes have no date on their page. They take the year of the nearest dated episode in the same season and stay marked "estimated": Lower Decks seasons 4–5, Prodigy season 2, three Strange New Worlds episodes and two Discovery season 4 episodes. These are probably right to within a year. Pin any that are wrong in `data/episode-overrides.json`.
- **Episodes that span several years** get the first linked year on the page. For example, *All Good Things...* spans 2364, 2370 and 2395, and *Endgame* spans 2378 and 2404.
- **TNG-era stardate fallback**: `2323 + floor(stardate / 1000)` is an approximation and can be off by a year.
- **Time-travel episodes** are placed in the year they're mostly set, so Picard season 2 (2024) sorts before Enterprise. This is intended, but it reads oddly next to the series view.

## 2. Air dates and episode codes

- **Codes follow Memory Alpha's numbering**, which for TOS is *production* order: *The Man Trap* is 1x05 although it aired first. Within TOS, codes don't match broadcast order.
- **"First aired" date:** *The Cage* is dated 1988 (its first complete broadcast), so in the air-date view one TOS episode sits among early TNG.
- **Streaming series:** for streaming series the date is the US premiere. International dates can differ by a day.

## 3. Character species

Each character's species is read from their Memory Alpha page, so the hand-kept list of about 50 characters is gone. `data/characters.json` now holds only overrides. What remains:

- **Characters linked only from a summary or References:** species are looked up for characters in episodes' cast lists (about 10,000 pages). A character who is linked only from a summary or a References list, and never from any cast list, isn't looked up, and doesn't count unless listed in `data/characters.json`.
- **Nicknames:** a link counts by the page it points to. "Number One" is Una Chin-Riley's page but is linked from TNG summaries for Riker, so it is overridden to no species. Other nicknames like it may still count wrongly.
- **Form changes:** a page's species field is read as a whole, without dates. Agnes Jurati counts as Borg because she becomes the Borg Queen. Qualifiers in brackets are ignored, so Picard ("Human, with residual Borg DNA") and Marie Batel ("later hybridized with Gorn") count as human.
- **Every appearance counts:** a character linked from an episode's summary or cast list counts as seen, including mirror-universe versions, holograms and voice-only roles (Q as Trelane's father in *The Squire of Gothos*). One linked only from References counts as mentioned.

## 4. Fetcher fragility

- **Depends on Memory Alpha internals:** the fetcher relies on Memory Alpha's internal `Module:EpisodeData/{CP,N,Y,M,D}` pages and their Lua table layout, read with regular expressions. A change on the wiki's side would break it or quietly return less. The unit tests use hand-written sample text, not real pages.
- **"Seen" is read from the summary too:** a species linked in the Summary counts as seen. Summaries mostly describe what is on screen, but one that recounts a conversation about a species will count it as seen.
- **Unchecked link forms:** species links such as `[[Klingon Empire]]` or `[[Romulan Star Empire]]` are not matched. That is deliberate (they're polities, not species), but it hasn't been checked against real pages.
- **Windows:** `npm run fetch` sets `NODE_USE_ENV_PROXY=1` with POSIX shell syntax, so the command fails on Windows `cmd.exe`.
- **Not refreshed automatically:** the Pages workflow doesn't run the fetch, so `data/episodes.json` changes only when someone reruns it.

**Fix:** add a check that fails the fetch when an episode count or the number of species seen per series falls sharply compared with the committed data, and use `cross-env`, or a Node-side check, for the environment variable.

## 5. Page weight and usability

- **Page weight:** `dist/index.html` is about 2.9 MB of inline SVG (two 940-column charts). It loads slowly on mobile.
- **Tap targets:** at 5 px per episode, single episodes are hard to tap.
- **Series labels:** short runs of a series in the in-universe view get no label, only shading.

**Fix ideas:** render the episode charts client-side from embedded JSON, or add zoom, or filter by series or season.

## 6. Series levels are thresholds

The series view's levels come from fixed cut-offs (central: seen in at least half the episodes; recurring: 3 or more), so cells near a cut-off can look wrong. Klingons in Discovery are seen in 32 of 65 episodes and come out as recurring, one episode short of central. Main characters who leave or join partway are handled with `mainCast` in `data/aliens.json`. Add one there when a series' main-cast species shows as less than central.
