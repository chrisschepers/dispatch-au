/**
 * The fixed banner at the bottom of Nearby, above the tab bar (05-12-2026,
 * keuze Chris: "op dezelfde plek als Alarmeringen P2000, op een vaste plek").
 * It replaces the card between every eighth incident: that one was hardly
 * ever scrolled to (574 requests, 74 seen on iOS in a week).
 *
 * - Anchored adaptive banner at the full width, like FeedBanner in P2000.
 * - Takes no room and shows nothing until an ad has loaded, and disappears
 *   after a failed request: the list then simply runs to the tab bar.
 * - iOS: the list runs under the system tab bar. The banner sits in the
 *   SafeAreaView of react-native-screens, which counts the tab bar and the
 *   home indicator as margin (same as the buttons on the map), so it stands
 *   on top of the bar. Android: androidLaag (navigatie.tsx) already keeps the
 *   tab content above the bar, so a plain View; a second SafeAreaView of
 *   screens in this tab would take over its insets.
 * - Premium, no consent or no native module: nothing (useReclame).
 */
import React, { useState } from 'react';
import { View, StyleSheet, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';
import { eenheidVoor, laadAds, useReclame } from '../advertenties';
import { isIOS, type Palet } from '../theme';
import { useStijlen } from '../thema';

export function VasteBanner() {
  const { tonen, gepersonaliseerd } = useReclame();
  if (!tonen) return null;
  return <Banner gepersonaliseerd={gepersonaliseerd} />;
}

function Banner({ gepersonaliseerd }: { gepersonaliseerd: boolean }) {
  const styles = useStijlen(maak_styles);
  const [breedte, setBreedte] = useState<number | null>(null);
  const [stand, setStand] = useState<'laden' | 'ok' | 'mislukt'>('laden');
  const ads = laadAds();
  const eenheid = eenheidVoor('lijst');
  if (!ads || !eenheid || stand === 'mislukt') return null;
  const { BannerAd, BannerAdSize } = ads;

  // The width once: every new width makes the banner request a new ad.
  const meet = (e: LayoutChangeEvent) => {
    const b = Math.floor(e.nativeEvent.layout.width);
    if (b > 0) setBreedte((oud) => (oud === null ? b : oud));
  };

  const banner = breedte !== null && (
    <BannerAd
      unitId={eenheid}
      size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
      width={breedte}
      // Personalised only with consent and, on iPhone, "Allow" for tracking.
      requestOptions={{ requestNonPersonalizedAdsOnly: !gepersonaliseerd }}
      onAdLoaded={() => setStand('ok')}
      onAdFailedToLoad={() => setStand('mislukt')}
    />
  );

  // While loading the outer view has height 0 (overflow hidden), so the
  // SafeAreaView's tab bar margin takes no room either. The tree stays the
  // same once loaded, so the banner is not mounted (and requested) twice.
  return (
    <View
      style={[styles.buiten, stand !== 'ok' && styles.verborgen]}
      onLayout={meet}
      accessibilityLabel="Advertisement"
    >
      {isIOS ? (
        <SafeAreaView edges={{ bottom: true }} style={styles.binnen}>{banner}</SafeAreaView>
      ) : (
        <View style={styles.binnen}>{banner}</View>
      )}
    </View>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  buiten: {
    backgroundColor: C.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.separator,
  },
  verborgen: { height: 0, opacity: 0, overflow: 'hidden', borderTopWidth: 0 },
  binnen: { alignItems: 'center' },
});
