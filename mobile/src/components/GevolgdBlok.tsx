/**
 * "Following" bovenaan Nearby (13-12, Premium): de incidenten die je volgt,
 * waar ze ook zijn, zodat je ze terugvindt en weer kunt loslaten.
 *
 * Komt uit dezelfde feed als de rest van de app (api.ts bewaart die even),
 * Een ontbrekende bron mag nooit een volgopdracht wissen.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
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
  const [geladen, setGeladen] = useState('');
  const lijst = premium ? geldigGevolgd(inst.gevolgd) : [];
  const sleutel = lijst.map((g) => g.id).join('|');

  useEffect(() => {
    if (!inBeeld || !sleutel) { if (!sleutel) setRijen([]); return; }
    let levend = true;
    haalFeed(168).then(({ meldingen }) => {
      if (!levend) return;
      const opId = new Map(meldingen.map((m) => [m.id, m]));
      setRijen(lijst.map((g) => opId.get(g.id)).filter((m): m is Melding => !!m));
      setGeladen(sleutel);
    }).catch(() => {});
    return () => { levend = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inBeeld, sleutel]);

  if (!sleutel || geladen !== sleutel) return null;
  const ontbreekt = lijst.filter(g => !rijen.some(m => m.id === g.id));
  async function stop(id: string) {
    const over = lijst.filter(g => g.id !== id);
    zet('gevolgd', over);
    try { await werkPushFilterBij({ ...inst, gevolgd: over }); }
    catch {
      zet('gevolgd', lijst);
      Alert.alert('Could not update alerts', 'Check your connection and try again.');
    }
  }
  return (
    <View style={styles.blok}>
      <Text style={styles.kop} accessibilityRole="header">Following</Text>
      {rijen.map((m) => <MeldingRij key={m.id} m={m} km={null} onPress={() => onOpen(m)} />)}
      {ontbreekt.map(g => <Pressable key={g.id} accessibilityRole="button"
        onPress={() => Alert.alert('Stop following?', g.titel, [
          {text:'Cancel',style:'cancel'}, {text:'Stop following',onPress:()=>void stop(g.id)},
        ])}>
        <Text style={[styles.kop,{paddingVertical:12}]}>{g.titel} · Not in current feed · Stop following</Text>
      </Pressable>)}
    </View>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  blok: { marginTop: 12 },
  kop: { ...T.sectie, color: C.textSecondary, paddingHorizontal: 20, marginBottom: 4 },
});
