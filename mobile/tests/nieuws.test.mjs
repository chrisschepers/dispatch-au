import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  leesNieuws, kiesLijst, geleden, metaRegel, bronnenTekst, nieuwsPad, staatNaam, staatKort,
  leesbaar, slotTitel, GRATIS_BERICHTEN,
} from '../src/nieuws.ts';

const item = (over = {}) => ({
  id: 'a1', title: 'Bushfire burning near Triabunna', summary: 'Crews are on scene.',
  source: 'ABC News', url: 'https://abc.example/a', image: 'https://img.example/a.jpg',
  published: '2026-12-05T10:00:00.000Z', kind: 'fire', region: 'tas', place: 'Triabunna',
  incident: null, ...over,
});

test('the answer is read as given', () => {
  const n = leesNieuws({
    items: [item({
      incident: { id: 'tas:incident:1', title: 'Bushfire', status: 'Going', level: 'Watch and Act', location: 'Triabunna', listed: true },
    })],
    sources: ['ABC News', 'Pulse Tasmania'],
    region: 'tas',
  });
  assert.equal(n.items.length, 1);
  assert.equal(n.items[0].title, 'Bushfire burning near Triabunna');
  assert.deepEqual(n.items[0].incident, {
    id: 'tas:incident:1', title: 'Bushfire', status: 'Going', level: 'Watch and Act', location: 'Triabunna', listed: true,
  });
  assert.deepEqual(n.sources, ['ABC News', 'Pulse Tasmania']);
  assert.equal(n.region, 'tas');
});

test('incomplete or unsafe items are left out, never a broken screen', () => {
  const n = leesNieuws({
    items: [
      item({ id: 'ok' }),
      item({ id: 'geen-kop', title: '' }),
      item({ id: 'http', url: 'http://abc.example/a' }),
      item({ id: 'script', url: 'javascript:alert(1)' }),
      item({ id: 'datum', published: 'gisteren' }),
      item({ id: 'plaatje', image: 'http://img.example/a.jpg' }),
      item({ id: 'staat', region: 'xx' }),
      item({ id: 'half-incident', incident: { id: 'x' } }),
      null, 'tekst', 42,
    ],
    region: 'mars',
  });
  assert.deepEqual(n.items.map((i) => i.id), ['ok', 'plaatje', 'staat', 'half-incident']);
  assert.equal(n.items[1].image, null);
  assert.equal(n.items[2].region, null);
  assert.equal(n.items[3].incident, null);
  assert.equal(n.region, null);
  for (const raar of [null, undefined, 'x', 3, [], { items: 'nee' }])
    assert.deepEqual(leesNieuws(raar), { items: [], sources: [], region: null });
});

test('your state first; nothing there, then all of Australia with a line that says so', () => {
  const nieuws = {
    items: [item({ id: 't', region: 'tas' }), item({ id: 'w', region: 'wa' }), item({ id: 'x', region: null })],
    sources: [], region: 'tas',
  };
  assert.deepEqual(kiesLijst(nieuws, 'staat').items.map((i) => i.id), ['t']);
  assert.equal(kiesLijst(nieuws, 'staat').uitleg, null);
  assert.deepEqual(kiesLijst(nieuws, 'land').items.map((i) => i.id), ['t', 'w', 'x']);
  const leeg = kiesLijst({ ...nieuws, region: 'nt' }, 'staat');
  assert.equal(leeg.items.length, 3);
  assert.match(leeg.uitleg, /No emergency news from the Northern Territory/);
  // No state known: everything, without a line.
  assert.deepEqual(kiesLijst({ ...nieuws, region: null }, 'staat'), { items: nieuws.items, uitleg: null });
});

test('how long ago, in words', () => {
  const nu = Date.parse('2026-12-05T12:00:00.000Z');
  const voor = (min) => new Date(nu - min * 60_000).toISOString();
  assert.equal(geleden(voor(0), nu), 'just now');
  assert.equal(geleden(voor(12), nu), '12 min ago');
  assert.equal(geleden(voor(150), nu), '3 h ago');
  assert.equal(geleden(voor(26 * 60), nu), 'yesterday');
  assert.equal(geleden(voor(4 * 24 * 60), nu), '4 days ago');
  // A clock that runs ahead never gives a negative age.
  assert.equal(geleden(voor(-30), nu), 'just now');
  assert.equal(geleden('nonsense', nu), '');
});

test('place and state under the headline', () => {
  const nu = Date.parse('2026-12-05T12:00:00.000Z');
  const n = { published: '2026-12-05T10:00:00.000Z' };
  assert.equal(metaRegel({ ...n, place: 'Triabunna', region: 'tas' }, nu), 'Triabunna, TAS · 2 h ago');
  assert.equal(metaRegel({ ...n, place: null, region: 'act' }, nu), 'ACT · 2 h ago');
  assert.equal(metaRegel({ ...n, place: null, region: 'wa' }, nu), 'Western Australia · 2 h ago');
  assert.equal(metaRegel({ ...n, place: null, region: null }, nu), '2 h ago');
  assert.equal(staatNaam('nsw'), 'New South Wales');
  assert.equal(staatKort('nsw'), 'NSW');
  assert.equal(staatNaam('zz'), null);
});

test('the sources in one sentence', () => {
  assert.equal(bronnenTekst([]), '');
  assert.equal(bronnenTekst(['ABC News']), 'News from ABC News. A tap opens the article at the source.');
  assert.equal(
    bronnenTekst(['ABC News', '7NEWS', 'Pulse Tasmania']),
    'News from ABC News, 7NEWS and Pulse Tasmania. A tap opens the article at the source.',
  );
});

test('the request carries the position rounded to one decimal, or none', () => {
  assert.equal(nieuwsPad(null), '/v1/news');
  assert.equal(nieuwsPad({ lat: -33.86882, lon: 151.20929 }), '/v1/news?lat=-33.9&lon=151.2');
});

test('without Premium the newest three stories, with Premium all of them', () => {
  const lijst = ['a', 'b', 'c', 'd', 'e'];
  assert.equal(GRATIS_BERICHTEN, 3);
  assert.deepEqual(leesbaar(lijst, false), { items: ['a', 'b', 'c'], opSlot: 2 });
  assert.deepEqual(leesbaar(lijst, true), { items: lijst, opSlot: 0 });
  // Three or fewer: nothing is locked, so no Premium card either.
  assert.deepEqual(leesbaar(['a', 'b', 'c'], false), { items: ['a', 'b', 'c'], opSlot: 0 });
  assert.deepEqual(leesbaar([], false), { items: [], opSlot: 0 });
  assert.equal(slotTitel(1), '1 more story with Premium');
  assert.equal(slotTitel(12), '12 more stories with Premium');
});
