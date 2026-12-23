/**
 * Alle instellingen van de app in één context, bewaard in AsyncStorage.
 * Bewust géén Redux: er zijn maar acht waarden en dit moet de eenvoudigste
 * app blijven die we hebben.
 *
 * Het locatiemodel volgt het patroon dat Chris koos (15-08): "Huidige
 * locatie" aan = de app volgt je bij elke keer openen; uit = je stelt één
 * vaste plek in. Pushes gebruiken ALTIJD de laatst bekende plek (live of
 * handmatig) — er is geen achtergrondlocatie, dus onderweg even openen is
 * genoeg om alles te laten meeverhuizen.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Plek, Gevolgd } from './premium';

export interface Instellingen {
  volgLocatie: boolean;          // true = live volgen bij openen
  handLat: number | null;        // handmatige plek (alleen gebruikt als volgLocatie uit)
  handLon: number | null;
  handPlaats: string | null;     // label voor in de UI
  straalKm: number;              // 1..50, geldt voor elke dienst zonder eigen straal
  /** Eigen straal per dienst; leeg = overal dezelfde. Keuze Chris 16-08. */
  straalPerDienst: Record<string, number>;
  /** Welke diensten je gepusht krijgt (Instellingen). */
  disciplines: string[];
  /**
   * Ook officiële waarschuwingen van diensten die onder `disciplines` uit
   * staan (23-12): wie alleen branden wil, hoort een overstroming nog wel.
   * Standaard uit, zodat bestaande keuzes blijven zoals ze waren.
   */
  waarschuwingenAltijd: boolean;
  /**
   * Stille melding als een waarschuwing die je kreeg is afgeschaald,
   * ingetrokken of van de lijst is (backend `warningEnds`, 23-12). Gratis,
   * want het hoort bij de waarschuwing zelf.
   */
  waarschuwingVoorbij: boolean;
  /**
   * Welke diensten je in het overzicht ziet (de chips boven de lijst). Staat
   * LOS van je meldingen: even kijken wat de brandweer doet mag je pushes
   * niet omzetten (wens Chris 16-08, zelfde les als 1.4.6 in de grote app).
   */
  lijstDiensten: string[];
  /** Meldingsgeluid voor alles zonder eigen keuze. */
  geluid: string;
  /** Pro: eigen geluid per dienst. Leeg = overal hetzelfde. */
  geluidPerDienst: Record<string, string>;
  alleenGroot: boolean;          // alleen grote incidenten pushen (priorityLevel p1)
  /**
   * Push bij elke GRIP-opschaling in heel Nederland, los van straal en
   * diensten (zelfde als "GRIP-opschaling alert" in de grote app; backend
   * `gripOnly`). Wens Chris 27-09.
   */
  gripAlarm: boolean;
  /**
   * Push als een groot blusvliegtuig (large air tanker) opstijgt naar of gaat
   * werken aan een brand binnen je eigen filter (backend `airTankers`,
   * 13-11-2026). Standaard uit.
   */
  blusvliegtuigen: boolean;
  notificaties: boolean;
  /**
   * Meldingen voor verkeersongevallen uit de feed van een wegbeheerder (Live
   * Traffic NSW en dergelijke). In een stad zijn dat er tientallen per dag,
   * dus standaard uit (keuze 19-11-2026).
   */
  verkeersongevallen: boolean;
  /**
   * Melding als morgen (of vandaag) een Total Fire Ban of brandgevaar Extreme
   * of hoger geldt in het district van een van je plekken. Gratis: dit is een
   * officiële waarschuwing. Nu alleen New South Wales en de ACT.
   */
  brandgevaarMelding: boolean;
  /**
   * Noodalarm (17-12-2026): een Emergency Warning voor je eigen plek of een
   * plek die je volgt mag door stil en Niet storen heen (src/noodalarm.ts).
   * Gratis, net als de officiële waarschuwingen voor je eigen plek; extra
   * plekken zijn al Premium. Standaard uit.
   */
  noodalarm: boolean;
  /**
   * Premium: extra plekken naast je eigen plek (thuis, vakantiehuis, ouders),
   * elk met dezelfde diensten en straal. Hooguit vijf (premium.ts).
   */
  extraPlekken: Plek[];
  /**
   * Premium: incidenten die je volgt (13-12). Elke verandering geeft een
   * melding, waar het incident ook is. Hooguit tien (premium.ts).
   */
  gevolgd: Gevolgd[];
  /**
   * Uiterlijk: 'automatisch' volgt de telefoon, 'licht'/'donker' zetten het
   * vast. Standaard automatisch, want wie zijn toestel 's avonds op donker
   * zet wil dat hier ook (wens Chris 24-08).
   */
  thema: 'automatisch' | 'licht' | 'donker';
  /** Laatst bekende status van Pro; overleeft offline zijn. */
  pro: boolean;
  userId: string | null;         // backend-gebruiker (na eerste registratie)
}

const STANDAARD: Instellingen = {
  volgLocatie: true,
  handLat: null, handLon: null, handPlaats: null,
  straalKm: 20,
  straalPerDienst: {},
  disciplines: ['Fire', 'Ambulance', 'Rescue', 'Storm', 'Hazmat', 'Other'],
  waarschuwingenAltijd: false,
  waarschuwingVoorbij: true,
  lijstDiensten: ['Fire', 'Ambulance', 'Rescue', 'Storm', 'Hazmat', 'Other'],
  geluid: 'zacht',
  geluidPerDienst: {},
  alleenGroot: false,
  gripAlarm: false,
  blusvliegtuigen: false,
  notificaties: false,           // pas aan na de expliciete vraag in onboarding
  verkeersongevallen: false,
  brandgevaarMelding: false,
  noodalarm: false,
  extraPlekken: [],
  gevolgd: [],
  thema: 'automatisch',          // volgt standaard het thema van de telefoon
  pro: false,
  userId: null,
};

const SLEUTEL = 'dispatch.settings.v2';

interface Ctx {
  inst: Instellingen;
  zet: <K extends keyof Instellingen>(k: K, v: Instellingen[K]) => void;
  /** Meerdere waarden in één keer, voor dingen die bij elkaar horen. */
  zetVeel: (waarden: Partial<Instellingen>) => void;
  geladen: boolean;
}

const InstellingenContext = createContext<Ctx>({
  inst: STANDAARD, zet: () => {}, zetVeel: () => {}, geladen: false,
});

export function InstellingenProvider({ children }: { children: React.ReactNode }) {
  const [inst, setInst] = useState<Instellingen>(STANDAARD);
  const [geladen, setGeladen] = useState(false);

  useEffect(() => {
    // Nooit op de opslag blijven wachten: mislukt of hangt hij, dan door met
    // de standaardinstellingen. Een eeuwig wit scherm (build 6) is erger dan
    // een keer je instellingen kwijt zijn.
    let klaar = false;
    const door = () => { if (!klaar) { klaar = true; setGeladen(true); } };
    AsyncStorage.getItem(SLEUTEL).then((raw) => {
      if (raw) {
        try {
          const opgeslagen = JSON.parse(raw) as Partial<Instellingen>;
          setInst({ ...STANDAARD, ...opgeslagen });
        } catch { /* corrupt → standaard */ }
      }
      door();
    }).catch(door);
    const t = setTimeout(door, 3000);
    return () => clearTimeout(t);
  }, []);

  function zet<K extends keyof Instellingen>(k: K, v: Instellingen[K]) {
    zetVeel({ [k]: v } as Partial<Instellingen>);
  }

  /**
   * Waarden die bij elkaar horen in één keer zetten. Een plaats bestaat uit
   * naam, breedte én lengte; los gezet bestaat er heel even een toestand met
   * wel een breedte en nog geen lengte, en wie dáárop synchroniseert stuurt de
   * verkeerde plek naar de server.
   */
  function zetVeel(waarden: Partial<Instellingen>) {
    setInst((huidig) => {
      const nieuw = { ...huidig, ...waarden };
      AsyncStorage.setItem(SLEUTEL, JSON.stringify(nieuw)).catch(() => {});
      return nieuw;
    });
  }

  return (
    <InstellingenContext.Provider value={{ inst, zet, zetVeel, geladen }}>
      {children}
    </InstellingenContext.Provider>
  );
}

export function useInstellingen(): Ctx {
  return useContext(InstellingenContext);
}
