/**
 * Ophalen van de wind bij een brand (windData.ts), elk half uur opnieuw zolang
 * de melding in beeld is. Mislukt het, dan blijft de vorige stand staan of is
 * er niets: nooit een foutmelding.
 */
import { useEffect, useState } from 'react';
import { API_BASE } from './api';
import { parseWind, windNu, type Wind, type WindUur } from './windData';

const ELK_MS = 30 * 60_000;

async function haalWindBij(lat: number, lon: number): Promise<Wind | null> {
  if (!/^https:\/\//.test(API_BASE)) return null;
  try {
    const res = await fetch(`${API_BASE}/v1/wind?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`, { headers: { Accept: 'application/json' } });
    return res.ok ? parseWind(((await res.json()) as { wind?: unknown } | null)?.wind) : null;
  } catch {
    return null;
  }
}

/** De wind van nu op deze plek; null zolang `aan` uit is of er niets bekend is. */
export function useWindBij(aan: boolean, lat: number | null | undefined, lon: number | null | undefined): WindUur | null {
  const [beeld, setBeeld] = useState<{ plek: string; wind: Wind } | null>(null);
  const plek = aan && lat != null && lon != null ? `${lat},${lon}` : null;
  useEffect(() => {
    if (!plek || lat == null || lon == null) return;
    let levend = true;
    const haal = () => { void haalWindBij(lat, lon).then((wind) => { if (levend && wind) setBeeld({ plek, wind }); }); };
    haal();
    const timer = setInterval(haal, ELK_MS);
    return () => { levend = false; clearInterval(timer); };
  }, [plek, lat, lon]);
  // De wind van de vorige brand hoort niet bij deze.
  return beeld && beeld.plek === plek ? windNu(beeld.wind) : null;
}
