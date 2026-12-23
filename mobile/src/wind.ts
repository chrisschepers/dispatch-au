/**
 * Ophalen van de wind (windData.ts). Bij een melding één plek; op de kaart de
 * branden in beeld (afgerond vak, hotspotVak), zolang de laag aan staat en de
 * kaart in beeld is, elk half uur opnieuw. Mislukt het, dan blijft het vorige
 * beeld staan of is er niets: nooit een foutmelding.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { API_BASE } from './api';
import { parseWind, parseWindKaart, type Wind, type WindBeeld } from './windData';

const ELK_MS = 30 * 60_000;

async function haal(pad: string): Promise<unknown> {
  if (!/^https:\/\//.test(API_BASE)) return null;
  try {
    const res = await fetch(`${API_BASE}${pad}`, { headers: { Accept: 'application/json' } });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** De wind bij een melding; null als er geen verwachting is. */
export async function haalWindBij(lat: number, lon: number): Promise<Wind | null> {
  const raw = await haal(`/v1/wind?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`);
  return parseWind((raw as { wind?: unknown } | null)?.wind);
}

/** De wind bij de branden in `vak`. Zonder vak: alleen of de bron aan staat. */
export function useWindKaart(aan: boolean, vak: string | null): WindBeeld | null {
  const [beeld, setBeeld] = useState<WindBeeld | null>(null);
  useEffect(() => {
    if (!aan) return;
    let weg = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const ronde = () => {
      // Een vakje midden in zee: geen brand, wel het antwoord of de laag bestaat.
      void haal(`/v1/wind/fires?bbox=${vak ?? '112,-44,112.1,-43.9'}`).then((raw) => {
        if (raw && !weg) setBeeld(parseWindKaart(raw));
      });
    };
    const start = () => {
      if (timer) return;
      ronde();
      timer = setInterval(ronde, ELK_MS);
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
