/**
 * The full paywall as a trial run (31-12, keuze Chris): someone who installs
 * the app while it is on gets the whole app through a free trial, and nothing
 * without a subscription. There is no free version for them.
 *
 * Who had the app before keeps the free version. The group is fixed once, at
 * the end of the introduction (muur.ts). Switching it off on the server
 * (VOLLEDIGE_MUUR) opens the free version for everyone again, no build needed.
 *
 * Free of React so the tests can run it (tests/muur.test.mjs).
 */
import type { Toegang } from './abonnementRegels.ts';

/** 'vol' = everything behind the subscription, 'gratis' = free version with Premium. */
export type Groep = 'vol' | 'gratis';

/**
 * `server`: what the backend says this session, null while unknown.
 * Unknown at the end of the introduction = the free version: never lock
 * someone out on a guess.
 */
export function groepNaIntro(server: boolean | null): Groep {
  return server === true ? 'vol' : 'gratis';
}

/** Does the full paywall apply? Offline the group decides; a server "off" always wins. */
export function muurGeldt(groep: Groep, server: boolean | null): boolean {
  return groep === 'vol' && server !== false;
}

/** How long the start may wait for the store before the app opens anyway. */
export const WINKEL_WACHT_MS = 10_000;

/**
 * 'open' = the app, 'muur' = the paywall, 'wacht' = not known yet.
 *
 * Without a product nobody can buy, so then the app opens: a wall with a store
 * error is a dead end (and got 1.5.1 (33) rejected on 20-12-2026).
 * `opgegeven`: the store took too long this session; stay open until the next start.
 */
export function muurStand(s: {
  geldt: boolean; vereist: boolean; premium: boolean; toegang: Toegang;
  productGeladen: boolean; heeftProduct: boolean; opgegeven: boolean;
}): 'open' | 'muur' | 'wacht' {
  if (!s.geldt || !s.vereist || s.premium || s.opgegeven) return 'open';
  if (s.toegang === 'onbekend') return 'wacht';
  if (s.heeftProduct) return 'muur';
  return s.productGeladen ? 'open' : 'wacht';
}
