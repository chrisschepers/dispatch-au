/**
 * Wanneer het Premium-scherm uit zichzelf terugkomt in de gratis versie
 * (23-12, wens Chris: "wat vaker"). Tot dan kwam het één keer, na de intro.
 *
 * Alleen op hetzelfde rustmoment als de schermvullende advertentie: terug uit
 * een gewoon incident. Nooit bij een waarschuwing, nooit na een melding, en
 * steeds minder vaak: na 3, 7, 14 en daarna elke 30 dagen. Wie zelf op een
 * slotje tikte, heeft het scherm net gezien; ook dan begint de telling opnieuw.
 */
import { ALERT_RUST_MS, GEVOELIG_VANAF } from './reclameRegels.ts';

const DAG = 24 * 3600_000;
export const AANBOD_DAGEN = [3, 7, 14, 30] as const;
export const AANBOD_VANAF_OPENING = 3;

export interface AanbodStand {
  /** Wanneer het Premium-scherm voor het laatst openging, hoe dan ook. */
  laatst: number | null;
  /** Hoe vaak het uit zichzelf terugkwam. */
  keren: number;
}

export function magAanbod(s: AanbodStand & {
  nu: number;
  openingen: number;
  eersteOpening: number;
  niveau: number;
  vanAlert: boolean;
  laatsteAlert: number | null;
  /** Wanneer om een recensie is gevraagd: niet twee vragen op één dag. */
  recensie: number | null;
}): boolean {
  if (s.openingen < AANBOD_VANAF_OPENING) return false;
  if (s.vanAlert || s.niveau >= GEVOELIG_VANAF) return false;
  if (s.laatsteAlert !== null && s.nu - s.laatsteAlert < ALERT_RUST_MS) return false;
  if (s.recensie !== null && s.nu - s.recensie < DAG) return false;
  const dagen = AANBOD_DAGEN[Math.min(s.keren, AANBOD_DAGEN.length - 1)]!;
  return s.nu - (s.laatst ?? s.eersteOpening) >= dagen * DAG;
}
