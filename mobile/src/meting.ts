/**
 * Firebase Analytics on iPhone (15-12-2026, keuze Chris): lets Google Ads
 * see which ad led to an install (first_open, logged by Firebase itself) and
 * to a trial or purchase (start_trial / subscribe below), so an iPhone
 * campaign there can steer on them. Android stays without it
 * (react-native.config.js): Google Play reports installs to Google Ads itself.
 *
 * When it may measure is in meetRegels.ts. firebase.json keeps collection
 * off at launch; nothing is sent before startMeting has decided.
 *
 * Collects no personal data of our own: no account, e-mail or location goes
 * in. Firebase adds its own app instance ID, the IDFV, the IDFA only after
 * "Allow" in Apple's tracking question, and coarse device and app details.
 *
 * Fails soft like the ads: no native module (Expo Go, Android) or an error
 * means no measuring, never a broken screen.
 */
import { NativeModules, Platform } from 'react-native';
import { aankoopEvent, meetBijStart, meetNaToestemming, regioVan, type MeetStand } from './meetRegels';

type FA = typeof import('@react-native-firebase/analytics');

let fa: FA | null | undefined;

function laad(): FA | null {
  if (fa !== undefined) return fa;
  if (Platform.OS !== 'ios') return (fa = null);
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    fa = require('@react-native-firebase/analytics') as FA;
  } catch {
    fa = null;
  }
  return fa;
}

/** The phone's region (Settings → General → Language & Region). */
function regio(): string | null {
  const s = (NativeModules.SettingsManager as { settings?: { AppleLocale?: string } } | undefined)?.settings;
  const r = regioVan(s?.AppleLocale);
  if (r) return r;
  try {
    return regioVan(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return null;
  }
}

let meten = false;
async function zet(stand: MeetStand): Promise<void> {
  meten = false;
  const m = laad();
  if (!m) return;
  try {
    const a = m.getAnalytics();
    const t = stand.toestemming;
    // Consent first, so the first event already carries it.
    await m.setConsent(a, { analytics_storage: t, ad_storage: t, ad_user_data: t, ad_personalization: t });
    await m.setAnalyticsCollectionEnabled(a, stand.aan);
    meten = stand.aan;
  } catch { /* measuring must never touch the app */ }
}

let gestart = false;

/** At app launch: outside Europe measuring starts right away (meetRegels.ts). */
export function startMeting(): void {
  if (gestart) return;
  gestart = true;
  void zet(meetBijStart(regio()));
}

/** After Google's consent message (advertenties.ts zorgVoorToestemming). */
export function meetNaConsent(s: { gdpr: boolean | null; eersteKeuze: boolean | null }): void {
  void zet(meetNaToestemming(regio(), s));
}

/**
 * A purchase went through: a trial or a paid start, for Google Ads.
 * `periodType` from RevenueCat's active entitlement. Firebase also logs
 * in_app_purchase with the amount on its own; this is the event to steer on.
 */
type Bron = import('./premium').PremiumReden;
type Muur = 'native' | 'rc' | 'app';
type Stap = ReturnType<typeof aankoopEvent> | 'paywall_view' | 'paywall_close'
  | 'purchase_started' | 'purchase_failed' | 'purchase_cancelled' | 'purchase_pending'
  | 'restore_started' | 'restore_success' | 'restore_unconfirmed' | 'paywall_fallback'
  | 'paywall_request' | 'premium_use' | 'product_retry';

export function meetStap(stap: Stap, bron: Bron, muur: Muur, aanbod?: string): void {
  const m = laad();
  if (!m || !meten) return;
  try {
    void Promise.resolve(m.logEvent(m.getAnalytics(), stap, {
      paywall_source: bron, wall: muur, offer_id: aanbod?.slice(0, 90) || 'default',
    })).catch(() => {});
  } catch { /* Analytics never blocks purchases. */ }
}

export function meetAankoop(periodType: string | null | undefined, bron: Bron, muur: Muur, aanbod?: string): void {
  meetStap(aankoopEvent(periodType), bron, muur, aanbod);
}
