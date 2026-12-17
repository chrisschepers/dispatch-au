/**
 * Wanneer de app vraagt of mensen iets missen (wens Chris 17-12: "vragen als
 * ze de app gebruiken of ze nog features hebben die ze missen"). Los van
 * react-native, zodat tests/wens.test.mjs het kan draaien.
 *
 * Pas als iemand de app echt gebruikt: 6× geopend en 5 dagen na de eerste
 * keer. Niet binnen 3 dagen na de vraag om een beoordeling (recensie.ts),
 * en daarna hooguit eens per 90 dagen. Een kaartje in Nearby, nooit een
 * venster dat ergens tussendoor springt. Het idee gaat per mail (wens.ts).
 */
export const WENS_MIN_KEREN = 6;
export const WENS_MIN_DAGEN = 5;
export const WENS_TUSSENPOOS_DAGEN = 90;
export const NA_RECENSIE_DAGEN = 3;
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

export const WENS = {
  kaartTitel: 'Missing something?',
  kaartTekst: 'Email me which feature you would like in Emergencies Near Me. I read and answer every idea.',
  kaartKnop: 'Suggest a feature',
  mailOnderwerp: 'Feature idea for Emergencies Near Me',
  mailBegin: 'Hi Chris,\n\nI would like the app to ',
} as const;
