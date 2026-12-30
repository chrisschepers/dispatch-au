/** Which group this phone is in for the full paywall; the rules are in muurRegels.ts. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { laadAppConfig, volledigeMuur } from './appConfig';
import { groepNaIntro, type Groep } from './muurRegels';

const SLEUTEL = 'dispatch.muur.v1';
const CONFIG_WACHT_MS = 3000;

/** Never stored = had the app before the paywall: the free version. */
export async function leesGroep(): Promise<Groep> {
  try {
    return (await AsyncStorage.getItem(SLEUTEL)) === 'vol' ? 'vol' : 'gratis';
  } catch {
    return 'gratis';
  }
}

/** End of the introduction: fix the group. The config is nearly always in by now. */
export async function bepaalGroep(): Promise<Groep> {
  await Promise.race([laadAppConfig(), new Promise<void>((r) => setTimeout(r, CONFIG_WACHT_MS))]);
  const groep = groepNaIntro(volledigeMuur());
  await AsyncStorage.setItem(SLEUTEL, groep).catch(() => {});
  return groep;
}
