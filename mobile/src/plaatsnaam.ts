// Los van vertaal.ts zodat de tests het zonder React Native kunnen laden.

const STAATCODE = /\b(nsw|vic|qld|sa|wa|tas|act|nt)\b/gi;

/**
 * Feeds often shout suburbs in capitals ("STRATFORD"); show them in title
 * case. A trailing state and postcode ("…, NSW 2204", "EASTERN CREEK 2766")
 * says nothing in a list near you and is dropped (audit 05-12-2026: the app
 * showed "Marrickville, Nsw 2204"). A state code elsewhere stays in capitals.
 */
export function nettePlaats(tekst: string | null | undefined): string | null {
  if (!tekst) return null;
  const t = tekst
    .trim()
    .replace(/,?\s*(?:\b(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\s*)?\b\d{4}$/i, '')
    .replace(/,\s*(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT)$/i, '')
    .trim();
  if (!t) return null;
  const alleHoofd = t === t.toUpperCase() && /[A-Z]{3,}/.test(t);
  if (!alleHoofd) return t;
  return t
    .toLowerCase()
    .replace(/\b([a-z])/g, (x) => x.toUpperCase())
    .replace(STAATCODE, (x) => x.toUpperCase());
}
