/**
 * Volgorde van de kaartlagen op Android (23-12-2026).
 *
 * react-native-maps 1.27 zet een laag die tussen de andere in komt op de plek
 * van een bestaande laag (MapView.safeAddFeature doet `set` in plaats van
 * invoegen). Die bestaande is hij dan kwijt en kan hij nooit meer weghalen:
 * op de kaart bleven een windvlak, rode Google-pinnen en oude pins staan.
 * Daarom houdt elke laag zijn plek en komt iets nieuws altijd achteraan.
 *
 * React Native sorteert lagen daarnaast zelf op zIndex, behalve als ze
 * `static` staan. Geef elke Marker, Polygon en Polyline op de grote kaart dus
 * LAAG mee; Google gebruikt de zIndex gewoon nog voor wat bovenop ligt.
 */
export function vasteVolgorde(vorige: readonly string[], nu: readonly string[]): string[] {
  const er = new Set(nu);
  const blijft = vorige.filter((k) => er.has(k));
  const had = new Set(blijft);
  return [...blijft, ...nu.filter((k) => !had.has(k))];
}
