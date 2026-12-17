/**
 * Het blad om een idee te sturen: een tekstvak en "Send", in de app zelf,
 * zodat het ook werkt zonder mailapp (wens Chris 17-12). iOS: een echt
 * pageSheet; Android: een volledig scherm met terugknop.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Drukbaar } from './Drukbaar';
import { Icoon } from './Icoon';
import { stuurFeedback } from '../recensie';
import { verstuurWens, wensGevraagd } from '../wens';
import { WENS, WENS_MAX, wensTekstOk } from '../wensRegels';
import { T, F, type Palet } from '../theme';
import { useThema, useStijlen } from '../thema';

type Stand = 'schrijven' | 'bezig' | 'klaar' | 'fout' | 'te-vaak';

export function WensBlad({ open, sluit }: { open: boolean; sluit: () => void }) {
  const C = useThema();
  const styles = useStijlen(maak);
  const [tekst, setTekst] = useState('');
  const [stand, setStand] = useState<Stand>('schrijven');

  useEffect(() => { if (open) setStand((s) => (s === 'klaar' ? 'schrijven' : s)); }, [open]);

  const verstuur = async () => {
    if (!wensTekstOk(tekst) || stand === 'bezig') return;
    setStand('bezig');
    try {
      await verstuurWens(tekst);
      wensGevraagd();
      setTekst('');
      setStand('klaar');
    } catch (e) {
      setStand(e instanceof Error && e.message === 'te-vaak' ? 'te-vaak' : 'fout');
    }
  };

  const kan = wensTekstOk(tekst) && stand !== 'bezig';

  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={sluit}
    >
      <SafeAreaView style={styles.root} edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}>
        <View style={styles.balk}>
          <Drukbaar rol="button" label="Close" onPress={sluit} style={styles.balkKnop}>
            <Text style={styles.balkTekst}>{stand === 'klaar' ? 'Done' : 'Cancel'}</Text>
          </Drukbaar>
          <Text style={styles.balkTitel} accessibilityRole="header">{WENS.bladTitel}</Text>
          {stand === 'klaar' ? <View style={styles.balkKnop} /> : (
            <Drukbaar rol="button" label={WENS.versturen} disabled={!kan} onPress={() => { void verstuur(); }} style={styles.balkKnop}>
              {stand === 'bezig'
                ? <ActivityIndicator color={C.accentTekst} />
                : <Text style={[styles.balkTekst, styles.versturen, !kan && styles.uit]}>{WENS.versturen}</Text>}
            </Drukbaar>
          )}
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.inhoud} keyboardShouldPersistTaps="handled">
            {stand === 'klaar' ? (
              <View style={styles.klaar} accessible accessibilityLiveRegion="polite">
                <Icoon naam="afgerond" grootte={44} kleur={C.success} />
                <Text style={styles.klaarTekst}>{WENS.bedankt}</Text>
              </View>
            ) : (
              <>
                <Text style={styles.uitleg}>{WENS.bladTekst}</Text>
                <TextInput
                  style={styles.invoer}
                  value={tekst}
                  onChangeText={(t) => { setTekst(t); if (stand !== 'bezig') setStand('schrijven'); }}
                  placeholder={WENS.plaatshouder}
                  placeholderTextColor={C.textMuted}
                  multiline
                  maxLength={WENS_MAX}
                  autoFocus
                  textAlignVertical="top"
                  accessibilityLabel="Your idea"
                />
                {stand === 'fout' ? (
                  <Text style={styles.fout}>
                    Sending did not work. Check your connection and try again, or{' '}
                    <Text style={styles.link} onPress={() => { void stuurFeedback(); }}>send it by email</Text>.
                  </Text>
                ) : stand === 'te-vaak' ? (
                  <Text style={styles.fout}>You sent a few ideas already. Please try again in an hour.</Text>
                ) : null}
                <Text style={styles.privacy}>{WENS.privacy}</Text>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const maak = (C: Palet) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  balk: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.separator,
  },
  balkKnop: { minWidth: 72, minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  balkTitel: { ...T.kop, color: C.textPrimary, flex: 1, textAlign: 'center' },
  balkTekst: { ...T.body, color: C.accentTekst },
  versturen: { fontWeight: F.weightSemibold, textAlign: 'right' },
  uit: { color: C.textMuted },
  inhoud: { padding: 16, gap: 12 },
  uitleg: { ...T.body, color: C.textSecondary },
  invoer: {
    ...T.body, color: C.textPrimary, backgroundColor: C.card,
    borderRadius: 12, borderCurve: 'continuous', padding: 12, minHeight: 160,
  },
  fout: { ...T.klein, color: C.accentTekst },
  link: { textDecorationLine: 'underline', fontWeight: F.weightSemibold },
  privacy: { ...T.klein, color: C.textMuted },
  klaar: { alignItems: 'center', gap: 12, paddingTop: 48 },
  klaarTekst: { ...T.kop, color: C.textPrimary, textAlign: 'center' },
});
