/**
 * Op een melding tikken moet die melding openen (wens Chris 16-08). De push
 * draagt het id in zijn data mee; hier halen we de volledige melding op en
 * sturen we de navigatie naar het detailscherm, in de stapel van het tabblad
 * waar je bent (zie navigatieKeuze.ts).
 *
 * Twee ingangen, want een tik komt op twee manieren binnen:
 *  - de app draaide al (of stond in de achtergrond): de listener vuurt;
 *  - de app was helemaal dicht: dan is er geen listener geweest en moet je
 *    achteraf vragen wat de laatste tik was.
 */
import * as Notifications from 'expo-notifications';
import { CommonActions, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { haalMelding } from './api';
import type { TabParams } from './navigatie';
import { doelVoorMelding } from './navigatieKeuze';

export const navRef = createNavigationContainerRef<TabParams>();

/**
 * When an alert last opened an incident (ms), or null. Read by tussendoor.ts:
 * no full-screen ad shortly after someone tapped an alert, also not for the
 * next incident they look at (reclameRegels.ts, ALERT_RUST_MS).
 */
let laatsteAlert: number | null = null;
export function laatsteAlertOpen(): number | null { return laatsteAlert; }

/** Tikken kan binnenkomen vóórdat de navigatie klaar is; dan even wachten. */
async function wachtOpNavigatie(maxMs = 5000): Promise<boolean> {
  const eind = Date.now() + maxMs;
  while (!navRef.isReady()) {
    if (Date.now() > eind) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
  return true;
}

async function openMelding(messageId: string): Promise<void> {
  laatsteAlert = Date.now();
  if (!(await wachtOpNavigatie())) return;
  try {
    const melding = await haalMelding(messageId);
    // Elk tabblad heeft zijn eigen stapel. Detail opent in het tabblad waar je
    // bent (Kaart of Zoeken), anders in Buurt; Instellingen heeft geen Detail.
    // Gericht aan het tabblad: v7 geeft een NAVIGATE zonder doel niet meer
    // door aan geneste stapels.
    const { tab, sluitBladIn } = doelVoorMelding(navRef.getRootState());
    // Ligt op de kaart het blad met meldingen op één plek open, dan dat eerst
    // dicht (gericht aan de stapel van de kaart), anders opent Detail in het blad.
    if (sluitBladIn) navRef.dispatch({ ...StackActions.pop(), target: sluitBladIn });
    // vanAlert: opened from an alert, so no ad under it (reclameRegels.ts).
    navRef.dispatch(CommonActions.navigate(tab, { screen: 'Detail', params: { melding, vanAlert: true } }));
  } catch {
    // Melding niet op te halen (offline, of verwijderd): dan blijft de app
    // gewoon op het overzicht staan in plaats van een leeg scherm te tonen.
  }
}

function idUit(response: Notifications.NotificationResponse | null): string | null {
  const data = response?.notification?.request?.content?.data as { messageId?: string; incidentId?: string } | undefined;
  const id = data?.incidentId ?? data?.messageId;
  return typeof id === 'string' && id ? id : null;
}

/** Eén keer aanroepen bij het opstarten. Levert een opruimfunctie. */
export function luisterNaarMeldingTikken(): () => void {
  // Koude start: de app was dicht toen er getikt werd.
  Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      const id = idUit(response);
      if (id) openMelding(id);
    })
    .catch(() => {});

  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    const id = idUit(response);
    if (id) openMelding(id);
  });
  return () => sub.remove();
}
