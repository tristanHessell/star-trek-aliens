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
- **Humans count in every episode:** this follows from the rules above, since holograms and part-humans count. At least ten episodes have no fully human character on screen in person: Voyager's *Living Witness*, and in Prodigy *Lost and Found* to *A Moral Star, Part 1* and *Ghost in the Machine*, where only Dal (a Human Augment hybrid), Hologram Janeway, other holograms and recordings count.

## 4. Fetcher fragility

- **Depends on Memory Alpha internals:** the fetcher relies on Memory Alpha's internal `Module:EpisodeData/{CP,N,Y,M,D}` pages and their Lua table layout, read with regular expressions. A change on the wiki's side would break it. If it returns much less than `data/episodes.json` has, the fetch fails and writes nothing, but a drop too small for that check (`scripts/lib/check-counts.js`) would go unnoticed. The tests use short excerpts of real pages from December 2026, so they won't notice a later change either.
- **Links written as `{{revname|…}}` are missed:** the parser doesn't read this template, which links to "Kurt Bendera" as `{{revname|Kurt|Bendera}}`, mostly in lists of references. In December 2026 reading it would have added only three mentions.
- **"Seen" is read from the summary too:** a species linked in the Summary counts as seen. Summaries mostly describe what is on screen, but one that recounts a conversation about a species will count it as seen.
- **Empires don't count as species:** links such as `[[Klingon Empire]]` or `[[Dominion]]` are deliberately not matched, because they don't mean that anyone from there is on screen. In December 2026 counting them would have changed about 100 entries.
- **Unnamed characters are read from their links:** a cast link such as "Klingon 24th criminal 001" counts as the species it names. A name that mentions a species without being one, such as "Cardassian Computer Voice", has to be listed in `data/characters.json`.
- **Weekly refresh can stop:** GitHub switches off scheduled workflows in public repositories after 60 days without activity. If the "Refresh data" workflow stops running, turn it back on in the Actions tab.

## 5. Usability

- **Series labels:** with all series shown, short runs of a series in the in-universe view get no label, only shading.

## 6. Series levels are thresholds

The series view's levels come from fixed cut-offs (central: seen in at least half the episodes; recurring: 3 or more), so cells near a cut-off can look wrong. Klingons in Discovery are seen in 32 of 65 episodes and come out as recurring, one episode short of central. Main characters who leave or join partway are handled with `mainCast` in `data/aliens.json`. Add one there when a series' main-cast species shows as less than central.
