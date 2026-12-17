/**
 * When Firebase Analytics (src/meting.ts) may measure, free of React and
 * native modules so the tests can run it (tests/meting.test.mjs).
 *
 * The trade-off (15-12-2026): Google Ads needs first_open from as many new
 * users as possible, also from the ones who start a trial on the very first
 * Premium screen. Those never reach the ad consent step (src/advertenties.ts
 * only asks people who get ads). So:
 * - Outside Europe (the app is for Australia) measuring starts at launch.
 *   Google's consent mode does not require a prior yes there, and the
 *   privacy policy describes it. Apple's tracking question still decides
 *   about the advertising ID: without "Allow" iOS hands Firebase no IDFA, and
 *   Google Ads attributes through SKAdNetwork and modelling instead.
 * - Europe (GDPR, also the UK and Switzerland) by the phone's region: nothing
 *   until Google's consent message has been answered, and then only with a
 *   yes to personalised ads. Someone with Premium in Europe is never asked,
 *   so is never measured.
 */

/** Regions where Google's EU user consent policy applies (EEA, UK, CH). */
const EUROPA = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU',
  'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES',
  'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
]);

/** "en-AU", "en_AU", "nl-NL@rg=nlzzzz" → "AU" / "NL"; unknown → null. */
export function regioVan(locale: string | null | undefined): string | null {
  const m = /^[a-z]{2,3}(?:[-_][A-Za-z]{4})?[-_]([A-Z]{2})\b/.exec(locale ?? '');
  return m ? m[1] : null;
}

/** Europe by region; an unknown region counts as Europe (wait for consent). */
export function inEuropa(regio: string | null): boolean {
  return regio === null || EUROPA.has(regio);
}

export interface MeetStand {
  /** Firebase Analytics collects at all. */
  aan: boolean;
  /** Google consent mode: analytics_storage, ad_storage, ad_user_data, ad_personalization. */
  toestemming: boolean;
}

/** At launch, before any consent step. */
export function meetBijStart(regio: string | null): MeetStand {
  return inEuropa(regio) ? { aan: false, toestemming: false } : { aan: true, toestemming: true };
}

/**
 * After Google's consent message (advertenties.ts). gdpr null = unknown
 * (no consent info): then the start decision stays.
 */
export function meetNaToestemming(
  regio: string | null,
  s: { gdpr: boolean | null; eersteKeuze: boolean | null },
): MeetStand {
  if (s.gdpr === true) {
    return s.eersteKeuze === true ? { aan: true, toestemming: true } : { aan: false, toestemming: false };
  }
  if (s.gdpr === false) return { aan: true, toestemming: true };
  return meetBijStart(regio);
}

/**
 * Which event a purchase is for Google Ads: a free trial or a paid start.
 * RevenueCat's periodType of the entitlement: 'TRIAL' | 'INTRO' | 'NORMAL'.
 */
export function aankoopEvent(periodType: string | null | undefined): 'start_trial' | 'subscribe' | 'purchase_unknown' {
  if (!['TRIAL','INTRO','NORMAL'].includes(periodType ?? '')) return 'purchase_unknown';
  return periodType === 'TRIAL' ? 'start_trial' : 'subscribe';
}
