/**
 * Ophalen van de satellietbranden (hotspotData.ts). De kaartlaag vraagt het
 * gebied in beeld (afgerond, hotspotVak), zolang de kaart in beeld is met de
 * laag aan, en elke tien minuten opnieuw (zo vaak leest de backend DEA).
 * Mislukt het, dan blijft het vorige beeld staan of is er niets: nooit een
 * foutmelding. Het blad Kaartlagen vraagt alleen of de bron aan staat.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { API_BASE } from './api';
import { HOTSPOT_UREN, parseHotspots, type HotspotBeeld } from './hotspotData';

const ELK_MS = 10 * 60_000;

async function vraag(vak: string | null): Promise<HotspotBeeld | null> {
  if (!/^https:\/\//.test(API_BASE)) return null;
  try {
    const q = vak ? `bbox=${vak}&hours=${HOTSPOT_UREN}` : `bbox=112,-44,154,-10&hours=${HOTSPOT_UREN}&max=1`;
    const res = await fetch(`${API_BASE}/v1/hotspots?${q}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return parseHotspots(await res.json());
  } catch {
    return null;
  }
}

/**
 * De hotspots in `vak` (hotspotVak); haalt op zolang `aan` en de app
 * voorgrond heeft. null = nog niets. Zonder vak: alleen of de bron aan staat.
 */
export function useHotspots(aan: boolean, vak: string | null): HotspotBeeld | null {
  const [beeld, setBeeld] = useState<HotspotBeeld | null>(null);
  useEffect(() => {
    if (!aan) return;
    let weg = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const haal = () => {
      void vraag(vak).then((b) => { if (b && !weg) setBeeld(b); });
    };
    const start = () => {
      if (timer) return;
      haal();
      timer = setInterval(haal, ELK_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (s) => (s === 'active' ? start() : stop()));
    return () => { weg = true; stop(); sub.remove(); };
  }, [aan, vak]);
  return aan ? beeld : null;
}
