/**
 * De deur naar Premium. Elke vergrendelde functie roept `vraag(reden)` aan en
 * krijgt dan het Premium-scherm met die functie bovenaan. Eén plek, zodat een
 * slot overal hetzelfde doet.
 *
 * Het scherm staat in een eigen Modal en niet in de navigatie: hij moet ook
 * vanuit een blad (kaartlagen, toestel) en direct na het startscherm kunnen
 * openen.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Modal } from 'react-native';
import { useAbonnement } from './abonnement';
import type { PremiumReden } from './premium';
import BetaalmuurScreen from './screens/BetaalmuurScreen';
import { toonRevenueCatPaywall } from './aankopen';
import { meetStap } from './meting';
import { aanbodGezien } from './aanbod';
import { revenueCatPaywallAan } from './appConfig';

interface Ctx {
  premium: boolean;
  /** Opent het Premium-scherm; doet niets voor wie al Premium heeft. */
  vraag: (reden?: PremiumReden) => void;
  /** Voor wie Premium heeft: hetzelfde overzicht, zonder koopknop. */
  toonOverzicht: () => void;
  /** Het Premium-scherm staat open; de reclamevragen wachten daarop (advertenties.ts). */
  schermOpen: boolean;
  /**
   * Is al besloten of het Premium-scherm uit zichzelf opent (na het
   * startscherm of na een afgelopen abonnement)? Tot dan wachten de
   * toestemmingsvragen van de reclame, anders valt Apple's tracking-vraag
   * over het Premium-scherm heen (simulatortest build 19, 22-11).
   */
  aanbodBeslist: boolean;
  meldAanbodBeslist: () => void;
}

const PoortContext = createContext<Ctx>({ premium: true, vraag: () => {}, toonOverzicht: () => {}, schermOpen: false, aanbodBeslist: true, meldAanbodBeslist: () => {} });

export function usePremium(): Ctx {
  return useContext(PoortContext);
}

export function PremiumPoort({ children, vol }: { children: React.ReactNode; vol?: boolean }) {
  const { premium, vereist, product } = useAbonnement();
  const [reden, setReden] = useState<PremiumReden | null>(null);
  const [overzicht, setOverzicht] = useState(false);
  const toonOverzicht = useCallback(() => setOverzicht(true), []);
  const [aanbodBeslist, setAanbodBeslist] = useState(false);
  const meldAanbodBeslist = useCallback(() => setAanbodBeslist(true), []);

  // De RevenueCat-muur staat open (of wordt geopend): telt als scherm open.
  const [rcOpen, setRcOpen] = useState(false);
  const rcBezig = useRef(false);

  const vraag = useCallback((r: PremiumReden = 'intro') => {
    if (premium || !vereist || rcBezig.current) return;
    // Staat de RevenueCat-muur aan (appConfig.ts), dan die direct, en de eigen
    // muur alleen als hij niet getoond kon worden. Eerst de eigen muur en
    // daar de RevenueCat-muur overheen oogde als twee betaalmuren (25-11).
    rcBezig.current = true;
    void aanbodGezien();
    void (async () => {
      let uitkomst: 'getoond' | 'niet' | 'heeft' = 'niet';
      try {
        if (await revenueCatPaywallAan()) {
          setRcOpen(true);
          uitkomst = await toonRevenueCatPaywall(r, vol);
          if (uitkomst === 'niet') meetStap('paywall_fallback', r, 'rc');
        }
      } catch { uitkomst = 'niet'; }
      rcBezig.current = false;
      setRcOpen(false);
      if (uitkomst === 'niet') setReden(r);
    })();
  }, [premium, vereist, vol]);

  const sluit = () => {
    if (reden && !premium) meetStap('paywall_close', reden, 'native', product?.aanbod);
    setReden(null);
  };

  // Gekocht of hersteld: het scherm gaat vanzelf dicht.
  useEffect(() => { if (premium) setReden(null); }, [premium]);

  return (
    <PoortContext.Provider value={{ premium, vraag, toonOverzicht, schermOpen: overzicht || reden !== null || rcOpen, aanbodBeslist, meldAanbodBeslist }}>
      {children}
      <Modal
        visible={overzicht}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setOverzicht(false)}
      >
        {overzicht ? <BetaalmuurScreen overzicht vol={vol} onSluit={() => setOverzicht(false)} /> : null}
      </Modal>
      <Modal
        visible={reden !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onShow={() => { if (reden) meetStap('paywall_view', reden, 'native', product?.aanbod); }}
        onRequestClose={sluit}
      >
        {reden !== null ? <BetaalmuurScreen reden={reden} vol={vol} onSluit={sluit} /> : null}
      </Modal>
    </PoortContext.Provider>
  );
}
