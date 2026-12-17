/**
 * "Missing something?": wanneer het kaartje in Nearby staat (wensRegels.ts)
 * en wat er bewaard wordt. Alleen het moment van de laatste vraag, lokaal.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { openingStand } from './recensie';
import { magWensVragen, type WensStand } from './wensRegels';
import { stuurIdee } from './api';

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

/** Weggetikt of verstuurd: de komende 90 dagen niet meer. */
export function wensGevraagd(nu = Date.now()): void {
  AsyncStorage.setItem(SLEUTEL, JSON.stringify({ gevraagd: nu })).catch(() => {});
}

/** Versturen met versie en platform erbij. Gooit bij een fout. */
export async function verstuurWens(tekst: string): Promise<void> {
  let versie = '';
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const A = require('expo-application');
    versie = `${A.nativeApplicationVersion ?? ''} (${A.nativeBuildVersion ?? ''})`;
  } catch { /* zonder versie */ }
  await stuurIdee(tekst.trim(), versie, Platform.OS);
}
