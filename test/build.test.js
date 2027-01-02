const test = require('node:test');
const assert = require('node:assert');
const { loadData, validate, renderPage, build } = require('../scripts/build');

test('data is valid', () => { validate(loadData()); });

test('rejects unknown series', () => {
  assert.throws(() => validate({ series: [{ id: 'TOS' }], aliens: [{ name: 'X', quadrant: 'Alpha', mainCast: { ZZZ: 'Someone' } }] }), /unknown series/);
});

const { orderEpisodes } = require('../scripts/build');

test('rejects episodes with unknown species', () => {
  const data = { series: [{ id: 'TOS' }], aliens: [{ name: 'Vulcan', quadrant: 'Alpha' }],
    episodes: [{ series: 'TOS', code: '1x01', title: 'T', aired: '1966-09-08', year: 2266, aliens: ['Zzz'] }] };
  assert.throws(() => validate(data), /unknown species/);
});

test('orders episodes by air date and in-universe year', () => {
  const { episodes } = loadData();
  assert.strictEqual(orderEpisodes(episodes, 'aired')[0].series, 'TOS');
  const universe = orderEpisodes(episodes, 'universe');
  for (let i = 1; i < universe.length; i++) assert.ok(universe[i - 1].year <= universe[i].year);
});

test('page has all nine views', () => {
  const html = renderPage(loadData());
  for (const v of ['series', 'seasons', 'aired', 'universe', 'pairs', 'variety', 'absences', 'mentions', 'quadrants']) assert.ok(html.includes(`<section class="view" role="tabpanel" id="view-${v}"`), v);
});

test('each tab is linked to a panel it labels, and only the open one is a tab stop', () => {
  const html = renderPage(loadData());
  const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const tabs = html.match(/<button[^>]*role="tab"[^>]*>/g).map(attrs), panels = html.match(/<section[^>]*role="tabpanel"[^>]*>/g);
  assert.match(html, /role="tablist" aria-label="[^"]+"/);
  assert.strictEqual(tabs.length, panels.length);
  tabs.forEach((tab, i) => {
    const panel = attrs(panels[i]), open = tab['aria-selected'] === 'true';
    assert.strictEqual(tab['aria-controls'], panel.id);
    assert.strictEqual(panel['aria-labelledby'], tab.id);
    assert.strictEqual(open, i === 0);
    assert.strictEqual(tab.tabindex, open ? undefined : '-1');
    assert.strictEqual(/ hidden>/.test(panels[i]), !open);
  });
});

test('the first chart\'s box has a set width, so its minimum height can\'t widen the page on phones', () => {
  assert.match(renderPage(loadData()), /data-chart="series" style="width:100%;aspect-ratio:[\d/]+;min-height:\d+px"/);
});

test('page credits Memory Alpha and its licence', () => {
  const html = renderPage(loadData());
  assert.ok(html.includes('https://memory-alpha.fandom.com/'));
  assert.ok(html.includes('creativecommons.org/licenses/by-nc/4.0/'));
});

test('page has one description, one canonical URL and a link to its author, without JavaScript', () => {
  const html = renderPage(loadData()).replace(/<script[\s\S]*?<\/script>/g, '');
  const head = html.slice(0, html.indexOf('</head>'));
  const descriptions = html.match(/<meta[^>]*name="description"[^>]*>/g), canonicals = html.match(/<link[^>]*rel="canonical"[^>]*>/g);
  assert.strictEqual(descriptions?.length, 1);
  assert.match(descriptions[0], /content="[^"]+"/);
  assert.ok(head.includes(descriptions[0]));
  assert.strictEqual(canonicals?.length, 1);
  assert.ok(canonicals[0].includes('href="https://tristanhessell.github.io/star-trek-aliens/"'));
  assert.ok(head.includes(canonicals[0]));
  assert.ok(html.includes('<a href="https://tristanhessell.github.io/">Tristan Hessell</a>'));
});

test('page title says what the page offers, after the name in the heading', () => {
  const html = renderPage(loadData());
  assert.ok(html.includes('<title>Aliens across Star Trek: Visualisations and Analysis</title>'));
  assert.ok(html.includes('>Aliens across Star Trek</h1>'));
});

test('structured data matches the visible page', () => {
  const html = renderPage(loadData());
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.strictEqual(blocks.length, 1);
  const site = JSON.parse(blocks[0][1]);
  assert.strictEqual(site['@context'], 'https://schema.org');
  assert.strictEqual(site['@type'], 'WebSite');
  assert.ok(html.includes(`>${site.name}</h1>`));
  assert.ok(html.includes(`<meta name="description" content="${site.description}">`));
  assert.ok(html.includes(`<link rel="canonical" href="${site.url}"`));
  assert.strictEqual(site.author['@type'], 'Person');
  assert.ok(html.includes(`<a href="${site.author.url}">${site.author.name}</a>`));
});

test('minifies the scripts and styles but keeps every chart', () => {
  const html = renderPage(loadData());
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.strictEqual(scripts.length, 3);
  for (const code of scripts) assert.ok(!/^\s*\/\//m.test(code) && !/\n {2}/.test(code.replace(/`[^`]*`/g, '')));
  for (const [, name] of html.matchAll(/data-chart="(\w+)"/g)) assert.ok(name === 'aired' || name === 'universe' || scripts[2].includes(`${name}:{layout`), name);
});

test('link preview has a title, description, URL and an image of the stated size', (t) => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aliens-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const html = fs.readFileSync(build(dir), 'utf8'), head = html.slice(0, html.indexOf('</head>'));
  const og = Object.fromEntries([...head.matchAll(/<meta property="og:([^"]+)" content="([^"]+)">/g)].map((m) => [m[1], m[2]]));
  const site = 'https://tristanhessell.github.io/star-trek-aliens/';
  assert.ok(og.title && og.description && og['image:alt']);
  assert.strictEqual(og.url, site);
  assert.ok(head.includes('<meta name="twitter:card" content="summary_large_image">'));
  // Previews need the image's full address. It has to be a file the build publishes.
  assert.ok(og.image.startsWith(site));
  const png = fs.readFileSync(path.join(dir, og.image.slice(site.length)));
  assert.strictEqual(png.toString('latin1', 1, 4), 'PNG');
  assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [+og['image:width'], +og['image:height']]);
});

test('build writes every icon the page uses', (t) => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aliens-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const html = fs.readFileSync(build(dir), 'utf8');
  for (const pattern of [/<link rel="icon"[^>]*href="([^"]+)"/, /<link rel="apple-touch-icon"[^>]*href="([^"]+)"/, /<h1><img src="([^"]+)"/]) {
    const file = html.match(pattern)?.[1];
    assert.ok(file, String(pattern));
    assert.ok(fs.statSync(path.join(dir, file)).size > 0, file);
  }
});

test('page follows the device theme unless one is saved, and applies that before it is drawn', () => {
  const html = renderPage(loadData());
  const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(html.indexOf(code) < html.indexOf('<body>'));
  assert.match(html, /<button[^>]*role="switch"[^>]*aria-label="Dark theme"/);
  const load = (localStorage) => {
    const root = { dataset: {} };
    const metas = [...html.matchAll(/<meta name="theme-color" media="[^"]*" content="([^"]+)">/g)].map(([, content]) => ({ content }));
    const setTheme = new Function('document', 'localStorage', `${code}; return setTheme;`)({ documentElement: root, querySelectorAll: () => metas }, localStorage);
    return { setTheme, state: () => [root.dataset.theme, ...metas.map((m) => m.content)] };
  };
  const store = (saved) => ({ getItem: () => saved, setItem: (_, v) => { saved = v; } });
  assert.deepStrictEqual(load(store(null)).state(), [undefined, '#fff', '#111827']);
  assert.deepStrictEqual(load(store('nonsense')).state(), [undefined, '#fff', '#111827']);
  const storage = store('dark'), page = load(storage);
  assert.deepStrictEqual(page.state(), ['dark', '#111827', '#111827']);
  page.setTheme('light', true);
  assert.deepStrictEqual(load(storage).state(), ['light', '#fff', '#fff']);
  // With storage blocked, the switch still works.
  const blocked = load({ getItem() { throw new Error(); }, setItem() { throw new Error(); } });
  blocked.setTheme('dark', true);
  assert.strictEqual(blocked.state()[0], 'dark');
});

test('page says when the data was last updated, without JavaScript', () => {
  const html = renderPage({ ...loadData(), updated: '2026-03-04T05:06:07Z' });
  assert.match(html, /Data last updated <time datetime="2026-03-04T05:06:07Z">4 March 2026 at 05:06 UTC<\/time>/);
  assert.throws(() => validate({ ...loadData(), updated: undefined }), /bad "updated" time/);
});
