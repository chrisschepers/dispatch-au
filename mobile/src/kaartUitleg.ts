/**
 * Of het uitlegkaartje op de kaart open staat (13-12, idee Chris: een
 * kaart-tutorial). Het opent vanzelf de eerste keer dat iemand de kaart
 * bekijkt, en daarna alleen nog via "How the map works" in het blad
 * Kaartlagen.
 *
 * "Gezien" wordt pas bewaard als iemand het kaartje sluit: wie de app
 * wegveegt terwijl het er staat, krijgt het de volgende keer opnieuw.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SLEUTEL = 'kaart_uitleg_v1';

let open = false;
const luisteraars = new Set<() => void>();

function zet(v: boolean) {
  if (open === v) return;
  open = v;
  luisteraars.forEach((f) => f());
}

function abonneer(f: () => void) {
  luisteraars.add(f);
  return () => { luisteraars.delete(f); };
}

export function useKaartUitleg(): boolean {
  return useSyncExternalStore(abonneer, () => open);
}

/** De eerste keer op de kaart: open het kaartje, tenzij het al eens gesloten is. */
export async function toonUitlegEersteKeer(): Promise<void> {
  try {
    if (await AsyncStorage.getItem(SLEUTEL)) return;
  } catch {
    // Zonder opslag weten we het niet; dan liever geen kaartje dan elke keer.
    return;
  }
  zet(true);
}

/** Op verzoek, vanuit het blad Kaartlagen. */
export function toonUitleg() {
  zet(true);
}

export function sluitUitleg() {
  zet(false);
  AsyncStorage.setItem(SLEUTEL, '1').catch(() => {});
}
