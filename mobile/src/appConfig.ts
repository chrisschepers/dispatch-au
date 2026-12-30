import { API_BASE } from './api';

/**
 * Instellingen uit de backend, één keer bij het starten; lukt dat niet, dan
 * gelden de ingebouwde waarden. Tot 08-11-2026 kwamen hier ook de
 * kaarttijden per dienst vandaan (kaartTerugblikUren); sindsdien kiest de
 * kaart zelf een periode in zijn filterblad (kaartFilter.ts). De backend
 * stuurt ze nog mee voor oudere versies van de app.
 */

/**
 * De RevenueCat-paywall als sheet over onze eigen betaalmuur (iOS). Standaard
 * UIT, ook als de config niet laadt: zonder paywall in het RevenueCat-dashboard
 * toont de SDK zijn standaardsjabloon, en daarin staan geen links naar de Terms
 * of Use en het privacybeleid (richtlijn 3.1.2, controle 01-11-2026). Onze
 * eigen muur eronder heeft ze wel.
 * Pas aanzetten (Railway: REVENUECAT_PAYWALL=aan) nadat er in het
 * RevenueCat-dashboard een paywall met links naar de Terms of Use (Apple-EULA)
 * en het privacybeleid is gepubliceerd.
 */
let revenueCatPaywall = false;
/** The full paywall for new installs (muurRegels.ts); null = not heard from the server yet. */
let muur: boolean | null = null;
let laden: Promise<void> | null = null;

export function laadAppConfig(): Promise<void> {
  if (!laden) laden = haalAppConfig();
  return laden;
}

async function haalAppConfig(): Promise<void> {
  if (!/^https:\/\//.test(API_BASE)) return;
  try {
    const res = await fetch(`${API_BASE}/v1/config?region=au`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    const j = (await res.json()) as { revenueCatPaywall?: unknown; volledigeMuur?: unknown };
    // Alleen een echte true zet hem aan.
    revenueCatPaywall = j?.revenueCatPaywall === true;
    muur = j?.volledigeMuur === true;
  } catch {
    // Geen verbinding: de ingebouwde waarden blijven gelden.
  }
}

export function volledigeMuur(): boolean | null {
  return muur;
}

// Use the last response in this session. Never block a tap on the network
// or reuse a previous session's enabled switch after a remote shutdown.
export async function revenueCatPaywallAan(): Promise<boolean> {
  void laadAppConfig();
  return revenueCatPaywall;
}
