import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IncidentStore } from '../store.mjs';
import { createServer } from '../server.mjs';
import { PlaceIndex } from '../places.mjs';
import {
  MediaNews,
  classify,
  wanted,
  oneCardPerStory,
  sameStory,
  locate,
  parseRss,
  pickIncident,
  placeIn,
  plain,
  stateIn,
} from '../media-news.mjs';

// state, name, slug, lga, postcodes, lat, lon
const index = new PlaceIndex([
  ['nsw', 'Bellambi', 'bellambi', 'Wollongong', '2518', -34.37, 150.91],
  ['nsw', 'Lambton', 'lambton', 'Newcastle', '2299', -32.91, 151.71],
  ['nsw', 'New Lambton', 'new-lambton', 'Newcastle', '2305', -32.93, 151.71],
  ['nsw', 'Young', 'young', 'Hilltops', '2594', -34.31, 148.3],
  ['tas', 'Triabunna', 'triabunna', 'Glamorgan', '7190', -42.51, 147.91],
  ['wa', 'Rottnest Island', 'rottnest-island', 'Cockburn', '6161', -32.0, 115.52],
  ['vic', 'Richmond', 'richmond', 'Yarra', '3121', -37.82, 145.0],
  ['nsw', 'Richmond', 'richmond', 'Hawkesbury', '2753', -33.6, 150.75],
  ['nsw', 'Yass', 'yass', 'Yass Valley', '2582', -34.84, 148.91],
]);

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>News</title>
<item>
  <title><![CDATA[Woman dies in Bellambi house fire]]></title>
  <link>https://news.example/2026/bellambi-fire?ref=rss&amp;utm=1</link>
  <description><![CDATA[<p>Firefighters were called to the home just after 3am &amp; found it well alight.&nbsp;Police are investigating.</p>]]></description>
  <pubDate>Sat, 05 Dec 2026 10:04:23 +0000</pubDate>
  <category>Fires</category>
  <media:group>
    <media:content url="https://img.example/a?width=862&amp;height=862" medium="image" type="image/jpeg" width="862" height="862"/>
    <media:content url="https://img.example/a?width=862&amp;height=485" medium="image" type="image/jpeg" width="862" height="485"/>
    <media:content url="https://img.example/a?width=4000&amp;height=2250" medium="image" type="image/jpeg" width="4000" height="2250"/>
  </media:group>
</item>
<item>
  <title>Sixers win WBBL title after Scorchers crash out</title>
  <link>https://news.example/2026/cricket</link>
  <description>Cricket.</description>
  <pubDate>Sat, 05 Dec 2026 09:00:00 +0000</pubDate>
  <category>Sport</category>
  <enclosure url="https://img.example/b.jpg" type="image/jpeg" length="0"/>
</item>
<item><title>No link</title><pubDate>Sat, 05 Dec 2026 09:00:00 +0000</pubDate></item>
<item><title>Plain http</title><link>http://news.example/x</link><pubDate>Sat, 05 Dec 2026 09:00:00 +0000</pubDate></item>
</channel></rss>`;

void test('a feed gives headline, link, short text, time and the landscape picture', () => {
  const items = parseRss(FEED);
  assert.equal(items.length, 2);
  const [a, b] = items;
  assert.equal(a.title, 'Woman dies in Bellambi house fire');
  assert.equal(a.url, 'https://news.example/2026/bellambi-fire?ref=rss&utm=1');
  assert.equal(
    a.summary,
    'Firefighters were called to the home just after 3am & found it well alight. Police are investigating.',
  );
  assert.equal(a.published, '2026-12-05T10:04:23.000Z');
  // Landscape, and not the 4000 px original.
  assert.equal(a.image, 'https://img.example/a?width=862&height=485');
  assert.deepEqual(a.categories, ['Fires']);
  assert.equal(b.image, 'https://img.example/b.jpg');
  assert.throws(() => parseRss('<!DOCTYPE x><rss/>'));
});

void test('long feed text is cut on a word', () => {
  const t = plain('word '.repeat(100), 50);
  assert.ok(t.length <= 50);
  assert.match(t, /word…$/);
});

void test('only news about an emergency passes, by kind', () => {
  const kind = (title, extra = {}) => classify({ title, ...extra });
  assert.equal(kind('Woman dies in Bellambi house fire'), 'fire');
  assert.equal(kind('Bushfire burning near Triabunna sparks ‘Watch and Act’ warning'), 'fire');
  assert.equal(kind('Tasmanian firefighters battle blaze on east coast'), 'fire');
  assert.equal(kind('Homes flooded as river peaks in Lismore'), 'flood');
  assert.equal(kind('SES crews called to storm damage on Tasmania’s east coast'), 'storm');
  assert.equal(kind('Truck driver trapped after Burnie crash blocks Old Surrey Road'), 'crash');
  assert.equal(kind('Driver cut free after car hits tree in Ballarat'), 'rescue');
  assert.equal(kind('Tyalgum: Rural Fire Service volunteer killed as fire truck rolls'), 'fire');
  assert.equal(kind('Man dies after truck rollover near Yass'), 'crash');
  // A water search without a vehicle is not for fire crews (Chris 08-12-2026).
  assert.equal(kind('Missing jet skier found off Rottnest Island'), null);
  assert.equal(kind('Man winched from cliff ledge at Kiama'), 'rescue');
  assert.equal(kind('Residents evacuated after gas leak in Richmond'), 'other');
  // The summary counts only when the feed tags the item as an emergency.
  assert.equal(kind('Teen found safe', { summary: 'He was rescued at sea.' }), null);
  assert.equal(
    kind('Teen found safe', { summary: 'He was rescued at sea.', categories: ['Search and Rescue'] }),
    'rescue',
  );
});

void test('the tab is about fires, crashes and call-outs, not the story beside them (07-12-2026)', () => {
  for (const title of [
    'Haydn Thomas Mansell: Verdict in train-crossing fatal collision to be given in February after final evidence',
    'Breaking: Hundreds of residents without power as Perth swelters, storms on horizon',
    'Perth and WA weather: Tropical conditions as with thunderstorms expected, heatwave continues above 35C',
    'Severe storm warning issued for Tasmania’s east coast',
    'New flood early warning system brings hope to Warmun community',
    'E-scooter rider dies after hitting gutter in Alphington, Melbourne',
    'Parents whose unborn baby died in car crash renew call for Zoe\'s Law',
    'Christmas crash warning as Eastlands tops Tasmania’s list',
    'Teenager who lost jet ski key in ocean off Rottnest Island recounts rescue',
    'AI cameras to boost bushfire detection in South West',
    'What to know as Tasmania heads into bushfire season',
    'Union says blaze at fire station a \'damning\' indictment of former Vic govt',
    'Where there’s smoke, there’s no fire at new underground train station',
    'Victim of horror Narre Warren crash identified as pregnant mother-to-be',
  ]) {
    assert.equal(classify({ title }), null, title);
  }
  // An e-scooter battery fire is a fire.
  assert.equal(classify({ title: 'E-scooter battery fire destroys home in Penrith' }), 'fire');
  // Stored items are checked again when the tab is served.
  assert.equal(wanted('crash', 'E-scooter rider dies after hitting gutter'), false);
  assert.equal(wanted('crash', 'Man dies after truck rollover near Yass'), true);
  assert.equal(wanted('storm', 'Severe storm warning issued for Tasmania’s east coast'), false);
});

void test('sport, courts, politics, abroad and figures of speech are left out', () => {
  for (const title of [
    'Sixers win WBBL title after Scorchers crash out',
    'Melbourne Storm sign new halfback',
    'Minister comes under fire over hospital wait times',
    'China tunnel fire kills 26 people after dozens trapped',
    'Teen charged over crash that killed pregnant woman',
    'Viva Energy to receive $200m insurance payout for Geelong refinery fire',
    'Family of nine living in caravans months after Top End rural fire',
    'A car crash and accidental celibacy showed me I already had true love',
    'Rescued cat travels from Hobart to Sydney and back after adoption',
    'Police call for help to find missing man in far north',
    'Early summer heatwave sends all mainland states to 40C',
    'Shares crash as market crash fears grow',
  ])
    assert.equal(classify({ title }), null, title);
  assert.equal(
    classify({ title: 'House fire in Perth', categories: ['Courts'] }),
    null,
  );
});

void test('the state of an item: named in the text, else the feed', () => {
  assert.equal(stateIn('Fire in Perth’s south contained'), 'wa');
  assert.equal(stateIn('Storm warning for Tasmania’s east coast'), 'tas');
  assert.equal(stateIn('Sydney to Melbourne flights cancelled'), null);
  assert.equal(stateIn('Fire crews called out'), null);
  const where = (title, summary, feed) => locate({ title, summary }, feed, index);
  assert.equal(where('Fire crews called out', '', 'qld').region, 'qld');
  assert.equal(where('Fire crews called out', '', null).region, null);
  // The text wins over the feed.
  assert.equal(where('Blaze in Melbourne factory', '', 'wa').region, 'vic');
});

void test('a place is found where a place stands, and never from an ordinary word', () => {
  const name = (text, region) => placeIn(text, region, index)?.name ?? null;
  assert.equal(name('Woman dies in Bellambi house fire', 'nsw'), 'Bellambi');
  assert.equal(name('Bushfire burning near Triabunna sparks warning', 'tas'), 'Triabunna');
  assert.equal(name('Jet skier found off Rottnest Island after search', 'wa'), 'Rottnest Island');
  // The longest name: New Lambton, not Lambton.
  assert.equal(name('Landslip in New Lambton closes road', 'nsw'), 'New Lambton');
  assert.equal(name('Boy pulled from pool at Lambton', 'nsw'), 'Lambton');
  // "Young" is a town, but here it is a word; a surname is no place either.
  assert.equal(name('Young driver dies in crash', 'nsw'), null);
  assert.equal(name('Bellambi Smith wins award', 'nsw'), null);
  // Without a state the name must be unique across the states.
  assert.equal(name('Crash in Richmond closes road', null), null);
  assert.equal(name('Crash in Richmond closes road', 'vic'), 'Richmond');
  assert.equal(name('Fire in Triabunna', null), 'Triabunna');
});

void test('road incidents the way news sites write them (05-12-2026)', () => {
  // Since 08-12-2026 a crash only counts when crews had work there: a car in
  // a lake, a rollover, someone trapped, a vehicle on fire.
  for (const title of [
    'Police swarm Perth\'s Hyde Park after car driven into lake',
    'Man dies after truck rollover near Yass',
    'Truck driver trapped after Burnie crash blocks Old Surrey Road',
    'Serious crash triggers major emergency response as main roads are shut',
  ])
    assert.equal(classify({ title }), 'crash', title);
  // The same words without work for fire crews: out.
  for (const title of [
    '77yo man dead after being struck by tram in Adelaide',
    'School bus driver fatally struck by rock in Melbourne\'s north',
    'Erratic driver mounts footpath and ploughs toward pedestrians in Launceston',
    'Cyclist seriously injured on Pacific Highway',
    'Woman injured after van crashes into parked vehicles',
    'Motorcyclist, 35, dies in motorcycle crash at Sandford',
  ])
    assert.equal(classify({ title }), null, title);
  // The summary may name the crews.
  assert.equal(
    classify({ title: 'Two hurt in crash on Bass Highway', summary: 'Firefighters cut one person free from the wreck.' }),
    'crash',
  );
  // An emergency category next to a court one does not make it crew work.
  assert.equal(
    classify({ title: 'Driver mounts kerb outside cafe', categories: ['Courts and Crime', 'Road Incidents'] }),
    null,
  );
  // Court news about a crash stays out; so do road policy and car culture.
  for (const title of [
    'Teen charged over crash that killed pregnant woman',
    'High Court rejects bus driver\'s bid to appeal deadly Hunter crash sentence',
    'Federal government extends freeze on heavy vehicle road user charge',
    'National Gallery exhibition for car fanatics explores automotive culture',
    'Council says city has car parks, drivers just don\'t know where to find them',
  ])
    assert.equal(classify({ title }), null, title);
  assert.equal(classify({ title: 'Judge hears case', categories: ['Courts'] }), null);
});

void test('a neighbouring state and the islands (05-12-2026)', () => {
  const where = (title, summary, feed) => locate({ title, summary }, feed, index);
  // ABC Canberra about Yass in NSW: the place and its state.
  const yass = where('Man dies after truck rollover near Yass', '', 'act');
  assert.equal(yass.place?.name, 'Yass');
  assert.equal(yass.region, 'nsw');
  // A state named in the text is not overruled by a neighbour.
  assert.equal(where('Crash near Yass, Victoria police say', '', 'act').place, null);
  // Islands that GeoNames has no locality for.
  const fi = where('Black Hawk helicopter joins Flinders Island bushfire containment effort', '', 'tas');
  assert.equal(fi.place?.name, 'Flinders Island');
  assert.equal(fi.region, 'tas');
  assert.equal(where('Drier weather sees bushfire threat return on Flinders Island', '', 'tas').place?.name, 'Flinders Island');
  // Own state first: Lambton is found in NSW, not tried elsewhere.
  assert.equal(where('Boy pulled from pool at Lambton', '', 'nsw').place?.name, 'Lambton');
});

const item = (over = {}) => ({
  kind: 'fire',
  published: '2026-12-05T10:00:00.000Z',
  place: { slug: 'triabunna', lat: -42.51, lon: 147.91 },
  ...over,
});
const row = (over = {}) => ({
  id: 'tas:incident:1',
  category: 'fire',
  title: 'Bushfire',
  place: 'triabunna',
  lat: -42.5,
  lon: 147.9,
  max_level: 1,
  private: 0,
  created: '2026-12-05T04:00:00.000Z',
  first_seen: '2026-12-05T04:05:00.000Z',
  last_seen: '2026-12-05T10:00:00.000Z',
  ...over,
});

void test('an incident goes under the news only when it is certain enough', () => {
  // 05-12-2026: a tram death "in Adelaide" got a car fire at Urrbrae.
  const tram = item({ kind: 'crash', title: '77yo man dead after being struck by tram in Adelaide', place: { slug: 'adelaide', lat: -34.93, lon: 138.6 } });
  const urrbrae = { category: 'fire', title: 'Vehicle Fire', place: 'urrbrae', lat: -34.97, lon: 138.63, max_level: 0 };
  assert.equal(pickIncident(tram, [row(urrbrae)]), null);
  // Not even as a crash: only the same place counts for a capital.
  assert.equal(pickIncident(tram, [row({ ...urrbrae, category: 'rescue', title: 'Road Crash' })]), null);
  assert.equal(pickIncident({ ...tram, place: { slug: 'urrbrae', lat: -34.97, lon: 138.63 } }, [row({ ...urrbrae, title: 'Vehicle Fire' })]), null);
  assert.equal(pickIncident({ ...tram, place: { slug: 'urrbrae', lat: -34.97, lon: 138.63 } }, [row({ ...urrbrae, category: 'rescue', title: 'Road Crash' })])?.id, 'tas:incident:1');
  assert.equal(pickIncident(item(), [row()])?.id, 'tas:incident:1');
  // Another kind, another place, too old, private, or no place in the news.
  assert.equal(pickIncident(item({ kind: 'crash' }), [row()]), null);
  assert.equal(
    pickIncident(item(), [row({ place: 'hobart', lat: -42.88, lon: 147.33 })]),
    null,
  );
  assert.equal(
    pickIncident(item(), [row({ last_seen: '2026-12-01T00:00:00.000Z' })]),
    null,
  );
  assert.equal(pickIncident(item(), [row({ private: 1 })]), null);
  assert.equal(pickIncident(item({ place: null }), [row()]), null);
  // It began well after the item: not this one.
  assert.equal(
    pickIncident(item(), [row({ created: '2026-12-05T14:00:00.000Z', first_seen: '2026-12-05T14:00:00.000Z', last_seen: '2026-12-05T15:00:00.000Z' })]),
    null,
  );
  // Nearby in the next town counts (within 25 km).
  assert.equal(
    pickIncident(item(), [row({ place: 'orford', lat: -42.56, lon: 147.87 })])?.id,
    'tas:incident:1',
  );
  // … but without a warning level only when it is really close (8 km).
  assert.equal(
    pickIncident(item(), [row({ place: 'orford', lat: -42.56, lon: 147.87, max_level: 0 })])?.id,
    'tas:incident:1',
  );
  assert.equal(
    pickIncident(item(), [row({ place: 'buckland', lat: -42.61, lon: 147.72, max_level: 0 })]),
    null,
  );
  // A house fire in the news is not the bush fire in the same suburb.
  assert.equal(
    pickIncident(item({ title: 'Woman dies in house fire' }), [row({ title: 'Bush Fire' })]),
    null,
  );
  assert.equal(
    pickIncident(item({ title: 'Woman dies in house fire' }), [row({ title: 'Building Fire' })])?.id,
    'tas:incident:1',
  );
  // A drowning is not the road crash the feed files under 'rescue'.
  assert.equal(
    pickIncident(item({ kind: 'rescue', title: 'Boy pulled from water' }), [
      row({ category: 'rescue', title: 'MVA/Transport' }),
    ]),
    null,
  );
  assert.equal(
    pickIncident(item({ kind: 'rescue', title: 'Boy pulled from water' }), [
      row({ category: 'rescue', title: 'Water Rescue' }),
    ])?.id,
    'tas:incident:1',
  );
  // Two that fit: the higher warning level wins …
  assert.equal(
    pickIncident(item(), [row(), row({ id: 'tas:incident:2', max_level: 2 })])?.id,
    'tas:incident:2',
  );
  // … and two that are equal: none, rather than the wrong one.
  assert.equal(pickIncident(item(), [row(), row({ id: 'tas:incident:2' })]), null);
});

const NOW = Date.parse('2026-12-05T12:00:00.000Z');
const feedXml = (items) =>
  `<rss><channel><title>x</title>${items
    .map(
      (i) =>
        `<item><title>${i.title}</title><link>${i.url}</link><description>${i.summary ?? ''}</description><pubDate>${new Date(i.at ?? NOW - 3_600_000).toUTCString()}</pubDate></item>`,
    )
    .join('')}</channel></rss>`;

function service(store, byUrl, env = {}) {
  const news = new MediaNews(store.db, {
    index,
    env,
    fetchImpl: async (url) => {
      const body = byUrl(url);
      if (body instanceof Error) throw body;
      return { ok: true, text: async () => body };
    },
  });
  return news;
}

void test('the service stores new items once, links an incident and survives a failing feed', async () => {
  const store = new IncidentStore();
  store.db
    .prepare(
      `INSERT INTO history(id, region, kind, category, title, location, place, lat, lon, status, level, max_level, private, created, first_seen, last_seen, listed)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      'tas:incident:1', 'tas', 'incident', 'fire', 'Bushfire', 'Triabunna',
      'triabunna', -42.5, 147.9, 'Going', 'Watch and Act', 2, 0,
      '2026-12-05T04:00:00.000Z', '2026-12-05T04:05:00.000Z',
      '2026-12-05T11:55:00.000Z', 1,
    );
  const news = service(store, (url) => {
    if (url.includes('50042'))
      return feedXml([
        { title: 'Bushfire burning near Triabunna sparks warning', url: 'https://abc.example/a?x=1' },
        { title: 'Council votes on budget', url: 'https://abc.example/b' },
      ]);
    if (url.includes('pulsetasmania'))
      return feedXml([
        // The same story from another site, and a second one.
        { title: 'Bushfire burning near Triabunna sparks warning', url: 'https://pulse.example/a' },
        { title: 'SES crews called to storm damage on Tasmania’s east coast', url: 'https://pulse.example/s' },
      ]);
    if (url.includes('7news')) return new Error('down');
    return feedXml([]);
  });
  const first = await news.refresh(NOW);
  assert.equal(first.added, 2);
  assert.equal(first.linked, 1);
  assert.deepEqual(first.failed.map((f) => f.split(':')[0]), ['7news']);
  // A second round adds nothing.
  assert.equal((await news.refresh(NOW)).added, 0);

  const { items, sources } = news.list(NOW);
  assert.equal(items.length, 2);
  const fire = items.find((i) => i.kind === 'fire');
  assert.equal(fire.source, 'ABC News');
  assert.equal(fire.region, 'tas');
  assert.equal(fire.place, 'Triabunna');
  assert.deepEqual(fire.incident, {
    id: 'tas:incident:1',
    title: 'Bushfire',
    status: 'Going',
    level: 'Watch and Act',
    category: 'fire',
    location: 'Triabunna',
    kind: 'incident',
    listed: true,
  });
  assert.equal(items.find((i) => i.kind === 'storm').incident, null);
  assert.ok(sources.includes('ABC News') && sources.includes('Pulse Tasmania'));

  // Three weeks later the items are gone.
  await news.refresh(NOW + 22 * 86_400_000);
  assert.equal(news.list(NOW + 22 * 86_400_000).items.length, 0);
  store.close();
});

void test('a source can be switched off', () => {
  const store = new IncidentStore();
  const news = service(store, () => feedXml([]), { MEDIA_NEWS_SKIP: 'abc, 7news' });
  assert.ok(!news.feeds.some((f) => f.key === 'abc' || f.key === '7news'));
  assert.ok(news.feeds.length > 0);
  store.close();
});

void test('/v1/news gives only linked items and, with a position, the state', async () => {
  const store = new IncidentStore();
  const linked = { id: 'nsw:1', title: 'Building Fire', status: 'Ended' };
  const news = {
    list: () => ({
      items: [
        { id: 'a', title: 'Woman dies in Bellambi house fire', incident: linked },
        // No incident in the app: left out (wish Chris 17-12-2026).
        { id: 'b', title: 'Two fishermen winched to safety', incident: null },
      ],
      sources: ['ABC News'],
      updated: new Date().toISOString(),
    }),
  };
  const server = createServer(store, null, null, null, null, null, null, news);
  const off = createServer(store);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  await new Promise((r) => off.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const all = await (await fetch(`${base}/v1/news`)).json();
    assert.equal(all.items.length, 1);
    assert.equal(all.items[0].title, 'Woman dies in Bellambi house fire');
    assert.deepEqual(all.items[0].incident, linked);
    assert.deepEqual(all.sources, ['ABC News']);
    assert.equal(all.region, undefined);
    // Sydney, from the real place list.
    const here = await (await fetch(`${base}/v1/news?lat=-33.87&lon=151.21`)).json();
    assert.equal(here.region, 'nsw');
    assert.equal(here.items.length, 1);
    // The middle of the ocean: no state, still the news.
    const sea = await (await fetch(`${base}/v1/news?lat=-40&lon=100`)).json();
    assert.equal(sea.region, null);
    // Without the service: an empty list, not an error.
    const none = await fetch(`http://127.0.0.1:${off.address().port}/v1/news`);
    assert.equal(none.status, 200);
    assert.deepEqual((await none.json()).items, []);
  } finally {
    await new Promise((r) => server.close(r));
    await new Promise((r) => off.close(r));
    store.close();
  }
});

void test('one card per story from many sites (audit 05-12-2026)', () => {
  const at = (h) => new Date(Date.UTC(2026, 11, 5, h)).toISOString();
  const it = (id, title, h, extra = {}) => ({ id, title, kind: 'crash', region: 'vic', published: at(h), image: null, incident: null, ...extra });
  const items = [
    it('a', 'Police release CCTV of truck after school bus driver killed by rock smashing through windscreen', 9),
    it('b', 'Police look for truck after rock kills bus driver', 8, { image: 'b.jpg' }),
    it('c', 'School bus driver killed after rock smashes through windscreen in Donnybrook', 6, { incident: 'vic:1' }),
    it('d', 'Cyclist seriously injured in Geelong', 7),
    it('e', 'Man dies in crash on Hume Highway', 5),
    it('f', 'Man dies in crash on Hume Highway', 5, { region: 'nsw' }),
  ];
  const out = oneCardPerStory(items);
  assert.deepEqual(out.map((x) => x.id), ['a', 'd', 'e', 'f']);
  assert.equal(out[0].alsoIn, 2);
  assert.equal(out[0].image, 'b.jpg');
  assert.equal(out[0].incident, 'vic:1');
  // Generic words alone are no story.
  assert.equal(sameStory(it('x', 'Man killed in highway crash', 1), it('y', 'Woman killed in highway crash', 2)), false);
  // Two incidents: two stories, however alike the words.
  assert.equal(
    sameStory(it('x', 'Rock kills bus driver Donnybrook', 1, { incident: 'vic:1' }), it('y', 'Rock kills bus driver Donnybrook', 2, { incident: 'vic:2' })),
    false,
  );
  // More than two days apart: a new story.
  assert.equal(sameStory(it('x', 'Rock kills bus driver Donnybrook', 1), it('y', 'Rock kills bus driver Donnybrook', 60)), false);
});

void test('only what fire and rescue crews turn out for (Chris 08-12-2026)', () => {
  // The tab that morning: none of it was about fire crews.
  for (const title of [
    'Bacteria, gene-silencing and decapitation flies: The battle against fire ants',
    'Perth company fined nearly $1 million over apprentice’s death in Curtin Uni roof collapse',
    'Severe thunderstorm warning: BOM warns South West of damaging winds, large hail and flash flood',
    'Victorian paramedics inundated with Nestlé Milo after spending crackdown goes public',
    '‘Two lives, not one’: Victoria to change laws after pregnant mum killed in crash',
    'Police allege vehicle was speeding minutes before it crashed and burst into flames',
    'Police offer $25,000 reward for information into two fires, one of which closed Kwinana Freeway',
    '‘Deeply heroic’ teenager praised as cops probe tragic family cliff crash',
    'Two dead, six rescued after charter boat capsizes off Victoria’s Bellarine Peninsula near Geelong',
    'Teenage boy fighting for life after suspected drowning incident at Lambton',
    'Urgent search after suspected shark attack at beach on NSW South Coast',
    'Man in his 50s dies after plunging into water at Manly Beach following paraglider crash',
    'Lea went to a Brisbane hospital four times for help. She set her home on fire after being turned away',
    '‘These people are living in fear’: Landslides leave coastal residents stuck on shifting ground',
  ])
    assert.equal(classify({ title }), null, title);
  // What stays: fires, and rescues with a vehicle or a cliff.
  assert.equal(classify({ title: 'Dramatic footage captures firefighters tackling house fire in Sydney’s south west' }), 'fire');
  assert.equal(classify({ title: '‘Leave now’: Bushfire threatens homes near Margaret River' }), 'fire');
  assert.equal(classify({ title: 'Breaking: Rescue underway after car drives off cliff in NSW Blue Mountains' }), 'rescue');
  assert.equal(classify({ title: 'SES crews called to storm damage on Tasmania’s east coast' }), 'storm');
  // Stored items of a kind that no longer fits leave the tab as well.
  assert.equal(wanted('fire', 'Bacteria, gene-silencing and decapitation flies: The battle against fire ants'), false);
  assert.equal(wanted('flood', 'Victorian paramedics inundated with Nestlé Milo after spending crackdown goes public'), false);
  assert.equal(wanted('fire', 'Woman believed to be in her 90s dies in Bellambi house fire'), true);
  assert.equal(wanted('other', 'Urgent search after suspected shark attack at beach on NSW South Coast'), false);
  assert.equal(wanted('rescue', 'Rottnest Island rescue: 19yo jet-skier found alive after near 10-hour search'), false);
  assert.equal(wanted('crash', 'Pedestrian hospitalised after crash on Bass Highway near Burnie', ''), false);
});

void test('one card for a crash and its rescue, and for a named place (08-12-2026)', () => {
  const at = '2026-12-07T08:00:00Z';
  const item = (title, kind, extra = {}) => ({ title, kind, region: 'nsw', published: at, incident: null, ...extra });
  const cliff = [
    item('Perilous mission to rescue survivors after family car plunges off Blue Mountains cliff in Sydney', 'rescue'),
    item('Teen escaped fatal crash and climbed Blue Mountains cliff to raise alarm', 'crash'),
    item('Breaking: Rescue underway after car drives off cliff in NSW Blue Mountains', 'rescue'),
  ];
  assert.equal(oneCardPerStory(cliff).length, 1);
  assert.equal(sameStory(
    item('James Edward Kelly: Dedicated RFS and SES volunteer killed in Tyalgum crash', 'fire'),
    item('Tyalgum , NSW: Rural Fire Service volunteer killed as fire truck rolls, another taken to hospital', 'fire'),
  ), true);
  // Two different crashes in one state stay two cards.
  assert.equal(sameStory(
    item('Truck driver trapped after Burnie crash blocks Old Surrey Road', 'crash'),
    item('Man dies after truck rollover near Yass', 'crash'),
  ), false);
});
