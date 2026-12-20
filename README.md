# star-trek-aliens

Generates a visualisation of the alien species that appear across the Star Trek series: a matrix of species × series, where dot size shows how big a role the species plays (occasional, recurring, main cast), coloured by home quadrant.

Live: https://tristanhessell.github.io/star-trek-aliens/

## Usage

```bash
npm ci
npm run build   # writes dist/index.html
npm test
```

## Data

- `data/series.json`: the series, in broadcast order.
- `data/aliens.json`: each species, its quadrant, and its presence per series (`1` occasional, `2` recurring, `3` main cast / central).

The data is hand-curated and approximate; PRs with corrections are welcome. Edit the JSON and rebuild; the build fails on unknown series ids or levels.
