/**
 * The app without a subscription, for who installed it with the full paywall
 * (muurRegels.ts). The paywall itself opens over it (premiumPoort.tsx); this
 * is what stays when someone closes it, so there is always a way back to the
 * trial, to restoring and to cancelling.
 *
 * Nobody may think this app still watches over them while it is locked: no
 * alerts go out (push.ts), and the screen says where the official ones are.
 */
import React, { useEffect, useRef } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useAbonnement } from '../abonnement';
import { periodeTekst, perPeriode } from '../abonnementRegels';
import { usePremium } from '../premiumPoort';
import { Drukbaar } from '../components/Drukbaar';
import { IntroSchil, INTRO } from '../components/intro/IntroSchil';
import { SchermProef } from '../components/intro/Schermpjes';
import { PremiumBeeld } from '../components/PremiumBeeld';
import { PRIVACY, VOORWAARDEN } from './BetaalmuurScreen';

export default function SlotScreen() {
  const { product, wasActief, toegang, bezig, herstel, beheer, account } = useAbonnement();
  const { vraag, schermOpen } = usePremium();
  const reden = wasActief ? 'verlopen' : 'intro';

  // Once per start: the paywall straight away.
  const geopend = useRef(false);
  useEffect(() => {
    if (geopend.current || toegang === 'wacht') return;
    geopend.current = true;
    vraag(reden);
  }, [vraag, reden, toegang]);

  const proef = product ? periodeTekst(product.proefPeriode) : null;
  const prijsZin = product ? `${product.prijs} ${perPeriode(product.periode)}` : null;

  async function herstelNu() {
    const t = await herstel();
    if (t === 'actief') return; // the app opens by itself
    Alert.alert(
      t === 'wacht' ? 'Payment in progress' : 'Nothing found',
      t === 'wacht'
        ? 'The store is still processing your payment. The app opens as soon as it is done.'
        : `There is no running Emergencies Near Me subscription on this ${account}. Using a different ${account}? Switch there and try again.`,
    );
  }

  return (
    <IntroSchil
      scherm={<SchermProef prijsZin={prijsZin} proefTekst={proef ?? 'The trial'} />}
      beeld={<PremiumBeeld />}
      titel={wasActief ? 'Your subscription has ended' : proef ? `Try the whole app free for ${proef}` : 'Subscribe to use the app'}
      tekst={
        <View>
          {prijsZin ? <Text style={styles.prijs}>{proef ? `Then ${prijsZin}` : prijsZin}</Text> : null}
          <Text style={styles.tekst}>
            {toegang === 'wacht'
              ? 'Your payment is still being processed. The app opens as soon as it is done.'
              : 'The live map, every incident and all alerts. Renews automatically unless you cancel.'}
          </Text>
          <Text style={styles.let}>
            You get no alerts from this app without a subscription. Official warnings are free from your state emergency service. In an emergency call 000.
          </Text>
        </View>
      }
      knop={wasActief || !proef ? 'See the options' : `Try ${proef} free`}
      onKnop={() => vraag(reden)}
      bezig={bezig || schermOpen}
      knopUit={toegang === 'wacht'}
      onder={
        <View style={styles.onder}>
          <Drukbaar style={styles.knop} onPress={herstelNu} disabled={bezig} trillen={false}>
            <Text style={styles.herstel}>Restore purchase</Text>
          </Drukbaar>
          <View style={styles.links}>
            <Drukbaar style={styles.knop} rol="link" onPress={() => { void beheer(); }} trillen={false}>
              <Text style={styles.link}>Manage</Text>
            </Drukbaar>
            <Drukbaar style={styles.knop} rol="link" onPress={() => Linking.openURL(VOORWAARDEN).catch(() => {})} trillen={false}>
              <Text style={styles.link}>{Platform.OS === 'ios' ? 'Terms of Use' : 'Terms'}</Text>
            </Drukbaar>
            <Drukbaar style={styles.knop} rol="link" onPress={() => Linking.openURL(PRIVACY).catch(() => {})} trillen={false}>
              <Text style={styles.link}>Privacy</Text>
            </Drukbaar>
          </View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  prijs: { fontSize: 19, fontWeight: '700', color: INTRO.tekst, textAlign: 'center', marginTop: 8 },
  tekst: { fontSize: 15.5, lineHeight: 22, color: INTRO.zacht, textAlign: 'center', marginTop: 6 },
  let: { fontSize: 13.5, lineHeight: 19, color: INTRO.link, textAlign: 'center', marginTop: 14 },
  onder: { alignItems: 'center', gap: 4, marginTop: -4 },
  knop: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 20 },
  herstel: { fontSize: 15, color: INTRO.tekst },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 4, columnGap: 8 },
  link: { fontSize: 12.5, color: INTRO.link, textDecorationLine: 'underline' },
});
