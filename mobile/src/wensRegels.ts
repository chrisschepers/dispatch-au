/**
 * Wanneer de app vraagt of mensen iets missen (wens Chris 17-12: "vragen als
 * ze de app gebruiken of ze nog features hebben die ze missen"). Los van
 * react-native, zodat tests/wens.test.mjs het kan draaien.
 *
 * Pas als iemand de app echt gebruikt: 6× geopend en 5 dagen na de eerste
 * keer. Niet binnen 3 dagen na de vraag om een beoordeling (recensie.ts),
 * en daarna hooguit eens per 90 dagen. Een kaartje in Nearby, nooit een
 * venster dat ergens tussendoor springt.
 */
export const WENS_MIN_KEREN = 6;
export const WENS_MIN_DAGEN = 5;
export const WENS_TUSSENPOOS_DAGEN = 90;
export const NA_RECENSIE_DAGEN = 3;
export const WENS_MAX = 1000;
const DAG = 24 * 3600 * 1000;

export interface WensStand { gevraagd: number | null }

export function magWensVragen(
  opening: { keren: number; eerste: number; gevraagd: number | null },
  wens: WensStand,
  nu: number,
): boolean {
  if (opening.keren < WENS_MIN_KEREN) return false;
  if (nu - opening.eerste < WENS_MIN_DAGEN * DAG) return false;
  if (opening.gevraagd && nu - opening.gevraagd < NA_RECENSIE_DAGEN * DAG) return false;
  if (wens.gevraagd && nu - wens.gevraagd < WENS_TUSSENPOOS_DAGEN * DAG) return false;
  return true;
}

/** Klaar om te versturen: niet leeg, niet te lang. */
export function wensTekstOk(tekst: string): boolean {
  const t = tekst.trim();
  return t.length >= 3 && t.length <= WENS_MAX;
}

export const WENS = {
  kaartTitel: 'Missing something?',
  kaartTekst: 'Tell me which feature you would like in Emergencies Near Me. I read every idea.',
  kaartKnop: 'Suggest a feature',
  bladTitel: 'Suggest a feature',
  bladTekst: 'I build Emergencies Near Me on my own. What would you like the app to do, or what could be better?',
  plaatshouder: 'A feature you miss, or something that could work better…',
  versturen: 'Send',
  bedankt: 'Thanks, I read every idea.',
  privacy: 'Only your text, the app version and your type of phone are sent. Please leave out personal details.',
} as const;
