/**
 * "Missing something?": wanneer het kaartje in Nearby staat (wensRegels.ts)
 * en wat er bewaard wordt. Alleen het moment van de laatste vraag, lokaal.
 *
 * Een idee gaat per mail naar Chris (wens Chris 17-12): zo heeft hij het
 * adres om terug te schrijven, en kan hij dan om een beoordeling vragen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { openingStand, stuurFeedback } from './recensie';
import { magWensVragen, WENS, type WensStand } from './wensRegels';

const SLEUTEL = 'wens_v1';

async function lees(): Promise<WensStand> {
  try {
    const v = await AsyncStorage.getItem(SLEUTEL);
    if (v) return JSON.parse(v) as WensStand;
  } catch { /* opnieuw beginnen */ }
  return { gevraagd: null };
}

/** Moet het kaartje er nu staan? */
export async function wensKaartTonen(nu = Date.now()): Promise<boolean> {
  return magWensVragen(await openingStand(), await lees(), nu);
}

/** Weggetikt of gemaild: de komende 90 dagen niet meer. */
export function wensGevraagd(nu = Date.now()): void {
  AsyncStorage.setItem(SLEUTEL, JSON.stringify({ gevraagd: nu })).catch(() => {});
}

/** De mailapp open met een mail aan Chris, onderwerp en begin al ingevuld. */
export function mailIdee(): Promise<void> {
  return stuurFeedback(WENS.mailOnderwerp, WENS.mailBegin);
}
