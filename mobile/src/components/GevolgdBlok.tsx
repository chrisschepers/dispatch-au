/**
 * "Following" bovenaan Nearby (13-12, Premium): de incidenten die je volgt,
 * waar ze ook zijn, zodat je ze terugvindt en weer kunt loslaten.
 *
 * Komt uit dezelfde feed als de rest van de app (api.ts bewaart die even),
 * dus dit kost geen extra verzoek. Een incident dat een week uit de feed is,
 * bestaat op de server niet meer: dat valt hier vanzelf uit de lijst, anders
 * raken de tien plekken vol met branden die al lang uit zijn.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { haalFeed, type Melding } from '../api';
import { useInstellingen } from '../instellingen';
import { usePremium } from '../premiumPoort';
import { geldigGevolgd } from '../premium';
import { werkPushFilterBij } from '../push';
import { T, type Palet } from '../theme';
import { useStijlen } from '../thema';
import { MeldingRij } from './MeldingRij';

export function GevolgdBlok({ onOpen }: { onOpen: (m: Melding) => void }) {
  const styles = useStijlen(maak_styles);
  const { inst, zet } = useInstellingen();
  const { premium } = usePremium();
  const inBeeld = useIsFocused();
  const [rijen, setRijen] = useState<Melding[]>([]);
  const lijst = premium ? geldigGevolgd(inst.gevolgd) : [];
  const sleutel = lijst.map((g) => g.id).join('|');

  useEffect(() => {
    if (!inBeeld || !sleutel) { if (!sleutel) setRijen([]); return; }
    let levend = true;
    haalFeed(168).then(({ meldingen }) => {
      if (!levend) return;
      const opId = new Map(meldingen.map((m) => [m.id, m]));
      setRijen(lijst.map((g) => opId.get(g.id)).filter((m): m is Melding => !!m));
      // Alleen opruimen als de feed er echt is: een lege of mislukte feed
      // mag niemands lijst wissen.
      if (meldingen.length === 0) return;
      const over = lijst.filter((g) => opId.has(g.id));
      if (over.length < lijst.length) {
        zet('gevolgd', over);
        werkPushFilterBij({ ...inst, gevolgd: over }).catch(() => {});
      }
    }).catch(() => {});
    return () => { levend = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inBeeld, sleutel]);

  if (rijen.length === 0) return null;
  return (
    <View style={styles.blok}>
      <Text style={styles.kop} accessibilityRole="header">Following</Text>
      {rijen.map((m) => <MeldingRij key={m.id} m={m} km={null} onPress={() => onOpen(m)} />)}
    </View>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  blok: { marginTop: 12 },
  kop: { ...T.sectie, color: C.textSecondary, paddingHorizontal: 20, marginBottom: 4 },
});
