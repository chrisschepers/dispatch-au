/**
 * The News tab (05-12-2026, wens Chris): emergency news from Australian news
 * sites, with the incident from our own feeds under it when the backend is
 * certain enough (backend/media-news.mjs).
 *
 * We show what the site's own feed gives: headline, source, time, a short
 * text and its picture. A tap opens the article at the source; we never
 * show the article itself.
 *
 * Premium (05-12, keuze Chris): the newest three stories are free, the rest
 * of the list is part of Premium (leesbaar).
 *
 * Free of react-native so the tests can run it (tests/nieuws.test.mjs).
 */

export interface NieuwsIncident {
  id: string;
  title: string;
  status: string | null;
  level: string | null;
  location: string | null;
  /** Still on the agency's list. */
  listed: boolean;
}

export interface NieuwsItem {
  id: string;
  title: string;
  summary: string | null;
  source: string;
  url: string;
  image: string | null;
  published: string;
  /** 'fire', 'flood', 'storm', 'crash', 'rescue' or 'other'. */
  kind: string;
  /** State key: nsw, vic, qld, wa, sa, tas, act, nt. */
  region: string | null;
  place: string | null;
  incident: NieuwsIncident | null;
}

export interface Nieuws {
  items: NieuwsItem[];
  sources: string[];
  /** The state the user is in, when the backend could tell. */
  region: string | null;
}

const STATEN: Record<string, { kort: string; naam: string }> = {
  nsw: { kort: 'NSW', naam: 'New South Wales' },
  vic: { kort: 'VIC', naam: 'Victoria' },
  qld: { kort: 'QLD', naam: 'Queensland' },
  wa: { kort: 'WA', naam: 'Western Australia' },
  sa: { kort: 'SA', naam: 'South Australia' },
  tas: { kort: 'TAS', naam: 'Tasmania' },
  act: { kort: 'ACT', naam: 'the ACT' },
  nt: { kort: 'NT', naam: 'the Northern Territory' },
};

/** "New South Wales", or null for an unknown key. */
export function staatNaam(region: string | null | undefined): string | null {
  return (region && STATEN[region]?.naam) || null;
}

/** "NSW", or null for an unknown key. */
export function staatKort(region: string | null | undefined): string | null {
  return (region && STATEN[region]?.kort) || null;
}

const tekst = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const https = (v: unknown): string | null =>
  typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v) ? v : null;

/**
 * The backend's answer, checked: an item without a headline, source, time or
 * a https link is left out, and a picture only counts as a https address.
 * Anything unexpected gives an empty list instead of a broken screen.
 */
export function leesNieuws(json: unknown): Nieuws {
  const j = (json ?? {}) as { items?: unknown; sources?: unknown; region?: unknown };
  const items: NieuwsItem[] = [];
  for (const r of Array.isArray(j.items) ? j.items : []) {
    const x = (r ?? {}) as Record<string, unknown>;
    const id = tekst(x.id, 40);
    const title = tekst(x.title, 240);
    const source = tekst(x.source, 60);
    const url = https(x.url);
    const published = tekst(x.published, 40);
    if (!id || !title || !source || !url || !published || Number.isNaN(Date.parse(published))) continue;
    const inc = (x.incident ?? null) as Record<string, unknown> | null;
    const incId = inc ? tekst(inc.id, 120) : null;
    const incTitle = inc ? tekst(inc.title, 160) : null;
    const region = tekst(x.region, 3);
    items.push({
      id, title, source, url, published,
      summary: tekst(x.summary, 260),
      image: https(x.image),
      kind: tekst(x.kind, 12) ?? 'other',
      region: region && STATEN[region] ? region : null,
      place: tekst(x.place, 60),
      incident: inc && incId && incTitle
        ? {
          id: incId, title: incTitle,
          status: tekst(inc.status, 80), level: tekst(inc.level, 40),
          location: tekst(inc.location, 120), listed: inc.listed === true,
        }
        : null,
    });
  }
  const region = tekst(j.region, 3);
  return {
    items,
    sources: (Array.isArray(j.sources) ? j.sources : [])
      .map((s) => tekst(s, 60)).filter((s): s is string => !!s),
    region: region && STATEN[region] ? region : null,
  };
}

export type NieuwsDeel = 'staat' | 'land';

/**
 * What the list shows. 'staat' = only the user's state; is there nothing
 * from that state, then all of Australia with a line that says so.
 */
export function kiesLijst(
  nieuws: Nieuws,
  deel: NieuwsDeel,
): { items: NieuwsItem[]; uitleg: string | null } {
  if (deel === 'land' || !nieuws.region) return { items: nieuws.items, uitleg: null };
  const eigen = nieuws.items.filter((n) => n.region === nieuws.region);
  if (eigen.length) return { items: eigen, uitleg: null };
  return {
    items: nieuws.items,
    uitleg: `No emergency news from ${staatNaam(nieuws.region)} in the last three weeks. This is the latest from all of Australia.`,
  };
}

/** Without Premium the list shows this many stories (05-12, keuze Chris). */
export const GRATIS_BERICHTEN = 3;

/**
 * What someone may read: everything with Premium, otherwise the newest
 * GRATIS_BERICHTEN of the list they are looking at. `opSlot` is how many
 * more there are behind Premium.
 */
export function leesbaar<T>(items: readonly T[], premium: boolean): { items: T[]; opSlot: number } {
  if (premium || items.length <= GRATIS_BERICHTEN) return { items: [...items], opSlot: 0 };
  return { items: items.slice(0, GRATIS_BERICHTEN), opSlot: items.length - GRATIS_BERICHTEN };
}

/** "12 more stories with Premium" / "1 more story with Premium". */
export function slotTitel(opSlot: number): string {
  return `${opSlot} more ${opSlot === 1 ? 'story' : 'stories'} with Premium`;
}

/** "just now", "12 min ago", "3 h ago", "yesterday", "4 days ago". */
export function geleden(iso: string, nu: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((nu - t) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const uur = Math.round(min / 60);
  if (uur < 24) return `${uur} h ago`;
  const dagen = Math.round(uur / 24);
  return dagen === 1 ? 'yesterday' : `${dagen} days ago`;
}

/** "Triabunna, TAS · 2 h ago": place and state when known, then the age. */
export function metaRegel(n: Pick<NieuwsItem, 'place' | 'region' | 'published'>, nu: number): string {
  const kort = staatKort(n.region);
  const waar = n.place ? (kort ? `${n.place}, ${kort}` : n.place) : staatNaam(n.region)?.replace(/^the /, '');
  return [waar, geleden(n.published, nu)].filter(Boolean).join(' · ');
}

/** "News from ABC News, 7NEWS and Pulse Tasmania. A tap opens the article at the source." */
export function bronnenTekst(sources: readonly string[]): string {
  if (!sources.length) return '';
  const lijst = sources.length === 1
    ? sources[0]
    : `${sources.slice(0, -1).join(', ')} and ${sources[sources.length - 1]}`;
  return `News from ${lijst}. A tap opens the article at the source.`;
}

/** The address for the request: only one decimal (about 10 km), enough for the state. */
export function nieuwsPad(plek: { lat: number; lon: number } | null): string {
  if (!plek) return '/v1/news';
  return `/v1/news?lat=${plek.lat.toFixed(1)}&lon=${plek.lon.toFixed(1)}`;
}
