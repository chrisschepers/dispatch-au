// Emergency news from Australian news sites, for the News tab in the app
// (wish Chris 05-12-2026: "niet eigen nieuwsartikelen uitlichten maar van
// externe nieuwssites, want die hebben inhoudelijk ook wat te zeggen").
//
// - Only the public RSS feeds. Of each item we keep what the feed itself
//   gives: headline, source, time, the feed's short description (cut to 220
//   characters) and the address of the picture the feed points to. Never the
//   article itself: the app opens the link at the source.
// - Only news about an emergency in Australia: fires, floods, storms, road
//   crashes, rescues and other call-outs for fire crews (classify). Sport,
//   courts, politics, weather without a call-out and e-scooter crashes are
//   left out (wanted).
// - Where the text names a place we know (au-places.json) the item gets that
//   place, so the app can show what is in your state.
// - An incident from our own feeds goes under the item only when it is
//   certain enough (pickIncident): same kind, same place or close by, and
//   the incident ran in the two days before the item. In doubt: none.
//   Our incident feeds cover NSW, Victoria, Queensland, SA and the ACT, so
//   news from WA, Tasmania and the NT never gets one.
// - Kept three weeks. A feed that fails leaves the others alone.
//   MEDIA_NEWS=off stops the reading; MEDIA_NEWS_SKIP=abc,7news drops sources.
import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { distanceKm, normName, places } from './places.mjs';

const ABC = 'https://www.abc.net.au/news/feed';

/** `region`: the state a feed is about; null for a national feed. */
export const FEEDS = [
  { key: 'abc', source: 'ABC News', url: `${ABC}/52498/rss.xml`, region: 'nsw' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/54242/rss.xml`, region: 'vic' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/50990/rss.xml`, region: 'qld' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/52764/rss.xml`, region: 'wa' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/54702/rss.xml`, region: 'sa' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/50042/rss.xml`, region: 'tas' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/48320/rss.xml`, region: 'act' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/53408/rss.xml`, region: 'nt' },
  { key: 'abc', source: 'ABC News', url: `${ABC}/51120/rss.xml`, region: null },
  { key: '7news', source: '7NEWS', url: 'https://7news.com.au/rss', region: null },
  {
    key: 'smh',
    source: 'The Sydney Morning Herald',
    url: 'https://www.smh.com.au/rss/national/nsw.xml',
    region: 'nsw',
  },
  {
    key: 'theage',
    source: 'The Age',
    url: 'https://www.theage.com.au/rss/national/victoria.xml',
    region: 'vic',
  },
  {
    key: 'brisbanetimes',
    source: 'Brisbane Times',
    url: 'https://www.brisbanetimes.com.au/rss/national/queensland.xml',
    region: 'qld',
  },
  {
    key: 'watoday',
    source: 'WAtoday',
    url: 'https://www.watoday.com.au/rss/national/western-australia.xml',
    region: 'wa',
  },
  { key: 'perthnow', source: 'PerthNow', url: 'https://www.perthnow.com.au/news/feed', region: null },
  { key: 'thewest', source: 'The West Australian', url: 'https://thewest.com.au/news/rss', region: null },
  {
    key: 'newcastleherald',
    source: 'Newcastle Herald',
    url: 'https://www.newcastleherald.com.au/rss.xml',
    region: 'nsw',
  },
  { key: 'pulsetas', source: 'Pulse Tasmania', url: 'https://pulsetasmania.com.au/feed/', region: 'tas' },
];

const USER_AGENT =
  'Mozilla/5.0 (compatible; EmergenciesNearMeNews/1.0; +https://emergenciesnearme.online)';
const TIMEOUT_MS = 12_000;
/** How often the feeds are read. */
export const REFRESH_MS = 10 * 60_000;
const KEEP_MS = 21 * 86_400_000;
const SUMMARY_MAX = 220;
const MAX_ITEMS_PER_FEED = 150;

// --- reading a feed ---------------------------------------------------------

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—',
  hellip: '…',
};

/** Feed text as plain text: tags out, the common HTML entities decoded. */
export function plain(v, max = 400) {
  if (typeof v !== 'string') return '';
  const t = v
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) || 32))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16) || 32))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= max) return t;
  // Cut on a word, with an ellipsis, so it never ends mid-word.
  return `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const str = (v) => (typeof v === 'string' ? v : typeof v?.['#text'] === 'string' ? v['#text'] : '');

/** A picture address from the feed: https only, the widest up to ~1300 px. */
function imageOf(item) {
  const found = [];
  const add = (node) => {
    for (const n of list(node)) {
      const url = n?.['@_url'];
      if (typeof url !== 'string' || !url.startsWith('https://')) continue;
      const type = String(n['@_type'] ?? '');
      const medium = String(n['@_medium'] ?? '');
      if (type && !type.startsWith('image/')) continue;
      if (medium && medium !== 'image') continue;
      const w = Number(n['@_width']) || 0;
      const h = Number(n['@_height']) || 0;
      found.push({ url, w, h });
    }
  };
  add(item['media:content']);
  for (const g of list(item['media:group'])) add(g?.['media:content']);
  add(item['media:thumbnail']);
  add(item.enclosure);
  if (!found.length) return null;
  // Landscape before square or portrait, then the widest that is not huge.
  const score = (f) =>
    (f.w && f.h && f.w / f.h >= 1.3 ? 10_000 : 0) +
    (f.w > 1300 ? 0 : f.w);
  found.sort((a, b) => score(b) - score(a));
  return found[0].url.slice(0, 600);
}

/** The items of an RSS feed, as far as they are complete. */
export function parseRss(xml) {
  if (typeof xml !== 'string' || /<!DOCTYPE|<!ENTITY/i.test(xml.slice(0, 2000)))
    throw Error('Invalid news feed');
  const parsed = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    processEntities: true,
  }).parse(xml);
  const items = list(parsed?.rss?.channel?.item).slice(0, MAX_ITEMS_PER_FEED);
  const out = [];
  for (const item of items) {
    const title = plain(str(item.title), 220);
    const link = str(item.link).trim();
    const time = Date.parse(str(item.pubDate));
    if (!title || !link.startsWith('https://') || !Number.isFinite(time)) continue;
    out.push({
      title,
      url: link.slice(0, 600),
      summary: plain(str(item.description), SUMMARY_MAX),
      published: new Date(time).toISOString(),
      image: imageOf(item),
      categories: list(item.category).map((c) => plain(str(c), 80)).filter(Boolean),
    });
  }
  return out;
}

// --- is it emergency news? --------------------------------------------------

const KINDS = [
  [
    'fire',
    /\b(?:bush ?fires?|grass ?fires?|scrub fires?|house fires?|factory fires?|fires?|blazes?|firefighters?|fire ?(?:crews?|trucks?|fighters?|brigades?)|fire ban|burnt? out|burning|ablaze|alight|inferno|Fire and Rescue|FRNSW|RFS|CFA|CFS|MFS|DFES|QFES|QFD|Tasmania Fire Service|TFS)\b/i,
  ],
  [
    'flood',
    /\b(?:floods?|flooding|flooded|floodwaters?|flash flood(?:ing)?|river peaks?|inundat\w+)\b/i,
  ],
  [
    'storm',
    /\b(?:storms?|thunderstorms?|cyclones?|severe weather|hail(?:storm)?|damaging winds?|tornado|lightning strike)\b/i,
  ],
  [
    'crash',
    // Wish Chris 05-12-2026: "vooral ongelukken laten zien". Besides the
    // words crash/collision also the way news sites write a road incident:
    // struck by a tram, a car into a lake, mounting the footpath, a rock
    // through a windscreen, a pedestrian or rider killed.
    /\b(?:crash(?:es|ed)?|collisions?|collided|roll(?:ed|s)? over|rollover|pile-?up|derail\w*|head-on|hit-and-run|(?:hit|struck|run over|mown down) by (?:a |an )?(?:car|truck|train|tram|bus|ute|vehicle|van|motorbike|motorcycle|four-wheel drive|4WD)|(?:car|ute|truck|vehicle|van|bus|4WD|four-wheel drive|driver)s? (?:has |have )?(?:been )?(?:driven|ploughs?|ploughed|plows?|slams?|slammed|smash(?:es|ed)?|veers?|veered|plunges?|plunged|careers?|careered|crashes) into|mounts? (?:the |a )?(?:footpath|kerb|curb)|(?:pedestrian|cyclist|motorcyclist|motorbike rider|e-scooter rider|scooter rider|rider|truckie|truck driver)s? (?:killed|dies|died|hit|struck|injured|hurt|seriously injured)|killed on (?:a |the )?(?:road|highway|freeway|motorway)|rocks? (?:smash(?:es|ed)? through|thrown (?:at|through)|kills?)|struck by (?:a )?rock|windscreen)\b/i,
  ],
  [
    'rescue',
    // Technical rescue (wish Chris 07-12: "brandweer inzetten, THV"): trapped,
    // pinned, cut free. After 'crash' in this list, so a crash stays a crash.
    /\b(?:rescue[ds]?|winched|airlifted|trapped|pinned|cut free|freed from|extricat\w+|jaws of life|drown(?:s|ed|ing)?|capsiz\w+|swept (?:away|out)|search and rescue|missing (?:hiker|bushwalker|swimmer|diver|snorkeller|surfer|fisherman|rock fisher|jet[- ]?skier|kayaker|boatie|sailor|climber))\b/i,
  ],
  [
    'other',
    /\b(?:explosions?|gas leaks?|chemical spill|hazmat|ammonia leak|carbon monoxide|tree (?:falls|fell|crashed|crashes) (?:on|onto|through)|roof collapse|trench collapse|evacuat\w+|emergency warning|watch and act|landslides?|landslip|sinkhole|building collapse)\b/i,
  ],
];

// Words that look like an emergency but are not one.
const FIGURATIVE =
  /\b(?:fire ants?|inundated with|flooded with|swamped with|under fire|comes? under fire|fire sale|fired|firing|fires? back|fire up|on fire with|ceasefire|gunfire|opens? fire|opened fire|fire power|firepower|storms? (?:out|into|home|to (?:victory|a win)|back)|storm of|flood of|floods of|crash course|crash(?:es|ed)? out|market crash|price crash|crash diet|to the rescue of|rescue (?:package|deal|plan)|rescued? (?:cat|dog|puppy|kitten|koala|kangaroo|wombat|animal|pet|wildlife|horse|greyhound)s?|burning (?:question|issue)|there'?s no fire|no fire at|search for (?:answers|meaning|a (?:new|coach|home|buyer)))\b/i;
const SPORT =
  /\b(?:Melbourne Storm|Brisbane Heat|Sydney Thunder|Adelaide Strikers|Perth Scorchers|Sydney Flames|Southside Flyers|Perth Wildcats|Brisbane Bullets|NRL|NRLW|AFL|AFLW|A-League|Big Bash|BBL|WBBL|Ashes|Test match|cricket|grand final|premiership|Wallabies|Matildas|Socceroos|Supercars|Formula 1|F1|MotoGP|Bathurst 1000|Grand Prix|golf|tennis|rugby|netball|basketball|qualifying|podium|lap \d+)\b/i;
// Aftermath in court or in politics: news about an emergency, not the emergency.
const AFTERMATH =
  /\b(?:charged|charges?|court|jailed|sentenced|sentence|appeal|accused|allegedly|arson|arsonist|pleads?|pleaded|trial|verdict|evidence|magistrates?|jury|guilty|hearing|testif\w+|alleged (?:assault|attack|murder|stabbing)|assault|inquest|coroner|royal commission|inquiry|insurance|payout|compensation|lawsuit|sues?|class action|anniversary|(?:days|weeks|months|years?) (?:on|after|since)|decades? (?:on|after)|memorial|speaks? out|grieving|mourns?|tributes?|funeral|fundraiser|inspires?|documentary|recovery|rebuild\w*|election|budget|funding|review finds|report finds|fined|fines?|penalt\w+|rewards?|probes?|alleges?|alleged|police (?:are |were )?investigat\w+|investigation into|CCTV|prosecut\w+|convicted|offences?|laws?|legislation|WorkSafe|SafeWork|workplace)\b/i;
const ABROAD =
  /\b(?:China|Chinese|US|U\.S\.|America|American|Texas|California|Florida|Hawaii|Canada|Canadian|UK|Britain|British|England|London|France|French|Germany|Spain|Italy|Greece|Turkey|India|Indian|Pakistan|Indonesia|Indonesian|Bali|Japan|Japanese|Korea|Philippines|Vietnam|Thailand|Malaysia|Singapore|Hong Kong|Taiwan|PNG|Papua New Guinea|Fiji|Vanuatu|Samoa|Tonga|New Zealand|NZ|Auckland|Gaza|Israel|Israeli|Iran|Lebanon|Syria|Ukraine|Ukrainian|Russia|Russian|Brazil|Mexico|Chile|Argentina|Peru|Nepal|Bangladesh|Sri Lanka|Afghanistan|Iraq|Yemen|Egypt|Portugal|Switzerland|Ireland|Scotland|Myanmar|Cambodia|Solomon Islands|Timor|Africa|Nigeria|Sudan|Kenya|Europe|European)\b/;
const MONEY =
  /\b(?:shares|stocks?|sharemarket|stock market|ASX|bitcoin|crypto\w*|house prices|property prices|interest rates?)\b/i;
const OUT_CATEGORIES =
  /^(?:sport|cricket|golf|tennis|rugby|soccer|australian football league|nrl|business|economics and finance|stock market|arts|entertainment|television|film|music|world politics|unrest, conflict and war|federal government|federal parliament|courts|homicide|domestic violence|opinion|lifestyle|travel|real estate)\b/i;
const IN_CATEGORIES =
  /bushfires?|^fires?$|floods?|storms?|cyclones?|disasters|emergency incidents|road accidents|road incidents|road crash(?:es)?|accidents and emergency|missing person|search and rescue|rescue/i;

// Wish Chris 07-12-2026: the tab is about fires, road crashes and other
// call-outs for fire crews, "brandweer inzet moet veel uitmaken". Not about
// the story beside it: people telling it afterwards, the family, a campaign,
// a new camera, the season ahead, a list of black spots.
const BESIDE =
  /\b(?:more details|details emerge|praised|hailed|hero(?:ic|es)?|brave|recounts?|relives?|reveals?|tells? of|describes?|the moment|named as|identified as|remembered|family of|praying|heartbreaking|final (?:post|words|moments)|Instagram|comes? forward|join forces|calls? for|renews? calls?|law|campaign|union|govt|government|minister|premier|indictment|warning as|tops? .{0,40}list|black ?spots?|road toll|statistics|figures|data shows|study|survey|early warning system|system|cameras?|detection|technology|what to know|how to|tips|season|threat|risk|forecast|expected|on (?:the )?horizon|outlook)\b/i;
// Weather alone is not a call-out: storms and floods only with crews,
// damage or people in trouble ("without power as Perth swelters" is out).
const DEPLOYED =
  /\b(?:SES|firefighters?|fire crews?|crews|emergency services|rescue\w*|evacuat\w+|trapped|stranded|swept|cut off|calls? for help|damage[sd]?|destroy\w*|trees? (?:down|fell|falls|uprooted|toppled)|roofs? (?:torn|ripped|lost|collapse\w*|damaged)|homes? (?:flooded|inundated|damaged|destroyed)|floodwaters?|river peaks?|emergency warning|watch and act)\b/i;
// A forecast or a warning for what may come is not a call-out (Chris 08-12:
// "Severe thunderstorm warning: BOM warns ..." was in the tab).
const FORECAST =
  /\b(?:BOM|Bureau of Meteorology|weather bureau|warns?|warning issued|thunderstorm warning|storm warning|weather warning|forecast\w*|expected|set to|braces?|bracing|on the way|to hit|could|may)\b/i;
// Wish Chris 08-12-2026 ("allemaal nog steeds niet brandweergerelateerd"):
// a road crash only when crews had work to do there: someone trapped or cut
// free, a vehicle on fire, off a cliff, in the water or into a building, or
// the report names the fire or rescue crews. A crash with only police and an
// ambulance stays out.
const CREW_WORK =
  /\b(?:trapped|pinned|cut free|cut from|freed|extricat\w+|jaws of life|rescue\w*|winched|airlifted|firefighters?|fire crews?|fire ?trucks?|Fire and Rescue|FRNSW|RFS|Rural Fire Service|CFA|CFS|MFS|DFES|QFES|QFD|TFS|SES|emergency (?:services|crews|response)|burst into flames|caught fire|on fire|in flames|ablaze|alight|fuel (?:spill|leak)|hazmat|(?:off|over|down) (?:a |an |the )?(?:\d+m )?(?:cliff|embankment|bridge|ravine)|cliff|embankment|into (?:a |an |the )?(?:lake|river|dam|creek|canal|harbour|water|house|home|shop|store|building|power ?pole|tree)|roll(?:ed|s)?(?: over)?|rollover|overturn\w*)\b/i;
// Water incidents without a vehicle are for lifesavers and water police, not
// for fire crews (Chris 08-12).
const WATER_ONLY =
  /\b(?:drown\w*|capsiz\w+|swimmers?|snorkell?ers?|surfers?|divers?|jet[- ]?ski\w*|kayak\w*|boat\w*|charter boat|yacht\w*|rip|beach|shark|rock fisher\w*|fisherm[ae]n)\b/i;
const withoutFigures = (s) => String(s ?? '').replace(new RegExp(FIGURATIVE.source, 'gi'), ' ');
const anyKind = (s) => KINDS.some(([, re]) => re.test(s));
// E-scooter crashes: not needed (Chris 07-12). An e-scooter battery fire is
// a fire and stays.
const ESCOOTER = /\be-?scooters?\b/i;

/**
 * False when an item of this kind is not what the tab is about, although
 * the words fit: the story beside the emergency, weather without a call-out,
 * an e-scooter crash. Also run over stored items, so a rule added later
 * takes old items out of the tab too.
 */
export function wanted(kind, title, summary = '') {
  const head = String(title ?? '');
  const text = `${head}. ${summary ?? ''}`;
  if (BESIDE.test(head) || AFTERMATH.test(head)) return false;
  // Only a figure of speech in the headline ("the battle against fire ants",
  // "inundated with Milo"): stored before that phrase was on the list, so
  // check again here (08-12-2026).
  if (anyKind(head) && !anyKind(withoutFigures(head))) return false;
  if (/\b(?:there'?s no fire|no fire at|dingo|pup'?s|sharks?|earthquakes?)\b/i.test(head)) return false;
  // A headline that opens with a quote is someone's reaction, and one that
  // tells on in a second sentence ("... for help. She set her home on fire")
  // is a feature. A fire warning may open with a quote ("'Leave now': ...").
  if (/^\s*[‘'"“]/.test(head) && kind !== 'fire') return false;
  if (/[a-z]\. (?:She|He|They|It|Then|Now) /.test(head)) return false;
  if (kind === 'crash' && /\b(?:paraglid\w*|parachut\w*|skydiv\w*|hang[- ]?glid\w*)\b/i.test(head)) return false;
  if (kind === 'storm' || kind === 'flood') {
    if (!DEPLOYED.test(head)) return false;
    if (FORECAST.test(head) && !/\b(?:SES|firefighters?|fire crews?|crews|rescue\w*|evacuat\w+|trapped|stranded)\b/i.test(head)) return false;
  }
  if (kind === 'crash' && (ESCOOTER.test(head) || !CREW_WORK.test(text))) return false;
  if (kind === 'rescue' && WATER_ONLY.test(head) && !CREW_WORK.test(head.replace(/\brescue\w*/gi, ' '))) return false;
  return true;
}

/**
 * The kind of emergency an item is about ('fire', 'flood', 'storm', 'crash',
 * 'rescue', 'other'), or null when it is not emergency news.
 */
export function classify({ title, summary = '', categories = [] }) {
  const head = String(title ?? '');
  const text = `${head}. ${summary}`;
  // A feed's own emergency category wins over an "out" one next to it: Pulse
  // Tasmania files a footpath crash under "Courts and Crime" and "Road
  // Incidents" (05-12-2026). Court news is still caught by AFTERMATH below.
  const tagged = categories.some((c) => IN_CATEGORIES.test(c));
  if (!tagged && categories.some((c) => OUT_CATEGORIES.test(c))) return null;
  if (SPORT.test(text) || ABROAD.test(head) || MONEY.test(head)) return null;
  if (AFTERMATH.test(head)) return null;
  // A headline in the first person is a personal story, not a report.
  if (/\b(?:I|me|my|we|our)\b/.test(head)) return null;
  // The headline decides; the summary only when the feed's own categories
  // already say it is about an emergency.
  const pick = (s) => KINDS.find(([, re]) => re.test(withoutFigures(s)))?.[0] ?? null;
  const kind = pick(head) ?? (tagged ? pick(summary) : null);
  return kind && wanted(kind, head, summary) ? kind : null;
}

// --- where is it? -----------------------------------------------------------

const STATE_WORDS = [
  ['nsw', /\b(?:NSW|New South Wales|Sydney(?:'s|’s)?|Newcastle|Wollongong|Hunter Valley|Blue Mountains|Central Coast)\b/],
  ['vic', /\b(?:Victoria(?:n|'s|’s)?|Vic\b|Melbourne(?:'s|’s)?|Geelong|Gippsland)\b/],
  ['qld', /\b(?:Queensland(?:'s|’s)?|Qld|Brisbane(?:'s|’s)?|Gold Coast|Sunshine Coast|Far North Queensland)\b/],
  ['wa', /\b(?:Western Australia(?:n|'s|’s)?|WA|Perth(?:'s|’s)?|Kimberley|Pilbara|Goldfields)\b/],
  ['sa', /\b(?:South Australia(?:n|'s|’s)?|SA|Adelaide(?:'s|’s)?)\b/],
  ['tas', /\b(?:Tasmania(?:n|'s|’s)?|Tas\b|Hobart(?:'s|’s)?|Launceston)\b/],
  ['act', /\b(?:ACT|Canberra(?:'s|’s)?)\b/],
  ['nt', /\b(?:Northern Territory|NT|Darwin(?:'s|’s)?|Top End|Alice Springs)\b/],
];

/** The state a text is about, when it names exactly one. */
export function stateIn(text) {
  const hits = STATE_WORDS.filter(([, re]) => re.test(text)).map(([k]) => k);
  return hits.length === 1 ? hits[0] : null;
}

// Place names that are also ordinary words or first names; never matched.
const NOT_A_PLACE = new Set(
  `young orange hope bright sale nelson hall ross page gordon kelly mitchell
   dean florey scott palmer forrest fisher cook bruce chapman lyons casey
   curtin hughes holt barton reid watson deakin griffith banks hunter rose
   summer hill the gap gap harvest home eden paradise victory surprise
   officer research police emergency ambulance fire rescue coroner premier
   mayor minister inspector commissioner captain superintendent sergeant
   monday tuesday wednesday thursday friday saturday sunday january february
   march april may june july august september october november december
   australia victoria queensland tasmania sydney north south east west central
   coast bay beach river creek lake island mount point park valley`
    .split(/\s+/)
    .filter(Boolean),
);

const BEFORE = /(?:\b(?:in|at|near|of|from|outside|around|through|to|towards|toward|for|on|off|across|between|and)|,)\s*$/i;
const AFTER =
  /^\s*(?:(?:house|unit|factory|shed|shop|school|bush|grass|scrub|truck|car|bus|train|plane|boat|refinery|hospital|caravan|apartment|warehouse|pub|hotel)\s+)?(?:fires?|blazes?|bushfires?|floods?|flooding|crash|collision|storm|rescue|explosion|residents|locals|homes|evacuat\w+)\b/i;

/**
 * Islands that are a place in the news but no postal locality in GeoNames
 * (05-12-2026: "Black Hawk helicopter joins Flinders Island bushfire
 * containment" got no place). Point = the main settlement.
 */
const EXTRA_PLACES = [
  ['tas', 'Flinders Island', -40.09, 148.0],
  ['tas', 'King Island', -39.93, 143.86],
  ['tas', 'Bruny Island', -43.28, 147.33],
  ['sa', 'Kangaroo Island', -35.66, 137.64],
  ['qld', "K'gari", -25.25, 153.15],
  ['qld', 'Fraser Island', -25.25, 153.15],
  ['qld', 'Magnetic Island', -19.15, 146.84],
].map(([state, name, lat, lon]) => ({
  state, name, slug: name.toLowerCase().replace(/[^a-z]+/g, '-'), lga: null, postcodes: [], lat, lon,
}));
const EXTRA_BY_NAME = new Map(EXTRA_PLACES.map((p) => [`${p.state}|${normName(p.name)}`, p]));

/**
 * Neighbouring states, tried when nothing is found in the feed's own state:
 * ABC Canberra reports on Yass, Queanbeyan and Goulburn in NSW ("Man dies
 * after truck rollover near Yass" had no place, 05-12-2026).
 */
const NEIGHBOURS = {
  act: ['nsw'], nsw: ['act', 'vic', 'qld'], vic: ['nsw', 'sa'],
  qld: ['nsw'], sa: ['vic', 'nsw'], tas: [], wa: [], nt: [],
};

/**
 * The place a text names, or null. A capitalised name of one to three words
 * that is a known place in the state, and that stands where a place stands:
 * after "in", "near", "at"…, in front of "house fire", "crash"…, or with 's.
 * Longest name first. `region` limits the search to one state (or a list of
 * states); without it every state is tried. The name must be unique across
 * the states searched.
 */
export function placeIn(text, region, index = places()) {
  const src = String(text ?? '');
  const re = /[A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+){0,2}/g;
  const regions = Array.isArray(region) ? region : region ? [region] : STATE_WORDS.map(([k]) => k);
  let m;
  while ((m = re.exec(src))) {
    const words = m[0].split(/\s+/);
    const end = m.index + m[0].length;
    for (let from = 0; from < words.length; from++) {
      for (let to = words.length; to > from; to--) {
        const raw = words.slice(from, to).join(' ');
        const possessive = /['’]s$/.test(raw);
        const name = raw.replace(/['’]s$/, '');
        const norm = normName(name);
        if (!norm || norm.length < 4 || NOT_A_PLACE.has(norm)) continue;
        const start = src.indexOf(raw, m.index);
        const before = src.slice(Math.max(0, start - 14), start);
        const after = src.slice(start + raw.length, end + 40);
        if (!possessive && !BEFORE.test(before) && !AFTER.test(after)) continue;
        const found = [];
        for (const r of regions) {
          const hit = index.byName.get(`${r}|${norm}`);
          if (hit) found.push(hit[0]);
          else if (EXTRA_BY_NAME.has(`${r}|${norm}`)) found.push(EXTRA_BY_NAME.get(`${r}|${norm}`));
        }
        if (found.length === 1) return found[0];
      }
    }
  }
  return null;
}

/** State and place of an item: the text first, then the feed's own state. */
export function locate(item, feedRegion, index = places()) {
  const text = `${item.title}. ${item.summary ?? ''}`;
  const named = stateIn(item.title) ?? stateIn(text);
  const region = named ?? feedRegion ?? null;
  const buren = region ? NEIGHBOURS[region] ?? [] : [];
  const place =
    placeIn(item.title, region, index) ??
    placeIn(item.summary ?? '', region, index) ??
    // Not in its own state: a neighbour, but only when the feed is the only
    // clue (a state named in the text stays leading).
    (!named && buren.length
      ? placeIn(item.title, buren, index) ?? placeIn(item.summary ?? '', buren, index)
      : null);
  return {
    region: place?.state ?? region,
    place: place
      ? { slug: place.slug, name: place.name, lat: place.lat, lon: place.lon }
      : null,
  };
}

// --- which incident belongs to it? -----------------------------------------

/** Words in an incident's title or category per kind of news. */
const INCIDENT_KIND = {
  fire: (r) => r.category === 'fire' || /fire|burn/i.test(r.title),
  flood: (r) => /flood|river|inundat/i.test(`${r.title} ${r.action ?? ''}`),
  storm: (r) => r.category === 'storm' || /storm|cyclone|wind|hail|heat/i.test(r.title),
  // A "Vehicle fire" is a fire, not a crash (05-12-2026: a tram death in
  // Adelaide got a car fire at Urrbrae under it).
  crash: (r) =>
    /mva|crash|collision|accident|vehicle|traffic|transport/i.test(r.title) &&
    !/fire|burn|alight|smoke/i.test(r.title),
  // Not the category: the feeds file a road crash under 'rescue' as well.
  rescue: (r) =>
    /rescue|search|water|swim|boat|vessel|cliff|drown/i.test(r.title) &&
    !/mva|vehicle|transport|road|crash/i.test(r.title),
  other: (r) => r.category === 'hazmat' || /hazmat|gas|chemical|explosion|evacuat/i.test(r.title),
};

/** An incident may have begun this long before the item was published. */
const LINK_BEFORE_MS = 48 * 3_600_000;
/** And this long after: a fire is sometimes in the news before it is in the feed. */
const LINK_AFTER_MS = 2 * 3_600_000;
/** A warning covers an area; an ordinary incident is one address. */
const LINK_KM_WARNING = 25;
const LINK_KM = 8;
/**
 * A story placed only at a capital ("in Adelaide") is somewhere in a city of
 * a million: the 8 km around the centre says nothing. Same place only.
 */
const CAPITALS = new Set(['sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'hobart', 'canberra', 'darwin']);

const STRUCTURE =
  /\b(?:house|home|unit|apartment|factory|shed|shop|building|structure|warehouse|school|pub|hotel|caravan|garage|restaurant|store)\b/i;
const VEGETATION =
  /bush ?fire|grass ?fire|scrub|forest|vegetation|wildfire|hay|crop|stubble/i;
/** 'structure', 'vegetation' or null: what is burning, as far as the words say. */
const fireType = (t) =>
  VEGETATION.test(t) ? 'vegetation' : STRUCTURE.test(t) ? 'structure' : null;

/**
 * The incident under a news item, or null. `rows` are history rows of the
 * item's state. Rules: same kind (a house fire is not a bush fire), the
 * incident ran around the time of the item, and it is in the same place, or
 * within 8 km, or within 25 km when it carries a warning level. More than
 * one left: the highest warning level, then the nearest; equal on both:
 * none, rather no incident than the wrong one.
 */
export function pickIncident(item, rows) {
  if (!item.place || !item.kind) return null;
  const at = Date.parse(item.published);
  const kind = INCIDENT_KIND[item.kind];
  const here = [item.place.lat, item.place.lon];
  const fits = [];
  const burning = item.kind === 'fire' ? fireType(item.title ?? '') : null;
  for (const r of rows) {
    if (r.private || !kind(r)) continue;
    const theirs = burning ? fireType(r.title ?? '') : null;
    if (burning && theirs && burning !== theirs) continue;
    const start = Date.parse(r.created || r.first_seen);
    const end = Date.parse(r.last_seen);
    if (!(start <= at + LINK_AFTER_MS && end >= at - LINK_BEFORE_MS)) continue;
    const same = r.place && r.place === item.place.slug;
    const km =
      r.lat != null && r.lon != null ? distanceKm(here, [r.lat, r.lon]) : null;
    const reach = CAPITALS.has(item.place.slug)
      ? 0
      : (r.max_level ?? 0) >= 1
        ? LINK_KM_WARNING
        : LINK_KM;
    if (!same && !(km != null && km <= reach)) continue;
    fits.push({ r, km: same ? Math.min(km ?? 0, 5) : km, level: r.max_level ?? 0 });
  }
  if (!fits.length) return null;
  fits.sort((a, b) => b.level - a.level || a.km - b.km);
  const [first, second] = fits;
  if (
    second &&
    second.level === first.level &&
    Math.abs(second.km - first.km) < 3
  )
    return null;
  return first.r;
}

// --- the service ------------------------------------------------------------

const idOf = (url) => createHash('sha1').update(url.split('?')[0]).digest('hex').slice(0, 16);
const titleKey = (t) => normName(t).split(' ').slice(0, 9).join(' ');

// --- one story, many sites -------------------------------------------------

// Words that every crash or fire headline shares; they say nothing about
// which story it is.
const COMMON = new Set(
  ('a an the and or of in on at to for from by with after before over into near as is are was were be been has have ' +
    'his her their its this that who what how why when where up out off amid says said new two three one ' +
    'man men woman women person people boy girl teen child dies died dead death killed kill kills injured hurt ' +
    'police crash fire car home house road highway emergency warning missing found rescue rescued').split(' '),
);
const stem = (w) => w.replace(/(?:ing|ed|es|s)$/, '');
const storyWords = (title) =>
  new Set(
    normName(title)
      .split(' ')
      .filter((w) => w.length > 2 && !COMMON.has(w))
      .map(stem)
      .filter((w) => w.length > 2 && !COMMON.has(w)),
  );

/**
 * Are two news items the same story from different sites? Same kind and
 * state within two days, and either linked to the same incident or sharing
 * most of their telling words (audit 05-12-2026: six cards for one bus
 * driver killed by a rock).
 */
// Words in a headline that name a place: capitalised, not the first word,
// and not a state, a capital or a word every headline has.
const BROAD = new Set(
  ('sydney melbourne brisbane perth adelaide hobart canberra darwin nsw vic qld tas act australia australian ' +
    'victoria victorian queensland tasmania tasmanian new south wales western northern territory ' +
    'monday tuesday wednesday thursday friday saturday sunday breaking police rfs cfa ses cfs').split(' '),
);
const placeWords = (title) => {
  const head = String(title ?? '');
  // A dateline in front counts too: "Tyalgum, NSW: ...", "Balga: ...".
  const dateline = head.match(/^([A-Z][a-z]{3,}(?: [A-Z][a-z]+)?)\s*[,:]/)?.[1] ?? '';
  return new Set(
    [...dateline.split(/\s+/), ...head.split(/\s+/).slice(1)]
      .filter((w) => /^[A-Z][a-z]{3,}/.test(w))
      .map((w) => stem(normName(w)))
      .filter((w) => w.length > 3 && !BROAD.has(w) && !COMMON.has(w)),
  );
};
// A crash and the rescue at that crash are one story ("Rescue underway after
// car drives off cliff", "Family car crashes down embankment").
const storyKind = (k) => (k === 'rescue' ? 'crash' : k);

export function sameStory(a, b) {
  if (storyKind(a.kind) !== storyKind(b.kind) || a.region !== b.region) return false;
  if (Math.abs(Date.parse(a.published) - Date.parse(b.published)) > 2 * 86_400_000) return false;
  if (a.incident && b.incident) return a.incident === b.incident;
  const x = storyWords(a.title);
  const y = storyWords(b.title);
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  if (shared >= 3 && shared / Math.min(x.size, y.size) >= 0.5) return true;
  // Same named place and one more telling word: six cards for one car off a
  // cliff in the Blue Mountains, two for one crash at Yanchep (08-12-2026).
  const px = placeWords(a.title);
  const py = placeWords(b.title);
  let place = 0;
  for (const w of px) if (py.has(w)) place++;
  return place >= 1 && shared >= 2;
}

/**
 * Newest first in, newest first out, one card per story: the newest
 * telling, with the incident and image of an older one when it has none.
 */
export function oneCardPerStory(items, same = sameStory) {
  const kept = [];
  for (const it of items) {
    const home = kept.find((k) => k.all.some((o) => same(o, it)));
    if (!home) kept.push({ card: { ...it }, all: [it] });
    else {
      home.all.push(it);
      home.card.incident ??= it.incident ?? null;
      home.card.image ??= it.image ?? null;
    }
  }
  return kept.map(({ card, all }) => (all.length > 1 ? { ...card, alsoIn: all.length - 1 } : card));
}

export const mediaNewsOn = (env = process.env) =>
  !/^(off|false|0)$/i.test(env.MEDIA_NEWS ?? '');

export class MediaNews {
  constructor(db, { index = places(), env = process.env, fetchImpl = fetch } = {}) {
    this.db = db;
    this.index = index;
    this.fetch = fetchImpl;
    const skip = new Set(
      String(env.MEDIA_NEWS_SKIP ?? '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    );
    this.feeds = FEEDS.filter((f) => !skip.has(f.key));
    this.cache = null;
    db.exec(`CREATE TABLE IF NOT EXISTS media_news(
        id TEXT PRIMARY KEY, source TEXT NOT NULL, url TEXT NOT NULL,
        title TEXT NOT NULL, title_key TEXT NOT NULL, summary TEXT, image TEXT,
        published TEXT NOT NULL, kind TEXT NOT NULL, region TEXT,
        place TEXT, place_name TEXT, lat REAL, lon REAL,
        incident TEXT, first_seen TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS media_news_published ON media_news(published);
      CREATE INDEX IF NOT EXISTS media_news_title ON media_news(title_key, published);`);
    this.q = {
      has: db.prepare('SELECT 1 FROM media_news WHERE id=?'),
      twin: db.prepare(
        'SELECT 1 FROM media_news WHERE title_key=? AND published>=? AND id<>?',
      ),
      insert: db.prepare(
        `INSERT OR IGNORE INTO media_news VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ),
      update: db.prepare(
        'UPDATE media_news SET title=?, summary=?, image=? WHERE id=?',
      ),
      unlinked: db.prepare(
        `SELECT * FROM media_news WHERE place IS NOT NULL
           AND region IS NOT NULL AND published>=? ORDER BY published DESC LIMIT 200`,
      ),
      link: db.prepare('UPDATE media_news SET incident=? WHERE id=?'),
      prune: db.prepare('DELETE FROM media_news WHERE published<?'),
      latest: db.prepare(
        `SELECT n.*, h.title AS h_title, h.status AS h_status, h.level AS h_level,
                h.category AS h_category, h.location AS h_location, h.listed AS h_listed,
                h.kind AS h_kind
           FROM media_news n LEFT JOIN history h ON h.id = n.incident
          WHERE n.published>=? ORDER BY n.published DESC LIMIT ?`,
      ),
      candidates: db.prepare(
        `SELECT id, region, kind, category, title, location, place, lat, lon,
                max_level, action, private, created, first_seen, last_seen
           FROM history WHERE region=? AND last_seen>=? AND first_seen<=?`,
      ),
    };
  }

  /** One feed's emergency items, located. Throws when the feed fails. */
  async read(feed) {
    const res = await this.fetch(feed.url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw Error(`${feed.key} ${res.status}`);
    const out = [];
    for (const item of parseRss(await res.text())) {
      const kind = classify(item);
      if (!kind) continue;
      const where = locate(item, feed.region, this.index);
      // A national feed without a state or place: we cannot tell it is here.
      if (!where.region) continue;
      out.push({ ...item, kind, ...where, source: feed.source });
    }
    return out;
  }

  /** Read every feed, store what is new, link incidents. Never throws. */
  async refresh(now = Date.now()) {
    const results = await Promise.allSettled(this.feeds.map((f) => this.read(f)));
    const failed = [];
    let added = 0;
    const iso = new Date(now).toISOString();
    results.forEach((r, k) => {
      if (r.status === 'rejected') {
        failed.push(`${this.feeds[k].key}: ${String(r.reason).slice(0, 60)}`);
        return;
      }
      for (const item of r.value) {
        const at = Date.parse(item.published);
        if (at < now - KEEP_MS || at > now + 3_600_000) continue;
        const id = idOf(item.url);
        if (this.q.has.get(id)) {
          this.q.update.run(item.title, item.summary || null, item.image, id);
          continue;
        }
        // The same story from a sister site (PerthNow and The West).
        const key = titleKey(item.title);
        const since = new Date(at - 86_400_000).toISOString();
        if (this.q.twin.get(key, since, id)) continue;
        this.q.insert.run(
          id, item.source, item.url, item.title, key, item.summary || null,
          item.image, item.published, item.kind, item.region,
          item.place?.slug ?? null, item.place?.name ?? null,
          item.place?.lat ?? null, item.place?.lon ?? null, null, iso,
        );
        added++;
      }
    });
    const linked = this.link(now);
    this.q.prune.run(new Date(now - KEEP_MS).toISOString());
    this.cache = null;
    return { added, linked, failed };
  }

  /** Pick (again) the incident for every recent item. */
  link(now = Date.now()) {
    let linked = 0;
    // Only the last three days: an older item gets no incident any more.
    const rows = this.q.unlinked.all(new Date(now - 3 * 86_400_000).toISOString());
    const byRegion = new Map();
    for (const n of rows) {
      const at = Date.parse(n.published);
      if (!byRegion.has(n.region))
        byRegion.set(
          n.region,
          this.q.candidates.all(
            n.region,
            new Date(now - 6 * 86_400_000).toISOString(),
            new Date(now + LINK_AFTER_MS).toISOString(),
          ),
        );
      const hit = pickIncident(
        {
          kind: n.kind,
          title: n.title,
          published: n.published,
          place: { slug: n.place, lat: n.lat, lon: n.lon },
        },
        byRegion.get(n.region).filter(
          (r) => Date.parse(r.created || r.first_seen) <= at + LINK_AFTER_MS,
        ),
      );
      // Every round again, also for items that have one: a stricter rule
      // takes a wrong incident away again (05-12-2026).
      if ((hit?.id ?? null) !== (n.incident ?? null)) {
        this.q.link.run(hit?.id ?? null, n.id);
        if (hit) linked++;
      }
    }
    return linked;
  }

  /** The news for the app, newest first. Cached for a minute. */
  list(now = Date.now()) {
    if (this.cache && now - this.cache.at < 60_000) return this.cache.body;
    const rows = this.q.latest.all(new Date(now - KEEP_MS).toISOString(), 300);
    const items = rows.filter((n) => wanted(n.kind, n.title, n.summary)).map((n) => ({
      id: n.id,
      title: n.title,
      summary: n.summary,
      source: n.source,
      url: n.url,
      image: n.image,
      published: n.published,
      kind: n.kind,
      region: n.region,
      place: n.place_name,
      lat: n.lat,
      lon: n.lon,
      incident:
        n.incident && n.h_title
          ? {
              id: n.incident,
              title: n.h_title,
              status: n.h_status,
              level: n.h_level,
              category: n.h_category,
              location: n.h_location,
              kind: n.h_kind,
              listed: n.h_listed === 1,
            }
          : null,
    }));
    const body = {
      items: oneCardPerStory(items, (a, b) =>
        sameStory({ ...a, incident: a.incident?.id }, { ...b, incident: b.incident?.id }),
      ),
      sources: [...new Set(this.feeds.map((f) => f.source))],
      updated: new Date(now).toISOString(),
    };
    this.cache = { at: now, body };
    return body;
  }
}
