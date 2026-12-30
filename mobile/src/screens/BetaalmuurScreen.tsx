/**
 * The Premium screen (iOS). Until 19-11-2026 this was a wall in front of the
 * whole app; now the app is free and this screen sells Premium. It opens from
 * every locked feature with that feature on top (premiumPoort.tsx), once
 * after the intro, and once when a subscription has ended. It can always be
 * closed: the free app keeps working.
 *
 * With `overzicht` it is the same list for someone who already has Premium
 * (Settings → What's in Premium): what they pay for, without a buy button.
 *
 * The amount ALWAYS comes from the store (localised, right currency and GST).
 * No "$9.99" anywhere in the code: a price change in App Store Connect must
 * show up here by itself.
 *
 * ⚠ Apple rejects paywalls where "free" is bigger than what you pay after.
 * So the yearly price is its own bold line right under the title, and the
 * trial is the button.
 *
 * Restore and manage are always there: someone on a new phone, or who wants
 * to cancel, must be able to do that here, even when the store returns nothing.
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Alert, Linking, Platform, Animated, Easing } from 'react-native';
import { useAbonnement } from '../abonnement';
import { F, mindeBeweging } from '../theme';
import { opKleur } from '../kleur';
import { periodeTekst, perPeriode } from '../abonnementRegels';
import { Drukbaar } from '../components/Drukbaar';
import { Icoon } from '../components/Icoon';
import type { IcoonNaam } from '../iconen';
import { IntroSchil, INTRO } from '../components/intro/IntroSchil';
import { SchermProef, SchermLijst } from '../components/intro/Schermpjes';
import { PremiumBeeld } from '../components/PremiumBeeld';
import { functiesVoor, titelVoor, type PremiumReden } from '../premium';

const SITE = 'https://emergenciesnearme.online';
/** iOS: Apple's standard licence agreement, which App Store Connect uses too. */
export const VOORWAARDEN = Platform.OS === 'ios'
  ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
  : `${SITE}/terms`;
export const PRIVACY = `${SITE}/privacy`;

import { meetStap } from '../meting';

export default function BetaalmuurScreen({ reden, onSluit, overzicht, vol }: {
  reden?: PremiumReden; onSluit?: () => void; overzicht?: boolean;
  /** Full paywall (muurRegels.ts): there is no free version, so don't promise one. */
  vol?: boolean;
}) {
  const {
    toegang, wasActief, product, productGeladen, fout, bezig, koop, herstel,
    winkelNaam, account, beheer,
  } = useAbonnement();
  // The RevenueCat paywall no longer opens over this screen: premiumPoort.tsx
  // shows it instead of this one when the backend switch is on (25-11).
  const Winkel = winkelNaam.charAt(0).toUpperCase() + winkelNaam.slice(1);

  const proef = product ? periodeTekst(product.proefPeriode) : null;
  const heeftProef = !!product?.proefPeriode;
  const prijsZin = product ? `${product.prijs} ${perPeriode(product.periode)}` : null;
  const verlopen = reden === 'verlopen' || (wasActief && toegang === 'geen' && reden === undefined);
  const [alles, toonAlles] = React.useState(false);
  const functies = functiesVoor(reden);
  const kort = !overzicht && !alles && functies.length > 4;

  async function herstelNu() {
    meetStap('restore_started', reden ?? 'intro', 'native');
    const t = await herstel();
    meetStap(t === 'actief' ? 'restore_success' : 'restore_unconfirmed', reden ?? 'intro', 'native');
    if (t === 'actief') return;              // the screen closes by itself
    Alert.alert(
      t === 'wacht' ? 'Payment in progress' : 'Nothing found',
      t === 'wacht'
        ? `${Winkel} is still processing your payment. Premium switches on as soon as it is done.`
        : `There is no running Emergencies Near Me subscription on this ${account}. Using a different ${account}? Switch there and try again.`,
    );
  }

  const titel = vol && !verlopen && (reden ?? 'intro') === 'intro'
    ? (heeftProef ? 'Try the app free' : 'Subscribe to use the app')
    : titelVoor(verlopen ? 'verlopen' : reden, heeftProef);

  const knop = !productGeladen
    ? 'Loading…'
    : !product
      ? 'Try again'
      : heeftProef
        ? (proef ? `Start ${proef} free` : 'Start free trial')
        : `Subscribe for ${prijsZin}`;

  const lijst = (
    <View style={styles.functies}>
      {(kort ? functies.slice(0, 4) : functies).map((f, i) => (
        <Inkomer
          key={f.sleutel}
          plek={i}
          style={[
            styles.functie,
            !overzicht && i === 0 && reden === f.sleutel && [styles.functieUitgelicht, { borderColor: f.kleur }],
          ]}
        >
          {/* Elk voordeel zijn eigen kleur; het icoon wit of donker, wat het best leest. */}
          <View style={[styles.functieIcoon, { backgroundColor: f.kleur }]}>
            <Icoon naam={f.icoon} grootte={20} kleur={opKleur(f.kleur)} />
          </View>
          <View style={styles.functieTekstVak}>
            <Text style={styles.functieTitel}>{f.titel}</Text>
            <Text style={styles.functieTekst}>{f.tekst}</Text>
          </View>
        </Inkomer>
      ))}
      {kort && (
        <Drukbaar style={styles.tekstKnop} onPress={() => toonAlles(true)} trillen={false}>
          <Text style={styles.herstel}>See all {functies.length} Premium benefits</Text>
        </Drukbaar>
      )}
    </View>
  );

  if (overzicht) {
    return (
      <IntroSchil
        scherm={<SchermLijst />}
        beeld={<PremiumBeeld label="Premium is on" />}
        titel="You have Premium"
        tekst={
          <View>
            <Text style={styles.tekst}>{vol ? 'The live map, official warnings and everything below is yours.' : 'Everything below is yours, on top of the free map and official warnings.'}</Text>
            {lijst}
          </View>
        }
        onTerug={onSluit}
        knop="Done"
        onKnop={() => onSluit?.()}
        onder={
          <View style={styles.onder}>
            <Drukbaar style={styles.tekstKnop} rol="link" onPress={() => { void beheer(); }} trillen={false}>
              <Text style={styles.herstel}>Manage subscription</Text>
            </Drukbaar>
          </View>
        }
      />
    );
  }

  return (
    <IntroSchil
      scherm={<SchermProef prijsZin={prijsZin} proefTekst={proef ?? 'The trial'} />}
      beeld={<PremiumBeeld />}
      titel={titel}
      tekst={
        <View>
          {/* Title, length and price of the subscription, required in the
              app itself (3.1.2(c), Alarmeringen P2000 25-07). */}
          {prijsZin ? <Text style={styles.prijs}>{prijsZin}</Text> : null}
          {product ? <Text style={styles.abo}>Emergencies Near Me Premium · yearly subscription</Text> : null}
          <Text style={styles.tekst}>
            {verlopen
              ? (vol ? 'Renew to get the app and everything below back.' : 'The map and official warnings stay free. Renew to get everything below back.')
              : heeftProef
                ? `Free trial${proef ? ' for ' + proef : ''}. Then ${prijsZin}, renewing automatically unless cancelled.`
                : `${vol ? 'The live map, official warnings and everything below.' : 'The map and official warnings stay free.'} Premium renews automatically. Cancel any time.`}
          </Text>
          {/* What you get, with the reason you came here for on top. */}
          {lijst}
        </View>
      }
      onTerug={onSluit}
      extra={
        <>
          {toegang === 'wacht' && (
            <Regel icoon="wacht" tekst={`${Winkel} is still processing your payment. Premium switches on as soon as it is done.`} />
          )}
          {fout ? <Regel icoon="fout" tekst={fout} /> : null}
        </>
      }
      knop={knop}
      onKnop={() => {
        if (!product) meetStap('product_retry', reden ?? 'intro', 'native');
        void koop(reden);
      }}
      bezig={bezig || !productGeladen}
      knopUit={toegang === 'wacht'}
      onder={
        <View style={styles.onder}>
          <Drukbaar style={styles.tekstKnop} onPress={herstelNu} disabled={bezig} trillen={false}>
            <Text style={styles.herstel}>Restore purchase</Text>
          </Drukbaar>
          {onSluit ? (
            <Drukbaar style={styles.tekstKnop} onPress={onSluit} disabled={bezig} trillen={false}>
              <Text style={styles.herstel}>Not now</Text>
            </Drukbaar>
          ) : null}
          <Text style={styles.klein}>
            {heeftProef
              ? `After the trial the yearly amount is charged through ${winkelNaam}, unless you cancel at least 24 hours before it ends. `
              : ''}
            The subscription renews every year until you cancel it in your {account} settings.
          </Text>
          <View style={styles.links}>
            <Drukbaar style={styles.tekstKnop} rol="link" onPress={() => { void beheer(); }} trillen={false}>
              <Text style={styles.link}>Manage</Text>
            </Drukbaar>
            <Drukbaar style={styles.tekstKnop} rol="link" onPress={() => Linking.openURL(VOORWAARDEN).catch(() => {})} trillen={false}>
              <Text style={styles.link}>Terms of Use</Text>
            </Drukbaar>
            <Drukbaar style={styles.tekstKnop} rol="link" onPress={() => Linking.openURL(PRIVACY).catch(() => {})} trillen={false}>
              <Text style={styles.link}>Privacy</Text>
            </Drukbaar>
          </View>
        </View>
      }
    />
  );
}

/**
 * Een rij die bij het openen van het scherm zacht omhoog komt, de ene net na
 * de andere. Eén keer, bij het openen; daarna staat alles stil. Bij "minder
 * beweging" staat de rij er meteen.
 */
function Inkomer({ plek, style, children }: {
  plek: number; style: React.ComponentProps<typeof Animated.View>['style']; children: React.ReactNode;
}) {
  const v = useRef(new Animated.Value(mindeBeweging ? 1 : 0)).current;
  useEffect(() => {
    if (mindeBeweging) return;
    const a = Animated.timing(v, {
      toValue: 1, duration: 320, delay: 140 + plek * 55,
      easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [v, plek]);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function Regel({ icoon, tekst }: { icoon: IcoonNaam; tekst: string }) {
  return (
    <View style={styles.regel}>
      <Icoon naam={icoon} grootte={18} kleur={INTRO.waarschuwing} />
      <Text style={styles.regelTekst}>{tekst}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  prijs: { fontSize: 21, fontWeight: F.weightBold, color: INTRO.tekst, textAlign: 'center', marginTop: 8 },
  abo: { fontSize: 13.5, color: INTRO.zacht, textAlign: 'center', marginTop: 2 },
  tekst: { fontSize: 15.5, lineHeight: 22, color: INTRO.zacht, textAlign: 'center', marginTop: 6 },
  functies: { marginTop: 16, gap: 8 },
  functie: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    backgroundColor: INTRO.vlak, borderRadius: 14, borderCurve: 'continuous', padding: 12,
  },
  functieUitgelicht: { borderWidth: 1.5 },
  functieIcoon: {
    width: 36, height: 36, borderRadius: 10, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center',
  },
  functieTekstVak: { flex: 1 },
  functieTitel: { fontSize: 15.5, fontWeight: F.weightSemibold, color: INTRO.tekst },
  functieTekst: { fontSize: 13.5, lineHeight: 19, color: INTRO.zacht, marginTop: 2 },
  regel: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12,
    backgroundColor: INTRO.vlak, borderRadius: 12, padding: 12,
  },
  regelTekst: { flex: 1, fontSize: 14, lineHeight: 19, color: INTRO.tekst },
  // Kleinere tussenruimte: de tekstknoppen hebben nu zelf ruimte om hun tekst.
  onder: { alignItems: 'center', gap: 4, marginTop: -4 },
  // Tekstknop met een echte raakzone: met de hitSlop van Drukbaar minstens
  // 44 pt / 48 dp hoog. De ronding staat op de Drukbaar zelf, zodat de
  // Android-drukstaat de pilvorm van een M3-tekstknop krijgt.
  tekstKnop: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 20 },
  herstel: { fontSize: 15, color: INTRO.tekst },
  klein: { fontSize: 12, lineHeight: 16, color: INTRO.klein, textAlign: 'center' },
  // Past de rij niet (grote tekst), dan loopt hij door op een volgende regel.
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 4, columnGap: 8 },
  link: { fontSize: 12.5, color: INTRO.link, textDecorationLine: 'underline' },
});
