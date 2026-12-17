/**
 * Noodalarm (17-12-2026): een Emergency Warning, het hoogste niveau, voor je
 * eigen plek of een plek die je volgt, mag door stil en Niet storen heen.
 * De backend doet het sturen (filter `critical`, docs/PUSH-API.md); hier
 * staat wat de telefoon ervoor nodig heeft.
 *
 * - Android: het kanaal dispatch_kritiek (belang MAX, alarmgeluid,
 *   bypassDnd). Android laat een app Niet storen niet zelf omzeilen; de
 *   gebruiker zet "Override Do Not Disturb" aan in de kanaalinstellingen,
 *   daarom de knop naar dat scherm.
 * - iOS zonder Apple's Critical Alerts-entitlement: de server stuurt een
 *   time-sensitive melding (door Focus heen, niet door de stilschakelaar).
 *   Met de entitlement (IOS_CRITICAL_ALERTS=1 in de build) vragen we de
 *   gebruiker om kritieke meldingen, en pas als die ja zegt een echte
 *   kritieke melding.
 */
import * as Notifications from 'expo-notifications';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import { iosKritiekInBuild } from './pushRegels';

/** Ligt vast bij de backend (sendFcm in backend/push.mjs). */
export const KANAAL_KRITIEK = 'dispatch_kritiek';

export const IOS_KRITIEK_IN_BUILD = Platform.OS === 'ios' && iosKritiekInBuild(Constants.expoConfig?.extra);

/**
 * Maakt het Android-kanaal aan, vóórdat `critical` naar de server gaat.
 * Geluid, belang en bypassDnd liggen vast zodra het kanaal bestaat; naam en
 * uitleg werkt Android gewoon bij.
 */
export async function maakKritiekKanaal(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(KANAAL_KRITIEK, {
    name: 'Emergency Warnings for your places',
    description:
      'Only Emergency Warnings, the highest warning level, for your location or a place you watch. '
      + 'Allow "Override Do Not Disturb" so they reach you at night.',
    importance: Notifications.AndroidImportance.MAX,
    bypassDnd: true,
    sound: 'pager.wav',
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
    },
    enableVibrate: true,
    vibrationPattern: [0, 600, 300, 600, 300, 600],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

/** Of de gebruiker het kanaal door Niet storen heen laat (Android). */
export async function kanaalDoorNietStoren(): Promise<boolean | null> {
  if (Platform.OS !== 'android') return null;
  try {
    const k = await Notifications.getNotificationChannelAsync(KANAAL_KRITIEK);
    return k ? k.bypassDnd === true : null;
  } catch {
    return null;
  }
}

/** Opent de instellingen van het kanaal; lukt dat niet, die van de app. */
export async function openKanaalInstellingen(): Promise<void> {
  try {
    await Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
      { key: 'android.provider.extra.APP_PACKAGE', value: Application.applicationId ?? 'com.chrisschepers.dispatchau' },
      { key: 'android.provider.extra.CHANNEL_ID', value: KANAAL_KRITIEK },
    ]);
  } catch {
    await Linking.openSettings().catch(() => {});
  }
}

/**
 * iOS met de entitlement: vraagt om kritieke meldingen. Levert of ze mogen.
 * Zonder de entitlement in de build vragen we niets (Apple zou het negeren).
 */
export async function vraagKritiekToestemming(): Promise<boolean> {
  if (!IOS_KRITIEK_IN_BUILD) return false;
  try {
    const p = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: true, allowCriticalAlerts: true },
    });
    return p.ios?.allowsCriticalAlerts === true;
  } catch {
    return false;
  }
}

/** Of iOS nu kritieke meldingen van deze app doorlaat (zonder te vragen). */
export async function iosKritiekToegestaan(): Promise<boolean> {
  if (!IOS_KRITIEK_IN_BUILD) return false;
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.ios?.allowsCriticalAlerts === true;
  } catch {
    return false;
  }
}
