/**
 * Ophalen van de afgesloten wegen (wegData.ts). De kaartlaag haalt alles op
 * zolang de kaart in beeld is met de laag aan, elke vijf minuten (zo vaak
 * leest de backend de bronnen). Een melding vraagt alleen de wegen in haar
 * buurt. Mislukt het, dan blijft het vorige beeld staan of is er niets:
 * nooit een foutmelding.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { API_BASE } from './api';
import { parseWegen, type Weg } from './wegData';

const ELK_MS = 5 * 60_000;

let wegen: Weg[] | null = null;
let opgehaald = 0;
let bezig = false;
const luisteraars = new Set<() => void>();

async function haal(): Promise<void> {
  if (bezig || Date.now() - opgehaald < 60_000) return;
  if (!/^https:\/\//.test(API_BASE)) return;
  bezig = true;
  try {
    const res = await fetch(`${API_BASE}/v1/roads`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    wegen = parseWegen(await res.json());
    opgehaald = Date.now();
    luisteraars.forEach((l) => l());
  } catch {
    // Geen verbinding: het vorige beeld blijft.
  } finally {
    bezig = false;
  }
}

function abonneer(l: () => void): () => void {
  luisteraars.add(l);
  return () => { luisteraars.delete(l); };
}

/** Alle afgesloten wegen; haalt op zolang `aan` en de app voorgrond heeft. null = nog niets. */
export function useWegen(aan: boolean): Weg[] | null {
  const huidig = useSyncExternalStore(abonneer, () => wegen, () => wegen);
  useEffect(() => {
    if (!aan) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      void haal();
      timer = setInterval(() => void haal(), ELK_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (s) => (s === 'active' ? start() : stop()));
    return () => { stop(); sub.remove(); };
  }, [aan]);
  return huidig;
}

/** De wegen die bij een melding horen; [] als er geen zijn of het ophalen mislukt. */
export async function haalWegenBij(lat: number, lon: number, soort: 'fire' | 'flood' | 'crash'): Promise<Weg[]> {
  if (!/^https:\/\//.test(API_BASE)) return [];
  try {
    const q = `lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&kind=${soort}`;
    const res = await fetch(`${API_BASE}/v1/roads/near?${q}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    return parseWegen(await res.json());
  } catch {
    return [];
  }
}
