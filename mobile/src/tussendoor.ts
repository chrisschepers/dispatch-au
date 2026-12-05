/**
 * Full-screen ad (interstitial) in the free version, 05-12-2026 (keuze Chris:
 * "eventueel kan er wel schepje boven op qua intensiteit, schermvullende
 * advertenties"). When it may come is in reclameRegels.ts (magTussendoor):
 * only on going back from an ordinary incident, never after a warning or an
 * alert, never in the first session, at most once per 5 minutes and 3 a day.
 *
 * - One ad is loaded ahead (TussendoorKlaarzetten in App.tsx, once consent
 *   is there), so it shows at once at the break instead of seconds later.
 *   A loaded ad expires after an hour (Google); older than VERVAL_MS it is
 *   reloaded instead of shown.
 * - Premium or no consent: nothing loaded, and a loaded one is dropped.
 * - Fails soft like the banners: no module, no ad, an error: nothing.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { InterstitialAd } from 'react-native-google-mobile-ads';
import { laadAds, tussendoorEenheid, useReclame } from './advertenties';
import { magTussendoor, bewaarGetoond } from './reclameRegels';
import { aantalOpeningen } from './recensie';
import { laatsteAlertOpen, navRef } from './meldingOpenen';

const SLEUTEL = 'tussendoor_v1';
/** Google keeps a loaded interstitial for an hour; a margin before that. */
const VERVAL_MS = 50 * 60_000;

let actief = false;
let gepersonaliseerd = false;
let advertentie: InterstitialAd | null = null;
let geladenOp = 0;
let ontkoppel: Array<() => void> = [];

function vergeet() {
  for (const weg of ontkoppel) weg();
  ontkoppel = [];
  advertentie = null;
  geladenOp = 0;
}

/** Load one ahead, unless one is loading or a fresh one is ready. */
export function houdTussendoorKlaar(): void {
  if (!actief) return;
  if (advertentie && (geladenOp === 0 || Date.now() - geladenOp < VERVAL_MS)) return;
  const m = laadAds();
  const eenheid = tussendoorEenheid();
  if (!m || !eenheid) return;
  vergeet();
  try {
    const ad = m.InterstitialAd.createForAdRequest(eenheid, {
      // Personalised only with consent and, on iPhone, "Allow" for tracking.
      requestNonPersonalizedAdsOnly: !gepersonaliseerd,
    });
    advertentie = ad;
    ontkoppel = [
      ad.addAdEventListener(m.AdEventType.LOADED, () => {
        if (advertentie === ad) geladenOp = Date.now();
      }),
      // No ad now: try again at the next incident (DetailScreen calls this).
      ad.addAdEventListener(m.AdEventType.ERROR, () => {
        if (advertentie === ad) vergeet();
      }),
      // Shown and closed: the next one for later.
      ad.addAdEventListener(m.AdEventType.CLOSED, () => {
        if (advertentie === ad) vergeet();
        houdTussendoorKlaar();
      }),
    ];
    ad.load();
  } catch {
    vergeet();
  }
}

async function leesGetoond(): Promise<number[]> {
  try {
    const v = await AsyncStorage.getItem(SLEUTEL);
    const lijst = v ? JSON.parse(v) : [];
    return Array.isArray(lijst) ? lijst.filter((t): t is number => typeof t === 'number') : [];
  } catch {
    return [];
  }
}

/**
 * Called just after someone went back from an incident (DetailScreen).
 * Shows the loaded ad if the rules allow it; true when it was shown.
 */
export async function misschienTussendoor(melding: {
  niveau: number;
  vanAlert: boolean;
  premium: boolean;
}): Promise<boolean> {
  if (!actief || melding.premium) return false;
  const ad = advertentie;
  if (!ad || geladenOp === 0) { houdTussendoorKlaar(); return false; }
  if (Date.now() - geladenOp >= VERVAL_MS) { vergeet(); houdTussendoorKlaar(); return false; }
  // Not when the app went to the background, and not when another incident
  // is already open again (quick tap after going back).
  if (AppState.currentState !== 'active') return false;
  if (navRef.isReady() && navRef.getCurrentRoute()?.name === 'Detail') return false;
  const nu = Date.now();
  const [getoond, openingen] = await Promise.all([leesGetoond(), aantalOpeningen()]);
  if (!magTussendoor({
    nu, openingen, niveau: melding.niveau, vanAlert: melding.vanAlert,
    laatsteAlert: laatsteAlertOpen(), getoond,
  })) return false;
  if (advertentie !== ad || !actief) return false;
  try {
    await ad.show();
  } catch {
    vergeet();
    return false;
  }
  AsyncStorage.setItem(SLEUTEL, JSON.stringify(bewaarGetoond(getoond, nu))).catch(() => {});
  return true;
}

/**
 * Once in the app (App.tsx, inside PremiumPoort): follows Premium and the
 * consent, and keeps one full-screen ad ready while ads may show.
 */
export function TussendoorKlaarzetten(): null {
  const { tonen, gepersonaliseerd: pers } = useReclame();
  useEffect(() => {
    if (!tonen) { actief = false; vergeet(); return; }
    if (pers !== gepersonaliseerd) vergeet();
    actief = true;
    gepersonaliseerd = pers;
    houdTussendoorKlaar();
  }, [tonen, pers]);
  return null;
}
