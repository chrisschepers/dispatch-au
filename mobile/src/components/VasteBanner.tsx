/**
 * The fixed banner at the bottom of Nearby, above the tab bar (05-12-2026,
 * keuze Chris: "op dezelfde plek als Alarmeringen P2000, op een vaste plek").
 * It replaces the card between every eighth incident: that one was hardly
 * ever scrolled to (574 requests, 74 seen on iOS in a week).
 *
 * - Anchored adaptive banner at the full width, like FeedBanner in P2000.
 * - Takes no room and shows nothing until an ad has loaded, and disappears
 *   after a failed request: the list then simply runs to the tab bar.
 * - iOS: the list runs under the system tab bar. A fixed margin of the home
 *   indicator plus the tab bar keeps the banner above it. First there was a
 *   SafeAreaView of react-native-screens here (as for the map buttons), but
 *   inside the stack of Nearby and News it did not count the tab bar: on
 *   TestFlight 1.4.0 (23) the floating bar covered the ad (Chris 05-12).
 *   Android: androidLaag (navigatie.tsx) already keeps the tab content above
 *   the bar, so no margin.
 * - Premium, no consent or no native module: nothing (useReclame).
 */
import React, { useState } from 'react';
import { View, StyleSheet, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { eenheidVoor, laadAds, useReclame } from '../advertenties';
import { isIOS, type Palet } from '../theme';
import { useStijlen } from '../thema';

export function VasteBanner() {
  const { tonen, gepersonaliseerd } = useReclame();
  if (!tonen) return null;
  return <Banner gepersonaliseerd={gepersonaliseerd} />;
}

/** Height of the iOS tab bar above the home indicator (49 pt, also the
 *  floating bar of iOS 26 with its margin). */
const TABBALK_IOS = 49;

function Banner({ gepersonaliseerd }: { gepersonaliseerd: boolean }) {
  const styles = useStijlen(maak_styles);
  const insets = useSafeAreaInsets();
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

  // While loading the outer view has height 0 (overflow hidden), so the tab
  // bar margin takes no room either. The tree stays the same once loaded, so
  // the banner is not mounted (and requested) twice.
  return (
    <View
      style={[styles.buiten, stand !== 'ok' && styles.verborgen]}
      onLayout={meet}
      accessibilityLabel="Advertisement"
    >
      <View style={[styles.binnen, isIOS && { paddingBottom: insets.bottom + TABBALK_IOS }]}>{banner}</View>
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
