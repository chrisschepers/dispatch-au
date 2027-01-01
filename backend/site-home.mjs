// The home page (26-12-2026, wish of Chris: the same page as the home page of
// alarmeringenp2000.nl). Wide app banner, live list with a filter next to a
// small map, search per town, a tour of the app, free and Premium, questions.
// The list is rendered here from the same rows and the same code as in the
// browser (site/assets/home-feed.js), so the page is complete without scripts.
import './site/assets/home-feed.js';
import { guides } from './guides.mjs';
import { places } from './places.mjs';
import {
  SITE,
  STATES,
  ORG,
  ASSET_VERSION,
  esc,
  dateTime,
  page,
  storeButtons,
} from './site-layout.mjs';
import { currentIncidents, regionsLive, credits, memo } from './site-data.mjs';
import {
  mapData,
  MAPLIBRE,
  MAPLIBRE_JS_SRI,
  MAPLIBRE_CSS_SRI,
} from './site-map.mjs';
import { statusOnly } from './articles.mjs';

const Feed = globalThis.HomeFeed;

const BANNER_BG = `<svg class="app-strook-bg" viewBox="0 0 1024 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs><radialGradient id="strook-gloed"><stop offset="0" stop-color="var(--winkel-inkt)" stop-opacity=".2"/><stop offset="1" stop-color="var(--winkel-inkt)" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="760" cy="290" rx="420" ry="330" fill="url(#strook-gloed)"/>
  <g fill="none" stroke="var(--winkel-inkt)" stroke-width="1.5"><circle cx="760" cy="300" r="150" stroke-opacity=".085"/><circle cx="760" cy="300" r="230" stroke-opacity=".076"/><circle cx="760" cy="300" r="310" stroke-opacity=".067"/><circle cx="760" cy="300" r="390" stroke-opacity=".058"/><circle cx="760" cy="300" r="470" stroke-opacity=".049"/><circle cx="760" cy="300" r="550" stroke-opacity=".04"/></g>
  <path d="M-20 452 C 120 400 250 470 400 430 S 560 86 700 70 S 930 150 1050 96" fill="none" stroke="var(--winkel-inkt)" stroke-opacity=".3" stroke-width="4" stroke-dasharray="0 12" stroke-linecap="round"/>
 </svg>`;
const PIN_FIRE = `<svg viewBox="0 0 100 122" focusable="false"><path d="M50 4C25 4 6 23 6 47c0 30 37 62 41 70a4 4 0 0 0 6 0c4-8 41-40 41-70C94 23 75 4 50 4Z" fill="var(--winkel-inkt)"/><path d="M50 12C29 12 14 28 14 47c0 24 29 52 36 61 7-9 36-37 36-61 0-19-15-35-36-35Z" fill="var(--winkel-rood-2)"/><g transform="translate(26 23) scale(2)"><path d="M12 2c1 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-2 1-3.5 2-4.5.2 1.6 1 2.6 2 3 0-3-1-5.5.5-8.5Z" fill="var(--winkel-inkt)"/></g></svg>`;
const PIN_AIR = `<svg viewBox="0 0 100 122" focusable="false"><path d="M50 4C25 4 6 23 6 47c0 30 37 62 41 70a4 4 0 0 0 6 0c4-8 41-40 41-70C94 23 75 4 50 4Z" fill="var(--winkel-inkt)"/><path d="M50 12C29 12 14 28 14 47c0 24 29 52 36 61 7-9 36-37 36-61 0-19-15-35-36-35Z" fill="#d99a12"/><g transform="translate(26 23) scale(2)"><path d="M3 5h17M11.5 5v3.2M15 13h6M20.5 11v4M7 19.5h8" stroke="var(--winkel-inkt)" stroke-width="2" stroke-linecap="round" fill="none"/><ellipse cx="10.5" cy="13" rx="5.2" ry="4.2" fill="var(--winkel-inkt)"/></g></svg>`;
const CHIP_ALERT =
  '<svg viewBox="0 0 24 24" width="17" height="17" focusable="false"><path d="M12 3a6 6 0 0 0-6 6v4l-2 3.500h16L18 13V9a6 6 0 0 0-6-6Zm-2.200 15.500a2.300 2.300 0 0 0 4.400 0Z" fill="#fff"/></svg>';
const CHIP_AIR =
  '<svg viewBox="0 0 24 24" width="17" height="17" focusable="false"><path d="M12 2c.8 0 1.300.7 1.300 1.600V9l7.700 4.600v2l-7.700-2.400V18l2.200 1.700V21L12 20l-3.500 1v-1.300l2.200-1.700v-4.800L3 15.600v-2L10.700 9V3.600C10.700 2.700 11.200 2 12 2z" fill="#fff"/></svg>';

const asset = (f) => `/assets/${f}?v=${ASSET_VERSION}`;
const screen = (f, alt, extra = 'loading="lazy"') =>
  `<img src="${asset(`app-${f}.webp`)}" alt="${esc(alt)}" width="640" height="1312" ${extra} decoding="async">`;

/**
 * Tabs of the app tour: [id, tab, screen, alt, caption, title, text, points].
 * @type {[string, string, string, string, string, string, string, string[]][]}
 */
const TOUR = [
  [
    'map', 'The map', 'map', 'Map in the app with fires, a warning area, a rescue helicopter and boats around Melbourne',
    'Tap a pin to see what was reported.', 'See what is going on.<br>And where.',
    'From your own street to the other side of the country. Fires, crashes, storms and warning areas on one map, with aircraft and boats that are out right now.',
    ['One icon per kind of incident', 'Warning areas as the agencies draw them', 'Filter by service, active now or earlier'],
  ],
  [
    'nearby', 'Near you', 'nearby', 'List of incidents near you with distance and status',
    'What is happening around you?', 'Your area.<br>Your distance.',
    'A list of what is happening around you, newest first. Choose how far it looks and which services you want to see.',
    ['Distance, time and status', 'Warning levels clearly marked', 'Open an incident for the full history'],
  ],
  [
    'aircraft', 'Aircraft', 'bomber', 'Water bomber circling a bushfire, with its track, altitude and speed',
    'That is why there is a plane over your house.', 'Water bombers<br>at work.',
    'Follow water bombers, firefighting helicopters and rescue helicopters on the map. Tap one to see its callsign, its role and where it has just been.',
    ['Position, altitude and speed', 'The track of the flight in the air now', 'An alert when water bombing starts near you'],
  ],
  [
    'news', 'News', 'news', 'News tab with emergency news linked to incidents',
    'The story behind the siren.', 'News that belongs<br>to the incident.',
    'Reports from Australian news sites, next to the incident they are about. Choose your own state or all of Australia.',
    ['Fires, floods, storms, crashes and rescues', 'Linked to the incident on the map', 'A tap opens the story at the source'],
  ],
  [
    'roads', 'Road closures', 'roads', 'Map with roads closed by fires, floods and crashes',
    'Know before you drive.', 'Closed roads<br>on the same map.',
    'Roads closed by fire, flood or a crash, on the same map as the incidents. See it before you leave.',
    ['New South Wales, Victoria and Queensland', 'Next to the incident that causes it', 'Fire, flood and crash closures'],
  ],
];

const SHOTS = [
  ['01-map', 'Every emergency live on the map'],
  ['02-bombers', 'Watch water bombers live'],
  ['03-rescue', 'Rescue helicopters and boats'],
  ['04-news', 'Emergency news near you'],
  ['05-roads', 'Road closures on the map'],
  ['06-nearby', 'Know first what happens near you'],
];

const FAQ = [
  [
    'Is this an official warning service?',
    'No. Emergencies Near Me is independent. It shows what state emergency services publish, and it can be delayed. In an emergency call 000, and follow the advice of your state emergency service. The <a href="/sources">sources</a> page links to the official sites.',
  ],
  [
    'Can I use the app for free?',
    'You can try the whole app free for a week with the yearly plan. After that you need a subscription, unless you cancel in time. The <a href="/map">live map</a> on this website stays free. Did you have the app before version 1.6? You keep the free version for as long as it stays on your phone.',
  ],
  [
    'Do I see every emergency?',
    'No. You see what the services in Victoria, New South Wales, Queensland, South Australia and the ACT publish. Not every call is published, and some sources update less often than others.',
  ],
  [
    'Why is a helicopter flying over my house?',
    'Open the aircraft on the map in the app and tap the helicopter to see its callsign and role. It can also be training or passing through. Read more about <a href="/emergency-helicopter-near-me">helicopters near you</a>.',
  ],
  [
    'Does it work on my phone?',
    'The app is available for iPhone and Android. Without the app you can use the <a href="/map">live map</a> in your browser.',
  ],
];

/** A warning of the feed as a row for the list (home-feed.js). */
function warningRow(w, r, articles) {
  const place = places().match(r, w.location, w.point);
  const a = articles.byRef(w.id);
  return [
    w.id, r, w.point?.[0] ?? 0, w.point?.[1] ?? 0,
    STATES[r] && Feed.LABEL[w.category] ? w.category : 'other',
    // Victoria titles a warning with its level only; the action says more.
    w.title === w.level && w.action ? w.action : w.title,
    w.location ?? place?.name ?? '',
    '',
    /^(minor|moderate|severe|extreme|unknown)$/i.test(statusOnly(w.status))
      ? ''
      : statusOnly(w.status),
    w.level, 1,
    w.updated || w.created || w.firstSeen || '',
    a ? `/news/${r}/${a.slug}` : `/incidents/${r}`,
  ];
}

const RANK = (l) => (/emergency/i.test(l) ? 3 : /watch/i.test(l) ? 2 : 1);

function filterForm() {
  const services = [
    ['', 'All'],
    ['fire', 'Fire'],
    ['rescue', 'Rescue'],
    ['storm', 'SES'],
    ['hazmat', 'Hazmat'],
  ];
  return `<form class="feed-filter" id="feed-filter" role="search" aria-label="Filter incidents">
<div class="filter-diensten" role="group" aria-label="Service">${services.map(([k, l]) => `<button type="button" class="filter-knop" data-service="${k}" aria-pressed="${k === ''}">${l}</button>`).join('')}</div>
<div class="filter-plek"><label class="filter-plaats" for="feed-place"><span>Suburb</span><input id="feed-place" type="search" autocomplete="off" enterkeyhint="search" maxlength="80"></label><button type="button" class="filter-knop" id="feed-spot" aria-pressed="false" hidden>My location</button></div>
<p class="filter-melding" id="feed-spot-status" role="status" hidden></p>
</form>`;
}

function smallMap() {
  return `<section class="minikaart" id="minikaart" aria-labelledby="mk-title" data-lib="${MAPLIBRE}/maplibre-gl" data-js-sri="${MAPLIBRE_JS_SRI}" data-css-sri="${MAPLIBRE_CSS_SRI}">
<h2 class="visually-hidden" id="mk-title">Map of current incidents</h2>
<div class="mk-vak"><div class="mk-kaart" aria-hidden="true"></div>
<div class="mk-laden" aria-hidden="true"><img src="${asset('icon-app.webp')}" alt="" width="56" height="56"></div>
<p class="mk-pil" aria-live="polite">Loading the map</p>
<button type="button" class="mk-open" aria-label="Open the map full screen"><span>Open the map</span></button>
<button type="button" class="mk-sluit" aria-label="Close the map">&times;</button>
<div class="mk-app"><p><strong>This, live on your phone</strong><span>With an alert when something happens near you.</span></p><a class="store" href="#download">Get the app</a></div>
</div>
<p class="mk-bron"><span class="mk-bron-lucht"></span>Map: OpenFreeMap, © OpenStreetMap. <a href="/map">Map per state</a></p>
</section>`;
}

export function home(store, articles) {
  const live = regionsLive(STATES);
  const per = live.map((r) => ({ r, ...currentIncidents(store, r) }));
  const total = per.reduce((n, p) => n + p.incidents.length, 0);
  // Building the rows of a day costs more than the page itself; the browser
  // refreshes the list right after loading anyway.
  const rows = memo(store, 'home:rows', 30_000, () => mapData(store, articles, 24)).incidents;
  const list = Feed.listHtml(rows, {});
  const warnings = per
    .flatMap((p) => p.warnings.filter((w) => /emergency|watch|advice/i.test(w.level ?? '')).map((w) => ({ w, r: p.r })))
    .sort((a, b) => RANK(b.w.level) - RANK(a.w.level))
    .slice(0, 3);
  const news = articles.latest(null, 6);
  const body = `
<header class="app-strook" aria-labelledby="hero-title">
${BANNER_BG}
<div class="container app-strook-raster">
<div class="app-strook-tekst">
<h1 id="hero-title">Emergencies near you<br><span class="app-strook-pil">live</span> on your phone</h1>
<p class="lead">Bushfires, crashes, floods and rescues across Australia, with the water bombers on the map and an alert for warnings near you.</p>
<div class="download-row app-strook-knoppen">${storeButtons()}</div>
</div>
<div class="app-strook-beeld" aria-hidden="true">
<div class="toestel toestel-links"><div class="toestel-scherm">${screen('news', '', '')}</div></div>
<div class="toestel toestel-rechts"><div class="toestel-scherm">${screen('rescue', '', '')}</div></div>
<div class="toestel toestel-midden"><div class="toestel-scherm">${screen('map', '', 'fetchpriority="high"')}</div></div>
<span class="strook-pin strook-pin-brand">${PIN_FIRE}</span>
<span class="strook-pin strook-pin-ambulance">${PIN_AIR}</span>
<span class="strook-chip"><span class="strook-chip-teken">${CHIP_AIR}</span><span>Aircraft live<small>Water bombers and rescue</small></span></span>
<span class="strook-chip strook-chip-nieuws"><span class="strook-chip-teken">${CHIP_ALERT}</span><span>Alerts near you<small>For official warnings</small></span></span>
</div>
</div>
</header>
<section class="news-section" id="live" aria-labelledby="live-title"><div class="container">
<div class="online-grid">
<div class="online-live">
${
  warnings.length
    ? `<section class="warnings" aria-labelledby="warnings-title"><div class="live-heading"><h2 id="warnings-title">Warnings now</h2><a class="text-link" href="/map">All warnings</a></div><ul class="live-list">${warnings.map(({ w, r }) => Feed.rowHtml(warningRow(w, r, articles))).join('')}</ul></section>`
    : ''
}
<div class="live-heading"><h2 id="live-title">Latest incidents</h2><span id="live-status" role="status">Updated every minute</span></div>
${filterForm()}
<div class="weergave" role="group" aria-label="Show as"><button type="button" class="weergave-knop" data-view="list" aria-pressed="true">List</button><button type="button" class="weergave-knop" data-view="map" aria-pressed="false">Map</button></div>
<ul class="live-list" id="live-list" aria-label="Latest incidents">${list || '<li class="live-placeholder">No recent reports available. See the <a href="/incidents">incidents per state</a>.</li>'}</ul>
<p class="feed-meer"><a class="button secondary" href="/incidents">All incidents per state</a></p>
</div>
<div class="home-rechts">
${smallMap()}
${
  news.length
    ? `<div id="latest-news"><div class="news-heading"><h2>Latest news</h2><a class="text-link" href="/news">All articles</a></div><div class="hn-cards">${news
        .map(
          (a) =>
            `<a class="hn-kaart" href="/news/${a.region}/${esc(a.slug)}"><span class="hn-tekst"><span class="hn-titel">${esc(a.title)}</span><span class="hn-tijd">${esc(STATES[a.region]?.short ?? '')} · ${esc(dateTime(a.published, STATES[a.region]?.tz))}</span></span></a>`,
        )
        .join('')}</div></div>`
    : ''
}
</div>
</div>
</div></section>
<section class="local-strip" aria-labelledby="local-title"><div class="container local-grid">
<div class="local-kop"><h2 id="local-title">What is happening in your town?</h2><p>Recent incidents per suburb and per state.</p></div>
<div class="town" hidden><label for="town">Search by suburb or town</label><input id="town" type="search" autocomplete="off" placeholder="Try Melbourne or Penrith" maxlength="80" aria-controls="town-list"><div role="status" id="town-status"></div><div id="town-list"></div></div>
<ul class="states">${per.map((p) => `<li><a href="/incidents/${p.r}"><span>${esc(STATES[p.r].name)}</span><b>${p.incidents.length}</b></a></li>`).join('')}</ul>
</div></section>
<section class="app-tour" id="features" aria-labelledby="features-title"><div class="container">
<div class="sectie-kop"><h2 id="features-title">Look further<br>than the siren.</h2><p>What was reported, where it is and what happened since, in one app for several states.</p></div>
<div class="feature-tabs" role="tablist" aria-label="Discover the app">${TOUR.map(([id, tab], i) => `<button type="button" role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}">${tab}</button>`).join('')}</div>
${TOUR.map(
  ([id, , img, alt, caption, title, text, points], i) =>
    `<section class="feature-panel" id="panel-${id}" role="tabpanel" aria-labelledby="tab-${id}" tabindex="0"${i ? ' hidden' : ''}><figure class="feature-art"><div class="scherm">${screen(img, alt)}</div><figcaption class="speech">${esc(caption)}</figcaption></figure><div class="feature-copy"><h3>${title}</h3><p>${esc(text)}</p><ul class="check-list">${points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><a class="text-link" href="#download">See it in the app</a></div></section>`,
).join('\n')}
</div></section>
<section class="beelden-section" aria-labelledby="shots-title"><div class="container beelden-grid">
<div class="sectie-kop beelden-kop"><h2 id="shots-title">This is the app.<br>In six pictures.</h2><div class="video-copy"><p>From a pin on the map to the water bomber above it.</p></div></div>
<div class="beelden-strook" tabindex="0" aria-label="Six pictures of the app; swipe or scroll sideways">${SHOTS.map(([f, alt]) => `<img src="${asset(`shot-${f}.webp`)}" alt="${esc(alt)}" width="540" height="1174" loading="lazy" decoding="async">`).join('')}</div>
</div></section>
<section class="pro-section" id="premium" aria-labelledby="premium-title"><div class="container">
<div class="sectie-kop"><h2 id="premium-title">Try it for a week.<br>Then decide.</h2><p>The live map on this website is free. The app watches your places for you and tells you when something happens.</p></div>
<div class="plans"><article class="plan free"><p class="plan-label">This website</p><h3>Look it up.<br>Free.</h3><ul class="check-list"><li>Live map of incidents and warnings</li><li>Incidents per town and state</li><li>Emergency news per state</li><li>No alerts</li></ul><a href="/map" class="button secondary">Open the live map</a><p class="plan-note">In your browser. No account needed.</p></article>
<article class="plan premium"><p class="plan-label"><span class="pro-badge">The app</span>Emergencies Near Me</p><h3>Be told.<br>Without ads.</h3><ul class="check-list"><li>Alerts for official warnings and every incident near you</li><li>Follow one incident until it is over</li><li>Watch 5 extra places, in any state</li><li>Water bombers, road closures and satellite hotspots</li></ul><a href="#download" class="button">Try the app for a week</a><p class="plan-note">The yearly plan starts with a free trial for new subscribers. The app shows the price in your country. You subscribe through Apple or Google.</p></article></div>
</div></section>
<section class="faq-section" aria-labelledby="faq-title"><div class="container faq-grid"><div class="faq-kop"><h2 id="faq-title">Good to know</h2><p>In an emergency, always call <b>000</b>.</p><a class="text-link" href="/support">More questions and answers</a></div><div class="faq-list">
${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('\n')}
<ul class="topics" aria-label="Explore by topic">${Array.from(guides, ([path, [title]]) => `<li><a href="${path}">${esc(title)}</a></li>`).join('')}</ul>
</div></div></section>
<section class="download-section" id="download" aria-labelledby="download-title"><div class="container download-grid"><div class="download-copy"><p class="app-lockup"><img class="download-icon" src="${asset('icon-app.webp')}" width="70" height="70" alt=""><span>Emergencies Near Me</span></p><h2 id="download-title">Know what is going on.<br>Wherever you are.</h2><p>Download the app, choose your area and see what is happening around you.</p><div class="download-row">${storeButtons()}</div><p class="download-note">A week free with the yearly plan, then a subscription. For iPhone and Android.</p><a class="text-link" href="/map">Or open the live map in your browser</a></div><div class="download-art" aria-hidden="true"><div class="scherm download-capcodes">${screen('nearby', '')}</div><div class="scherm download-kaart">${screen('map', '')}</div></div></div></section>
<script defer src="${asset('home-feed.js')}"></script>
<script defer src="${asset('home-map.js')}"></script>
<script defer src="${asset('home.js')}"></script>
<script defer src="${asset('towns.js')}"></script>`;
  return page({
    path: '/',
    title:
      'Emergencies Near Me: live bushfire, flood and crash alerts in Australia',
    description: `Live emergency incidents across Australia on one map: bushfires, floods, road crashes and ambulance calls, with alerts for your area. ${total} incidents right now.`,
    body,
    full: true,
    head: `<link rel="stylesheet" href="${asset('home.css')}">`,
    credits: credits(store, live),
    jsonld: [
      { '@context': 'https://schema.org', ...ORG },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        '@id': `${SITE}/#website`,
        name: 'Emergencies Near Me',
        url: `${SITE}/`,
        inLanguage: 'en-AU',
        publisher: { '@id': ORG['@id'] },
      },
    ],
  });
}
