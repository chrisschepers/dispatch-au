/**
 * Eén satellietbrand op de kaart als heatmap-gloed (17-12-2026, eerst een
 * stipje; Chris wilde "echt een soort heatmap"): een zachte vlek die van
 * geel in het hart naar rood aan de rand loopt en naar buiten doorzichtig
 * wordt. Dicht bij elkaar lopen de vlekken in elkaar over. Onder alles, want
 * het is geen melding. Sinds 23-12 zonder ballonnetje (Chris: "spreken voor
 * zich"): een tik gaat door naar de pin eronder (KaartScreen, kaartTik.ts).
 *
 * Een Image in de marker en niet de `image`-prop: die laatste verscheen in
 * de simulator niet. Op Android maakt de kaart een momentopname van de view,
 * dus daar moet tracksViewChanges even aan tot het beeld geladen is
 * (KaartScreen regelt dat net als bij de andere lagen).
 */
import React, { useRef } from 'react';
import { Image } from 'react-native';
import { Marker, type MapMarker } from 'react-native-maps';
import { LAAG } from '../kaartLaag';
import { gloedDekking, type GloedMaat, type Hotspot } from '../hotspotData';

const GLOED = {
  s: { bron: require('../../assets/hotspot-gloed-s.png'), maat: 34 },
  m: { bron: require('../../assets/hotspot-gloed-m.png'), maat: 56 },
  l: { bron: require('../../assets/hotspot-gloed-l.png'), maat: 88 },
} as const;

export const HotspotMarker = React.memo(function HotspotMarker({ h, maat, tracksViewChanges, onTik }: {
  h: Hotspot;
  maat: GloedMaat;
  tracksViewChanges: boolean;
  onTik: () => void;
}) {
  const ref = useRef<MapMarker>(null);
  const g = GLOED[maat];
  return (
    <Marker
      {...LAAG}
      ref={ref}
      coordinate={{ latitude: h.lat, longitude: h.lon }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={-1}
      onPress={() => {
        // Apple Maps selecteert de gloed en legt hem dan boven de pinnen.
        setTimeout(() => ref.current?.hideCallout(), 0);
        onTik();
      }}
      tracksViewChanges={tracksViewChanges}
    >
      <Image source={g.bron} style={{ width: g.maat, height: g.maat, opacity: gloedDekking(h) }} fadeDuration={0} />
    </Marker>
  );
});
