/**
 * De navigatie van de app: de tabbalk van het systeem met per tabblad een
 * eigen stapel.
 *
 * Eerder een eigen zwevende tabbalk met zoeken erin (wens Chris 16-08 en
 * 27-09) en Detail in één stapel boven alle tabs, zodat de balk bij elke
 * melding verdween. Nu de echte balk van het platform: op iOS de
 * UITabBarController (met Liquid Glass vanaf iOS 26), op Android de M3
 * BottomNavigationView. Detail zit in elke stapel, dus de balk blijft staan
 * als je een melding opent (HIG 7.5). Zoeken is op iOS een eigen tabblad,
 * achteraan, zodat iOS 26 hem los naast de balk kan zetten. Android heeft
 * geen zoektab (19-11, zoals Alarmeringen P2000): de M3-balk kent geen losse
 * zoekknop, dus daar opent het vergrootglas bovenin Nearby het zoekscherm in
 * de stapel van Buurt.
 */
import React from 'react';
import { DynamicColorIOS, PlatformColor } from 'react-native';
import type { NavigatorScreenParams } from '@react-navigation/native';
import {
  createNativeBottomTabNavigator,
  type NativeBottomTabIcon,
} from '@react-navigation/bottom-tabs/unstable';
import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-screens/experimental';

import type { Melding } from './api';
import type { Vliegtuig, Toestel } from './vliegtuigData';
import type { Vaartuig } from './vaartuigData';
import type { SpoorPunt } from './spoor';
import { ICONEN, type IcoonNaam } from './iconen';
import { PALET_LICHT, PALET_DONKER, isIOS, isIOS26, type Palet } from './theme';
import { useThema, useMinderBeweging } from './thema';
import BuurtScreen from './screens/BuurtScreen';
import NieuwsScreen from './screens/NieuwsScreen';
import KaartScreen from './screens/KaartScreen';
import ZoekScreen from './screens/ZoekScreen';
import InstellingenScreen from './screens/InstellingenScreen';
import VoorstelScreen from './screens/VoorstelScreen';
import DetailScreen from './screens/DetailScreen';
import GroepScreen from './screens/GroepScreen';
import KaartFiltersScreen from './screens/KaartFiltersScreen';
import KaartLagenScreen from './screens/KaartLagenScreen';
import VliegtuigScreen from './screens/VliegtuigScreen';
import BrandScreen from './screens/BrandScreen';
import { BRAND_BLAD } from './brandBlad';
import VaartuigScreen from './screens/VaartuigScreen';

/**
 * Alle schermen van de vier stapels. Kaart kan een plek meekrijgen (vanuit
 * het kaartje in Detail); `t` is een volgnummer, zodat de kaart ook opnieuw
 * inzoomt als je twee keer dezelfde plek kiest, en `overzicht` (ook een
 * volgnummer) zet heel Australië in beeld. Groep is het blad met de
 * meldingen die op de kaart één plek delen; KaartFilters, KaartLagen en
 * Vliegtuig zijn de bladen van de kaart (08-11), Vaartuig sinds 13-11. Die
 * staan alleen in de kaartstapel, behalve Vliegtuig: dat opent ook vanaf een
 * brand (Detail), en Detail zit in elke stapel. Vanaf de kaart krijgt het een
 * toestel dat nu vliegt (`vliegtuig`), vanaf een brand de vaste gegevens van
 * het toestel met de vlucht en het spoor van die brand.
 */
export type StapelParams = {
  Buurt: undefined;
  /** Emergency news from news sites (05-12), NieuwsScreen. */
  Nieuws: undefined;
  Kaart: { lat?: number; lon?: number; id?: string; t?: number; overzicht?: number; /** Hoe ver uitgezoomd bij `id`. */ delta?: number } | undefined;
  Zoeken: undefined;
  Instellingen: undefined;
  /** Suggested settings (23-12), VoorstelScreen. */
  Voorstel: undefined;
  /** vanAlert: opened by tapping an alert (meldingOpenen.ts); then no ad under it. */
  Detail: { melding: Melding; vanAlert?: boolean };
  Groep: { leden: Melding[] };
  KaartFilters: undefined;
  KaartLagen: undefined;
  Vliegtuig:
    | { vliegtuig: Vliegtuig; toestel?: undefined; vlucht?: undefined; spoor?: undefined }
    | { toestel: Toestel; vliegtuig?: undefined; vlucht?: string | null; spoor?: SpoorPunt[] };
  Vaartuig: { vaartuig: Vaartuig };
  /** Een brand aangetikt op de kaart: een blad, de kaart blijft staan (BrandScreen). */
  Brand: { melding: Melding };
};

export type TabParams = {
  BuurtTab: NavigatorScreenParams<StapelParams> | undefined;
  NieuwsTab: NavigatorScreenParams<StapelParams> | undefined;
  KaartTab: NavigatorScreenParams<StapelParams> | undefined;
  ZoekTab: NavigatorScreenParams<StapelParams> | undefined;
  InstellingenTab: NavigatorScreenParams<StapelParams> | undefined;
};

const Tab = createNativeBottomTabNavigator<TabParams>();
// Eén stapelsoort, gedeeld door de vier tabbladen.
const Stapel = createNativeStackNavigator<StapelParams>();

/**
 * Tabicoon per platform. iOS: SF Symbol, gevuld als hij gekozen is. Android:
 * de vector-drawables uit plugins/with-tab-iconen.cjs; een uri zonder ':'
 * leest bottom-tabs als drawable-naam. Uit de functievorm maakt bottom-tabs
 * zelf een gewoon en een gekozen icoon.
 */
function tabIcoon(gewoon: IcoonNaam, gekozen: IcoonNaam, drawable: string) {
  return ({ focused }: { focused: boolean }): NativeBottomTabIcon => (isIOS
    ? { type: 'sfSymbol', name: ICONEN[focused ? gekozen : gewoon].ios }
    : { type: 'image', source: { uri: focused ? `${drawable}_actief` : drawable } });
}

/**
 * Kop per platform. iOS: zo veel mogelijk de systeemkop, met alleen een
 * pijltje als terugknop. Geen achtergrondkleur (op iOS 26 maakt die een grote
 * titel onzichtbaar), geen tintkleur (de standaard is het accent uit het
 * navigatiethema) en geen titelstijl (iOS 26 past de titelkleur aan wat
 * eronder ligt). Onder iOS 26 een vervaagde kop, zoals de systeemapps.
 *
 * Android: de kleine M3-kopbalk op de achtergrond van het scherm, titel in
 * titleLarge (22, gewoon gewicht). Geen tintkleur: de terugpijl krijgt dan de
 * tekstkleur (onSurface) in plaats van rood.
 *
 * Met 'verminder beweging' vervaagt een nieuw scherm in plaats van te schuiven.
 */
function kopOpties(C: Palet, minderBeweging: boolean): NativeStackNavigationOptions {
  const animation = minderBeweging ? 'fade' : 'default';
  return isIOS
    ? {
      headerBackButtonDisplayMode: 'minimal',
      headerShadowVisible: false,
      headerBlurEffect: isIOS26 ? undefined : 'systemChromeMaterial',
      animation,
    }
    : {
      headerStyle: { backgroundColor: C.bg },
      headerShadowVisible: false,
      headerTitleStyle: { color: C.textPrimary, fontSize: 22, fontWeight: '400' },
      animation,
    };
}

/**
 * Grote titel op iOS. Een doorzichtige achtergrond voor het grote-titelvlak
 * houdt dat vlak leeg, terwijl de ingeklapte balk onder iOS 26 zijn vervaging
 * houdt.
 */
const groteTitel: NativeStackNavigationOptions = isIOS
  ? {
    headerLargeTitleEnabled: true,
    headerLargeTitleShadowVisible: false,
    headerLargeStyle: { backgroundColor: 'transparent' },
  }
  : {};

/**
 * Detail per melding: een push voor een andere melding opent een nieuw
 * scherm in plaats van het bestaande te hergebruiken met oude gegevens erin
 * (StackRouter zoekt bij NAVIGATE op dit id).
 *
 * iOS: een doorzichtige kop, waar de melding onderdoor schuift. Onder iOS 26
 * vervaagt hij met de blur uit kopOpties, op iOS 26 tekent het systeem zijn
 * eigen scrollrand. De ScrollView van Detail begint zelf onder de kop
 * (contentInsetAdjustmentBehavior). Android houdt de effen M3-kopbalk.
 */
const detailId = ({ params }: { params: StapelParams['Detail'] }) => params?.melding?.id;
const detailOpties: NativeStackNavigationOptions = {
  title: 'Incident',
  ...(isIOS ? { headerTransparent: true } : {}),
};

/**
 * Een blad van het systeem. iOS: UISheetPresentationController met greep; op
 * iOS 26 een doorzichtige achtergrond, dan tekent het systeem het blad in
 * glas. Android: een BottomSheet (react-native-screens); de greep tekent het
 * scherm zelf (BladGreep), want sheetGrabberVisible is alleen voor iOS.
 */
function useBlad(): NativeStackNavigationOptions {
  const C = useThema();
  return React.useMemo(() => ({
    presentation: 'formSheet',
    headerShown: false,
    sheetGrabberVisible: true,
    // Android: de M3-bovenhoek van 28 dp; zonder waarde maakt
    // react-native-screens de hoeken vierkant. iOS houdt die van het
    // systeem.
    sheetCornerRadius: isIOS ? undefined : 28,
    contentStyle: { backgroundColor: isIOS26 ? 'transparent' : C.bg },
  }), [C]);
}

/**
 * Het blad van een toestel of vaartuig: half open met het begin in beeld, en
 * door te trekken tot vol scherm voor de vluchten of tochten van de week.
 */
const ritBlad: NativeStackNavigationOptions = { sheetAllowedDetents: [0.6, 1] };

/**
 * Hetzelfde blad boven de kaart. Zolang het half open is, blijft de kaart
 * erboven helder en te bedienen (23-12, melding Chris): met de waas van het
 * systeem ging de eerste tik op een brandpin op aan het sluiten van het blad.
 * Alleen als je van de kaart komt; vanaf een incident blijft de waas.
 */
const kaartRitBlad: NativeStackNavigationOptions = { ...ritBlad, sheetLargestUndimmedDetentIndex: 0 };

const brandBlad: NativeStackNavigationOptions = { sheetAllowedDetents: [BRAND_BLAD, 0.85], sheetLargestUndimmedDetentIndex: 0 };

function useKop(): NativeStackNavigationOptions {
  const C = useThema();
  const minderBeweging = useMinderBeweging();
  return React.useMemo(() => kopOpties(C, minderBeweging), [C, minderBeweging]);
}

// Buurt zonder kop op beide platforms (keuze Chris 01-09): de titel herhaalde
// het tabblad er recht onder. De Live-pil staat bovenin de lijst.
function BuurtStapel() {
  const kop = useKop();
  const blad = useBlad();
  return (
    <Stapel.Navigator screenOptions={kop}>
      <Stapel.Screen name="Buurt" component={BuurtScreen} options={{ title: 'Nearby', headerShown: false }} />
      {/* Android: zoeken achter het vergrootglas bovenin Nearby. */}
      {!isIOS && <Stapel.Screen name="Zoeken" component={ZoekScreen} options={{ title: 'Search' }} />}
      <Stapel.Screen name="Detail" component={DetailScreen} getId={detailId} options={detailOpties} />
      <Stapel.Screen name="Vliegtuig" component={VliegtuigScreen} options={{ ...blad, ...ritBlad }} />
    </Stapel.Navigator>
  );
}

/**
 * Nieuws (05-12-2026, wens Chris): 112-nieuws van Australische nieuwssites,
 * met het incident eronder als dat zeker is. Detail zit ook in deze stapel,
 * zodat een tik op dat incident het opent en 'terug' weer bij het nieuws
 * uitkomt.
 */
function NieuwsStapel() {
  const kop = useKop();
  const blad = useBlad();
  return (
    <Stapel.Navigator screenOptions={kop}>
      {/* Zonder kop, zoals Nearby: de titel staat in de lijst. */}
      <Stapel.Screen name="Nieuws" component={NieuwsScreen} options={{ title: 'News', headerShown: false }} />
      <Stapel.Screen name="Detail" component={DetailScreen} getId={detailId} options={detailOpties} />
      <Stapel.Screen name="Vliegtuig" component={VliegtuigScreen} options={{ ...blad, ...ritBlad }} />
    </Stapel.Navigator>
  );
}

/**
 * De kaart vult het scherm tot onder de statusbalk, zoals Apple Kaarten.
 *
 * Groep: een blad van het systeem voor meldingen op één plek, half open en
 * door te trekken tot vol scherm. iOS: UISheetPresentationController met
 * greep; op iOS 26 een doorzichtige achtergrond, dan tekent het systeem het
 * blad in glas. Android: een BottomSheet (react-native-screens); de greep
 * tekent GroepScreen zelf, want sheetGrabberVisible is alleen voor iOS.
 */
/**
 * Android maakt de kaart los zodra er een gewone pagina overheen schuift, en
 * react-native-maps kan zijn lagen daarna niet meer weghalen: een windvlak of
 * een rode Google-pin bleef staan (23-12). Als doorzichtige pagina blijft de
 * kaart eronder gewoon hangen. De pagina zelf is dicht en ziet er gelijk uit.
 */
const kaartDetailOpties: typeof detailOpties = isIOS
  ? detailOpties
  : { ...detailOpties, presentation: 'transparentModal', animation: 'slide_from_right' };

function KaartStapel() {
  const kop = useKop();
  const blad = useBlad();
  return (
    <Stapel.Navigator screenOptions={kop}>
      <Stapel.Screen name="Kaart" component={KaartScreen} options={{ title: 'Map', headerShown: false }} />
      <Stapel.Screen name="Detail" component={DetailScreen} getId={detailId} options={kaartDetailOpties} />
      <Stapel.Screen name="Groep" component={GroepScreen} options={{ ...blad, sheetAllowedDetents: [0.5, 1] }} />
      {/* Filters: zo hoog als de inhoud, zoals het paneel van de grote app. */}
      <Stapel.Screen name="KaartFilters" component={KaartFiltersScreen} options={{ ...blad, sheetAllowedDetents: 'fitToContents' }} />
      {/* Kaartlagen schuift sinds 13-11: met de vaartuigen erbij past het
          niet meer op elk scherm. */}
      <Stapel.Screen name="KaartLagen" component={KaartLagenScreen} options={{ ...blad, sheetAllowedDetents: [0.7, 1] }} />
      <Stapel.Screen
        name="Vliegtuig"
        component={VliegtuigScreen}
        options={({ route }) => ({ ...blad, ...(route.params?.vliegtuig ? kaartRitBlad : ritBlad) })}
      />
      <Stapel.Screen name="Vaartuig" component={VaartuigScreen} options={{ ...blad, ...kaartRitBlad }} />
      <Stapel.Screen name="Brand" component={BrandScreen} options={{ ...blad, ...brandBlad }} />
    </Stapel.Navigator>
  );
}

function ZoekStapel() {
  const kop = useKop();
  const blad = useBlad();
  return (
    <Stapel.Navigator screenOptions={kop}>
      <Stapel.Screen name="Zoeken" component={ZoekScreen} options={{ title: 'Search', ...groteTitel }} />
      <Stapel.Screen name="Detail" component={DetailScreen} getId={detailId} options={detailOpties} />
      <Stapel.Screen name="Vliegtuig" component={VliegtuigScreen} options={{ ...blad, ...ritBlad }} />
    </Stapel.Navigator>
  );
}

function InstellingenStapel() {
  const kop = useKop();
  return (
    <Stapel.Navigator screenOptions={kop}>
      <Stapel.Screen name="Instellingen" component={InstellingenScreen} options={{ title: 'Settings', ...groteTitel }} />
      <Stapel.Screen name="Voorstel" component={VoorstelScreen} options={{ title: 'Suggested settings' }} />
    </Stapel.Navigator>
  );
}

/**
 * Android: de inhoud van elk tabblad stopt boven de balk. De tabcontainer
 * legt de inhoud over de volle hoogte onder de balk en meldt de balkhoogte
 * als 'interface'-inzet. Eén keer per tabblad: de container heeft één
 * luisteraar, en een tweede SafeAreaView van react-native-screens binnen
 * hetzelfde tabblad neemt die over (daarom gebruikt KaartScreen op Android
 * gewone Views).
 */
function androidLaag({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaView edges={{ bottom: true }} insetType="interface" style={{ flex: 1 }}>
      {children}
    </SafeAreaView>
  );
}

export function TabNavigatie() {
  const C = useThema();

  // Zoeken staat alleen op iOS in de balk, achteraan (iOS 26 kan hem dan
  // los naast de balk zetten). Geen eigen icoon of label: dan tekent het
  // systeem zijn eigen zoekknop.
  const zoekTab = (
    <Tab.Screen
      name="ZoekTab"
      component={ZoekStapel}
      options={{ title: 'Search', tabBarRole: 'search', lazy: true }}
    />
  );

  return (
    <Tab.Navigator
      // Android-terug vanuit Kaart of Instellingen gaat eerst naar Buurt.
      backBehavior="firstRoute"
      screenLayout={isIOS ? undefined : androidLaag}
      screenOptions={{
        // iOS 26-glas kan licht of donker worden met wat eronder ligt; dan
        // moet het accent mee, los van het thema van de app. Het label is
        // tekst, dus in het licht accentTekst: het gewone accent haalt op de
        // witte balk maar 4.3:1. In het donker zijn ze gelijk.
        tabBarActiveTintColor: isIOS
          ? DynamicColorIOS({ light: PALET_LICHT.accentTekst, dark: PALET_DONKER.accentTekst })
          : C.accentTekst,
        tabBarInactiveTintColor: isIOS ? (isIOS26 ? undefined : PlatformColor('systemGray')) : C.textSecondary,
        tabBarActiveIndicatorColor: C.accentSoft,
        tabBarRippleColor: C.rimpel,
        // 'auto' kan de labels van de niet-gekozen tabs verbergen; M3 wil ze
        // altijd zien.
        tabBarLabelVisibilityMode: 'labeled',
        // Android: M3 labelMedium (500). Zonder deze stijl geeft bottom-tabs
        // het gewone gewicht door en vervangt react-native-screens het
        // lettertype van de balk door Roboto Regular.
        tabBarLabelStyle: isIOS ? undefined : { fontWeight: '500' },
        // Onder iOS 26 waarschuwt de native kant bij alles behalve 'automatic'.
        tabBarMinimizeBehavior: isIOS26 ? 'onScrollDown' : undefined,
        // Altijd de gewone tabbalk, ook als de iPhone Duo opengevouwen een
        // brede (regular) scène geeft: 'auto' kan daar de iPad-zijbalk
        // kiezen, die de app niet kent. Op een gewone iPhone is dit gelijk
        // aan 'auto'.
        tabBarControllerMode: isIOS ? 'tabBar' : undefined,
      }}
    >
      <Tab.Screen
        name="BuurtTab"
        component={BuurtStapel}
        options={{ title: 'Nearby', tabBarIcon: tabIcoon('tabBuurt', 'tabBuurtActief', 'tab_buurt') }}
      />
      {/* Op plek 2, direct naast Nearby (wens Chris 05-12). Android: vier
          tabs; de balk kan er vijf aan. */}
      <Tab.Screen
        name="NieuwsTab"
        component={NieuwsStapel}
        options={{ title: 'News', tabBarIcon: tabIcoon('tabNieuws', 'tabNieuwsActief', 'tab_nieuws'), lazy: true }}
      />
      <Tab.Screen
        name="KaartTab"
        component={KaartStapel}
        options={{ title: 'Map', tabBarIcon: tabIcoon('tabKaart', 'tabKaartActief', 'tab_kaart'), lazy: true }}
      />
      <Tab.Screen
        name="InstellingenTab"
        component={InstellingenStapel}
        options={{
          title: 'Settings',
          tabBarIcon: tabIcoon('tabInstellingen', 'tabInstellingenActief', 'tab_instellingen'),
          lazy: true,
        }}
      />
      {isIOS && zoekTab}
    </Tab.Navigator>
  );
}
