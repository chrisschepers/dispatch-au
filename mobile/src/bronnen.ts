/**
 * De officiële bronnen van de app, op één plek. Instellingen toont ze als
 * lijst met link, het meldingscherm noemt per incident de bron en het domein.
 *
 * Google Play keurde de app op 26-10-2026 af onder "Misleading Claims":
 * "Missing Source Link for Government Information". Wie overheidsinformatie
 * toont, moet de oorspronkelijke bron noemen met een werkende link naar het
 * overheidsdomein, en duidelijk maken dat de app geen overheid is. De
 * licenties (CC BY) vragen daarnaast een naamsvermelding. Die teksten staan
 * letterlijk zo in backend/source-config.mjs.
 */
import { regions, type Region, type Credit } from './feed-model.ts';

export type BronRegio = Exclude<Region, 'au'>;

export interface Bron {
  regio: BronRegio;
  /** Wie de gegevens publiceert, bijvoorbeeld "VicEmergency". */
  naam: string;
  staat: string;
  /** De officiële pagina met de incidenten en waarschuwingen. */
  url: string;
  /** Wat we in beeld zetten, bijvoorbeeld "emergency.vic.gov.au". */
  domein: string;
  /** Naamsvermelding zoals de licentie van de bron die vraagt. */
  vermelding: string;
  licentieUrl: string;
}

const STAAT: Record<BronRegio, string> = {
  vic: 'Victoria',
  nsw: 'New South Wales',
  qld: 'Queensland',
  sa: 'South Australia',
  act: 'Australian Capital Territory',
  wa: 'Western Australia',
  tas: 'Tasmania',
};

const VERMELDING: Record<BronRegio, string> = {
  vic: 'Data © State of Victoria, Australia. Source: VicEmergency. Licensed under CC BY 3.0 AU.',
  nsw: '© State of New South Wales (NSW Rural Fire Service). For current information go to www.rfs.nsw.gov.au.',
  qld: '© State of Queensland (Queensland Fire Department), CC BY 4.0. Adapted for display.',
  sa: 'The Government of South Australia, CFS Current Incidents, https://www.cfs.sa.gov.au/warnings-restrictions/warnings/rss-feeds/. CC BY 4.0.',
  act: 'Data © ACT Emergency Services Agency, licensed under CC BY 4.0. Adapted for display.',
  wa: 'Supplied by EmergencyWA. © Government of Western Australia (Department of Fire and Emergency Services). For current information go to www.emergency.wa.gov.au.',
  // De verplichte disclaimer uit de TFS-voorwaarden (fire.tas.gov.au, RSS Feeds).
  tas: "Tasmania Fire Service / TasALERT, CC BY 4.0. This information is extracted from the Tasmania Fire Service's Fire Incident Response Management (FIRM) system. This information is not necessarily 'real time' information, but is provided as a general indication of current activity. During outages of the TFS Website members of the public should refer to their ABC Local Radio for bushfire information and updates.",
};

// De licentie- of bronvermeldingspagina per bron. Victoria eist een link
// naar die pagina bij elke herpublicatie.
const LICENTIE: Record<BronRegio, string> = {
  vic: 'https://www.emv.vic.gov.au/responsibilities/victorias-warning-system/emergency-data',
  nsw: 'https://www.rfs.nsw.gov.au/news-and-media/stay-up-to-date/feeds',
  qld: 'https://www.data.qld.gov.au/dataset/queensland-fire-and-rescue-current-bushfire-incidents',
  sa: 'https://www.cfs.sa.gov.au/home/copyright/',
  act: 'https://data.esa.act.gov.au/be-emergency-ready/warnings-alerts',
  wa: 'https://catalogue.data.wa.gov.au/dataset/dfes-emergencywa-incident-points-dfes-066',
  tas: 'https://www.fire.tas.gov.au/Show?pageId=xmlFeedsHome',
};

/** "https://www.rfs.nsw.gov.au/fire-information/…" → "rfs.nsw.gov.au". */
export function domeinVan(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
}

// Zelfde volgorde als in de winkeltekst en op de website.
export const BRONNEN: Bron[] = (
  ['vic', 'nsw', 'qld', 'sa', 'act'] as const
).map((regio) => ({
  regio,
  naam: regions[regio].source,
  staat: STAAT[regio],
  url: regions[regio].adviceUrl,
  domein: domeinVan(regions[regio].adviceUrl),
  vermelding: VERMELDING[regio],
  licentieUrl: LICENTIE[regio],
}));

/** De bron van een melding, op de regio uit het id ("vic:…"). */
export function bronVan(regio: string | null | undefined): Bron | null {
  return BRONNEN.find((b) => b.regio === regio) ?? (regio === 'wa' || regio === 'tas' ? extraBron(regio) : null);
}

/** Western Australia staat niet in de vaste lijst: de bron is er pas als de backend hem aanzet. */
function extraBron(regio: BronRegio): Bron {
  return {
    regio, naam: regions[regio].source, staat: STAAT[regio], url: regions[regio].adviceUrl,
    domein: domeinVan(regions[regio].adviceUrl), vermelding: VERMELDING[regio], licentieUrl: LICENTIE[regio],
  };
}

/**
 * De bronnen die de feed noemt en die niet in de vaste lijst staan (verkeer,
 * extra waarschuwingen, Western Australia). Instellingen toont ze erbij,
 * zodat elke bron die in de app te zien is ook met link genoemd wordt.
 */
export function extraBronnen(credits: Credit[] | undefined): Array<Omit<Bron, 'regio'> & { sleutel: string }> {
  const vast = new Set(BRONNEN.map((b) => b.naam));
  const gezien = new Set<string>();
  const uit: Array<Omit<Bron, 'regio'> & { sleutel: string }> = [];
  for (const c of credits ?? []) {
    if (vast.has(c.name) || gezien.has(c.name)) continue;
    gezien.add(c.name);
    const staat = STAAT[c.sourceFeed.split('-')[0] as BronRegio] ?? 'Australia';
    // A whole state of its own (wa, tas): the full credit the licence asks
    // for, kept in the app (the TFS disclaimer is longer than a feed credit).
    const eigen = (VERMELDING as Record<string, string>)[c.sourceFeed];
    uit.push({
      sleutel: c.sourceFeed, naam: c.name, staat, url: c.adviceUrl, domein: domeinVan(c.adviceUrl),
      vermelding: eigen ?? c.attribution, licentieUrl: c.licenseUrl,
    });
  }
  return uit;
}
