/** De voorgestelde afstand en het aantal meldingen per keuze, voor je eigen plek (voorstel.ts). */
import { useEffect, useState } from 'react';
import { haalFeed, type Melding } from '../api';
import { bepaalPlek, bepaalPlekSnel } from '../locatie';
import type { Instellingen } from '../instellingen';
import { VOORSTELLEN, passend, type VoorstelSleutel } from '../voorstel';

export type Passend = Record<VoorstelSleutel, { km: number; perWeek: number }>;
export type PassendStand =
  | { soort: 'laden' }
  | { soort: 'geenPlek' }
  | { soort: 'fout' }
  | { soort: 'klaar'; passend: Passend; meldingen: Melding[]; plek: { lat: number; lon: number } };

export function usePassend(inst: Instellingen, aan = true): PassendStand & { opnieuw: () => void } {
  const [stand, setStand] = useState<PassendStand>({ soort: 'laden' });
  const [beurt, setBeurt] = useState(0);
  const { volgLocatie, handLat, handLon } = inst;
  useEffect(() => {
    if (!aan) return;
    let geldig = true;
    setStand({ soort: 'laden' });
    void (async () => {
      const plek = (await bepaalPlekSnel(inst)) ?? (await bepaalPlek(inst));
      if (plek.bron === 'geen' || plek.bron === 'buiten-au') {
        if (geldig) setStand({ soort: 'geenPlek' });
        return;
      }
      const { meldingen } = await haalFeed(168);
      if (!geldig) return;
      const uit = Object.fromEntries(
        VOORSTELLEN.map((v) => [v.sleutel, passend(meldingen, plek, v.sleutel)]),
      ) as Passend;
      setStand({ soort: 'klaar', passend: uit, meldingen, plek });
    })().catch(() => { if (geldig) setStand({ soort: 'fout' }); });
    return () => { geldig = false; };
    // Alleen de plek doet ertoe, niet elke andere instelling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aan, beurt, volgLocatie, handLat, handLon]);
  return { ...stand, opnieuw: () => setBeurt((b) => b + 1) };
}
