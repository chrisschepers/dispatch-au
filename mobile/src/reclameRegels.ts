/**
 * Where ads may go (20-11-2026, keuze Chris: the free version shows ads, and
 * those are there mainly to make Premium attractive; Premium has none).
 *
 * The rule behind it: whoever is in a fire area or a flood gets no ad between
 * or under their warnings, and no full-screen ad right after one.
 * - List: since 05-12 one fixed banner at the bottom of Nearby, above the tab
 *   bar, like Alarmeringen P2000 (keuze Chris: "op een vaste plek"). It is no
 *   longer between the incidents, so it never sits next to a warning.
 * - Detail: one ad at the bottom, not under a Watch and Act or Emergency
 *   Warning, and not when the incident opened from an alert: then someone
 *   tapped because something is happening near them.
 * - Full screen (interstitial, 05-12, keuze Chris): see magTussendoor.
 *
 * Free of react-native so the tests can run it (tests/reclame.test.mjs).
 */

/** niveauVan (kaartFilter.ts): 1 Advice, 2 Watch and Act, 3 Emergency Warning. */
export const GEVOELIG_VANAF = 2;

/** An ad at the bottom of an incident? */
export function reclameOnderMelding(niveau: number, vanAlert: boolean): boolean {
  return !vanAlert && niveau < GEVOELIG_VANAF;
}

/**
 * Personalised ads (20-11, keuze Chris: "gepersonaliseerd dus tracking aan"),
 * but only with every yes that applies:
 * - Europe (GDPR applies): the choice in Google's consent message.
 * - iPhone: Apple's tracking question (ATT). Without "Allow" no personalised
 *   ads, whatever the consent message said.
 * Anything unknown counts as no: then the ads are non-personalised.
 */
export function magPersonaliseren(s: {
  ios: boolean;
  /** null = unknown (no consent info). */
  gdpr: boolean | null;
  /** The "personalised ads" choice from the consent message; null = none. */
  eersteKeuze: boolean | null;
  /** iOS tracking status: 'granted' | 'denied' | 'undetermined' | null. */
  att: string | null;
}): boolean {
  if (s.gdpr === null) return false;
  if (s.gdpr && s.eersteKeuze !== true) return false;
  if (s.ios && s.att !== 'granted') return false;
  return true;
}

/** At least this long between two full-screen ads. */
export const TUSSENDOOR_PAUZE_MS = 5 * 60_000;
/** At most this many full-screen ads in 24 hours. */
export const TUSSENDOOR_PER_DAG = 3;
/** No full-screen ad this long after an alert opened an incident. */
export const ALERT_RUST_MS = 2 * 60_000;
/** The first app start is the one with the Premium screen: no full-screen ad then. */
export const TUSSENDOOR_VANAF_OPENING = 2;
const DAG_MS = 24 * 3600_000;

/**
 * A full-screen ad now? Only at a natural break: going back from an incident
 * someone read (DetailScreen), never at start-up or in the middle of reading
 * (AdMob policy: no interstitials that come unexpectedly). Never:
 * - in the first session: they just saw (and closed) the Premium screen;
 * - after a Watch and Act or an Emergency Warning, or an incident that opened
 *   from an alert, or within ALERT_RUST_MS after an alert opened one;
 * - more often than once per TUSSENDOOR_PAUZE_MS or TUSSENDOOR_PER_DAG a day.
 */
export function magTussendoor(s: {
  nu: number;
  /** App starts so far, this one included (recensie.ts). */
  openingen: number;
  /** niveauVan of the incident that was closed. */
  niveau: number;
  vanAlert: boolean;
  /** When an alert last opened an incident; null = not this session. */
  laatsteAlert: number | null;
  /** When full-screen ads were shown before (ms). */
  getoond: readonly number[];
}): boolean {
  if (s.openingen < TUSSENDOOR_VANAF_OPENING) return false;
  if (s.vanAlert || s.niveau >= GEVOELIG_VANAF) return false;
  if (s.laatsteAlert !== null && s.nu - s.laatsteAlert < ALERT_RUST_MS) return false;
  const recent = s.getoond.filter((t) => s.nu - t < DAG_MS);
  if (recent.length >= TUSSENDOOR_PER_DAG) return false;
  if (recent.some((t) => s.nu - t < TUSSENDOOR_PAUZE_MS)) return false;
  return true;
}

/** The list to store after showing one: the last 24 hours plus now. */
export function bewaarGetoond(getoond: readonly number[], nu: number): number[] {
  return [...getoond.filter((t) => nu - t < DAG_MS), nu];
}
