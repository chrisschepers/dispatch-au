/** Het Premium-scherm dat af en toe terugkomt; de regels staan in aanbodRegels.ts. */
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { magAanbod, type AanbodStand } from './aanbodRegels';
import { openingStand } from './recensie';
import { laatsteAlertOpen, navRef } from './meldingOpenen';

const SLEUTEL = 'aanbod_v1';

async function lees(): Promise<AanbodStand> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(SLEUTEL)) ?? 'null');
    return {
      laatst: typeof v?.laatst === 'number' ? v.laatst : null,
      keren: typeof v?.keren === 'number' ? v.keren : 0,
    };
  } catch {
    return { laatst: null, keren: 0 };
  }
}

/** Het Premium-scherm gaat open, om welke reden ook (premiumPoort.tsx). */
export async function aanbodGezien(vanzelf = false): Promise<void> {
  const s = await lees();
  await AsyncStorage.setItem(SLEUTEL, JSON.stringify({ laatst: Date.now(), keren: s.keren + (vanzelf ? 1 : 0) })).catch(() => {});
}

/** Na het teruggaan uit een incident (DetailScreen); true als het scherm kwam. */
export async function misschienAanbod(
  bij: { niveau: number; vanAlert: boolean; premium: boolean }, open: () => void,
): Promise<boolean> {
  if (bij.premium || AppState.currentState !== 'active') return false;
  if (navRef.isReady() && navRef.getCurrentRoute()?.name === 'Detail') return false;
  const [stand, opening] = await Promise.all([lees(), openingStand()]);
  if (!magAanbod({
    ...stand, nu: Date.now(), openingen: opening.keren, eersteOpening: opening.eerste,
    recensie: opening.gevraagd, niveau: bij.niveau, vanAlert: bij.vanAlert, laatsteAlert: laatsteAlertOpen(),
  })) return false;
  await aanbodGezien(true);
  open();
  return true;
}
