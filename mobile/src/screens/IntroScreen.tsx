/**
 * Startscherm (wens Chris 27-09, naar het voorbeeld van Alarmeringen P2000):
 * acht stappen, elk met een telefoontje dat laat zien wat je krijgt. Na de
 * laatste stap volgt de proefperiode (BetaalmuurScreen), in dezelfde opmaak.
 *
 * Volgorde met een reden:
 * 1. eerst laten zien wát dit is;
 * 2. dan de twee toestemmingen, elk met uitleg vooraf. Een app die meteen om
 *    je locatie vraagt krijgt vaker "niet toestaan", en dan werkt de kern
 *    niet. Zeg je eerst waaróm, dan is de vraag logisch. Nee zeggen kan
 *    gewoon in de vraag van het systeem; de app gaat daarna door;
 * 3. dan wat je kunt instellen en wat er in een melding zit;
 * 4. als laatste "klaar", zodat wie de proef start een werkende app heeft.
 *
 * Bewust géén vegen: twee stappen zijn vragen, en die beantwoord je met de
 * knop, niet per ongeluk met je duim. Terug kan met de knop linksboven
 * (behalve op de toestemmingsstappen, zie onder) en op Android met de
 * systeemterug. De twee rondleidingsstappen uit punt 3 hebben rechtsboven
 * "Skip", naar "klaar": die houdt de 000-melding en leidt naar de proef.
 */
import React, { useEffect, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useInstellingen } from '../instellingen';
import { vraagLocatiePermissie } from '../locatie';
import { registreerVoorPushMetInstellingen } from '../push';
import { PUSH_BESCHIKBAAR } from '../pushBeschikbaar';
import { IntroSchil } from '../components/intro/IntroSchil';
import {
  SchermLijst, SchermStraal, SchermVergrendel, SchermDiensten, SchermDetail, SchermNieuws, SchermKaart,
} from '../components/intro/Schermpjes';

interface Props { klaar: () => void }

interface Stap {
  titel: string;
  tekst: string;
  knop: string;
  scherm: React.ReactNode;
  donker?: boolean;
  actie?: 'locatie' | 'meldingen';
  /** Rondleiding, geen vraag: mag je overslaan (Apple HIG: onboarding is overslaanbaar). */
  overslaanbaar?: boolean;
}

const ALLE_STAPPEN: Stap[] = [
  {
    titel: 'Welcome to Emergencies Near Me',
    tekst: 'See what is happening around you right now: fires, rescues, storms, floods and other emergencies, straight from the official agencies.',
    knop: 'Get started',
    scherm: <SchermLijst />,
  },
  {
    titel: 'Location',
    tekst: 'Allow your location to see incidents nearby. Prefer a fixed suburb? You can set one later in Settings.',
    knop: 'Continue',
    scherm: <SchermStraal />,
    actie: 'locatie',
  },
  {
    titel: 'Alerts',
    tekst: 'Get an alert as soon as something happens inside your radius. You choose which services and how far.',
    knop: 'Continue',
    scherm: <SchermVergrendel />,
    donker: true,
    actie: 'meldingen',
  },
  {
    titel: 'Your services',
    tekst: PUSH_BESCHIKBAAR
      ? 'Choose what you follow, each with its own radius: a bushfire 50 km away matters, a road crash usually only nearby.'
      : 'Choose how far to look for each service: a bushfire 50 km away matters, a road crash usually only nearby.',
    knop: 'Continue',
    scherm: <SchermDiensten metMeldingen={PUSH_BESCHIKBAAR} />,
    overslaanbaar: true,
  },
  // De kaart met de toestellen is waar de app om bekend is en sinds 12-12
  // gratis; tot 13-12 kwam hij in de rondleiding niet voor.
  {
    titel: 'Watch the response live',
    tekst: 'Water bombers and rescue helicopters fly on the map as it happens. Tap one to see the route it has flown.',
    knop: 'Continue',
    scherm: <SchermKaart />,
    donker: true,
    overslaanbaar: true,
  },
  {
    titel: 'Everything about an incident',
    tekst: 'Map, Look Around, directions, the agency, warning level and timeline.',
    knop: 'Continue',
    scherm: <SchermDetail />,
    overslaanbaar: true,
  },
  {
    titel: 'Emergency news',
    tekst: 'Fires, floods, storms and rescues from Australian news sites, with the incident from the map underneath when it matches. A tap opens the story at the source.',
    knop: 'Continue',
    scherm: <SchermNieuws />,
    overslaanbaar: true,
  },
  {
    titel: 'Ready to go',
    tekst: 'New incidents appear automatically. Use the magnifier at the bottom to search all of Australia. This app is not an emergency service: in an emergency call 000.',
    knop: 'Start',
    scherm: <SchermLijst />,
  },
];

/**
 * Zonder push (Android zonder google-services.json, pushBeschikbaar.ts) valt
 * de stap Alerts weg: geen belofte van meldingen en geen toestemmingsvraag
 * die nergens toe leidt. Op iOS blijven alle stappen staan.
 */
const STAPPEN = ALLE_STAPPEN.filter((s) => PUSH_BESCHIKBAAR || s.actie !== 'meldingen');

export default function IntroScreen({ klaar }: Props) {
  const { inst, zet } = useInstellingen();
  const [stap, setStap] = useState(0);
  const [bezig, setBezig] = useState(false);
  const huidig = STAPPEN[stap]!;

  // Android: de systeemterug gaat een stap terug en sluit de app pas op de
  // eerste stap (tot nu toe sloot hij hem op elke stap). Ook op de
  // toestemmingsstappen: "geen weg terug vóór de systeemvraag" is Apples
  // 5.1.1(iv) en geldt alleen voor iOS. Terwijl een vraag of de aanmelding
  // loopt (bezig) slikken we hem in, zodat die niet half wordt afgebroken.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (bezig) return true;
      if (stap === 0) return false;
      setStap(stap - 1);
      return true;
    });
    return () => sub.remove();
  }, [stap, bezig]);

  async function verder() {
    if (huidig.actie === 'locatie') {
      setBezig(true);
      await vraagLocatiePermissie().catch(() => false);
      setBezig(false);
    } else if (huidig.actie === 'meldingen') {
      setBezig(true);
      // Only switch alerts on when the device is really registered; until the
      // push service exists (docs/PUSH-API.md) the switch stays off.
      const ok = await registreerVoorPushMetInstellingen({ ...inst, notificaties: true }).catch(() => false);
      zet('notificaties', ok === true);
      setBezig(false);
    }
    if (stap === STAPPEN.length - 1) klaar();
    else setStap(stap + 1);
  }

  return (
    <IntroSchil
      sleutel={stap}
      scherm={huidig.scherm}
      schermDonker={huidig.donker}
      titel={huidig.titel}
      tekst={huidig.tekst}
      stap={stap}
      aantal={STAPPEN.length}
      knop={huidig.knop}
      onKnop={verder}
      bezig={bezig}
      // No way back on a permission step: Apple rejects a screen before the
      // system prompt that lets you leave without seeing it (5.1.1(iv), UV Sun
      // Index 02-07). The button always leads to the prompt, labelled
      // "Continue" rather than "Allow", which Apple also flags.
      onTerug={stap > 0 && !huidig.actie ? () => setStap(stap - 1) : undefined}
      // Skip landt op "klaar", niet meteen in de app: daar staan de
      // 000-melding en de weg naar de proefperiode.
      onOverslaan={huidig.overslaanbaar ? () => setStap(STAPPEN.length - 1) : undefined}
    />
  );
}
