/**
 * RevenueCat for the yearly subscription (iOS). Fails soft: without a key,
 * without the native module or with the store down, the app simply runs
 * without a paywall. A broken payment module must never block alerts.
 */
import { Platform } from 'react-native';
import { ENTITLEMENT, rcUitkomst, type RcUitkomst } from './abonnementRegels';
import type { PremiumReden } from './premium';
import { meetAankoop, meetStap } from './meting';

/**
 * Public RevenueCat SDK key of the Emergencies Near Me project (Project →
 * API keys). Empty = no purchases and no paywall. Public keys belong in the
 * app; the secret key stays at RevenueCat.
 */
export const RC_SLEUTEL = Platform.select({
  ios: 'appl_oYZfSGyMstyaSVaRZzGKTpIIrhp',
  // Google Play since 20-11-2026 (keuze Chris: gratis + Premium + reclame,
  // ook op Android). Play: premium_year, basisabonnement "jaarlijks"
  // (AUD 9,99) met aanbieding proef-3-dagen; RevenueCat: premium_year:jaarlijks
  // in het $rc_annual-pakket van het default-aanbod.
  android: 'goog_ErnPHiWYIaqXdXcqmvtYRcKmHgy',
  default: '',
}) as string;

let ingericht = false;

/** Loads the module only when used: a native module that trips must not take
 *  the whole bundle down with it. */
export function laadPurchases(): typeof import('react-native-purchases') | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('react-native-purchases');
  } catch {
    return null;
  }
}

export function kopenMogelijk(): boolean {
  return RC_SLEUTEL.length > 0;
}

export async function startAankopen(): Promise<void> {
  if (!kopenMogelijk() || ingericht) return;
  const mod = laadPurchases();
  if (!mod) return;
  try {
    mod.default.configure({ apiKey: RC_SLEUTEL });
    ingericht = true;
  } catch { /* a store error must not touch the app */ }
}

/**
 * The paywall designed in the RevenueCat dashboard. Same approach as
 * Alarmeringen P2000: change the wall without a new build, and A/B test it.
 *
 * Since 25-11 it opens on its own, not over our own wall: first the own wall
 * and then this one sliding over it looked like two paywalls (Chris). The
 * answer says what happened, so premiumPoort.tsx can fall back to the own wall
 * when this one could not be shown. A purchase reaches abonnement.tsx through
 * the CustomerInfo listener.
 *
 * Only called when the backend switch revenueCatPaywall is on (appConfig.ts,
 * 01-11-2026): with no paywall designed in the dashboard the SDK falls back to
 * its default template, which lacks Terms of Use and Privacy links (3.1.2).
 */
/**
 * The offering with the wall for the full paywall (muurRegels.ts). The normal
 * wall says the map and official warnings stay free, which is not true there.
 */
const AANBOD_VOL = 'premium_vol';

export async function toonRevenueCatPaywall(bron: PremiumReden, vol = false): Promise<RcUitkomst> {
  if (!kopenMogelijk()) return 'niet';
  await startAankopen();
  if (!ingericht) return 'niet';
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const RevenueCatUI = require('react-native-purchases-ui').default;
    const sdk = laadPurchases()?.default;
    if (!sdk) return 'niet';
    // Feature placements are opt-in. The local wall already highlights that feature.
    const specifiek = !vol && bron !== 'intro' && bron !== 'verlopen';
    const kandidaat = specifiek ? await Promise.race([
      sdk.getCurrentOfferingForPlacement('au_' + bron).catch(() => null),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 650)),
    ]) : null;
    const volAanbod = vol ? (await sdk.getOfferings()).all[AANBOD_VOL] ?? null : null;
    // Not set up (yet): the own wall, which has the right words.
    if (vol && !volAanbod) return 'niet';
    const offering = volAanbod ?? (kandidaat?.identifier.startsWith('au_' + bron + '_') ? kandidaat : null);
    const id = offering?.identifier;
    meetStap('paywall_request', bron, 'rc', id);
    const r = await RevenueCatUI.presentPaywallIfNeeded({
      requiredEntitlementIdentifier: ENTITLEMENT,
      displayCloseButton: true,
      ...(offering ? { offering } : {}),
    });
    if (rcUitkomst(r) === 'getoond') meetStap('paywall_view', bron, 'rc', id);
    if (r === 'CANCELLED') meetStap('paywall_close', bron, 'rc', id);
    if (r === 'RESTORED') meetStap('restore_success', bron, 'rc', id);
    if (r === 'PURCHASED') {
      // Trial or paid start, for Google Ads (meting.ts).
      laadPurchases()?.default.getCustomerInfo()
        .then((info) => meetAankoop(info.entitlements.active[ENTITLEMENT]?.periodType, bron, 'rc', id))
        .catch(() => meetAankoop(null, bron, 'rc', id));
    }
    return rcUitkomst(r);
  } catch {
    return 'niet';            // old build or native error: the own wall instead
  }
}

