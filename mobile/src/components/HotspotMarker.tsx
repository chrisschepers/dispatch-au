/**
 * Eén satellietbrand op de kaart als heatmap-gloed (17-12-2026, eerst een
 * stipje; Chris wilde "echt een soort heatmap"): een zachte vlek die van
 * geel in het hart naar rood aan de rand loopt en naar buiten doorzichtig
 * wordt. Dicht bij elkaar lopen de vlekken in elkaar over. Onder alles, want
 * het is geen melding. Een tik toont het systeemballonnetje met wanneer,
 * welke satelliet en hoe precies.
 *
 * Een Image in de marker en niet de `image`-prop: die laatste verscheen in
 * de simulator niet. Op Android maakt de kaart een momentopname van de view,
 * dus daar moet tracksViewChanges even aan tot het beeld geladen is
 * (KaartScreen regelt dat net als bij de andere lagen).
 */
import React from 'react';
import { Image } from 'react-native';
import { Marker } from 'react-native-maps';
import { gloedDekking, hotspotRegel, hotspotTitel, type GloedMaat, type Hotspot } from '../hotspotData';

const GLOED = {
  s: { bron: require('../../assets/hotspot-gloed-s.png'), maat: 34 },
  m: { bron: require('../../assets/hotspot-gloed-m.png'), maat: 56 },
  l: { bron: require('../../assets/hotspot-gloed-l.png'), maat: 88 },
} as const;

export const HotspotMarker = React.memo(function HotspotMarker({ h, maat, tracksViewChanges }: {
  h: Hotspot;
  maat: GloedMaat;
  tracksViewChanges: boolean;
}) {
  const titel = hotspotTitel(h);
  const regel = hotspotRegel(h);
  const g = GLOED[maat];
  return (
    <Marker
      coordinate={{ latitude: h.lat, longitude: h.lon }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={-1}
      title={titel}
      description={regel}
      accessibilityLabel={`${titel}. ${regel}`}
      tracksViewChanges={tracksViewChanges}
    >
      <Image source={g.bron} style={{ width: g.maat, height: g.maat, opacity: gloedDekking(h) }} fadeDuration={0} />
    </Marker>
  );
});
