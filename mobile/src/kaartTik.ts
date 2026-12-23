/**
 * Een tik op de kaart die op een satellietgloed landt (23-12-2026, Chris: de
 * brand was lastig aan te tikken als er een gloed bij stond). Een marker kan
 * op Apple Maps niet "niet aantikbaar" zijn, dus zoeken we hier op welke pin
 * bedoeld was. Los van react-native, getest in tests/kaartTik.test.mjs.
 */

/** Zo ver (in punten) mag je naast het midden van een pin tikken. */
export const TIK_MARGE = 28;

/** Hoeveel punten op het scherm er tussen de tik en het midden van een pin zit. */
export function tikAfstand(
  p: { lat: number; lon: number },
  tik: { latitude: number; longitude: number },
  longitudeDelta: number,
  breedte: number,
  optil = 0,
): number {
  if (!(longitudeDelta > 0) || !(breedte > 0)) return Infinity;
  const perGraad = breedte / longitudeDelta;
  // Mercator: een breedtegraad is op het scherm hoger naarmate je zuidelijker zit.
  const rek = 1 / Math.cos((tik.latitude * Math.PI) / 180);
  return Math.hypot((p.lon - tik.longitude) * perGraad, (tik.latitude - p.lat) * perGraad * rek - optil);
}

/**
 * De dichtstbijzijnde pin binnen TIK_MARGE van de tik, anders null.
 * `optil`: hoeveel punten het midden van de pin boven zijn plek staat.
 */
export function pinBijTik<T extends { lat: number; lon: number }>(
  pinnen: readonly T[],
  tik: { latitude: number; longitude: number },
  longitudeDelta: number,
  breedte: number,
  optil = 0,
): T | null {
  let beste: T | null = null;
  let afstand = TIK_MARGE;
  for (const p of pinnen) {
    const d = tikAfstand(p, tik, longitudeDelta, breedte, optil);
    if (d <= afstand) { beste = p; afstand = d; }
  }
  return beste;
}
