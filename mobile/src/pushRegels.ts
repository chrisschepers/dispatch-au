/**
 * Of deze build pushmeldingen kan ontvangen. Los van React Native, zodat de
 * tests het zonder telefoon kunnen nalopen (zie pushBeschikbaar.ts).
 *
 * iOS heeft altijd push (APNs). Android alleen als de build met
 * google-services.json is gemaakt: app.config.ts zet dan
 * extra.androidPushConfigured. Alleen een echte `true` telt; een ontbrekende
 * of rare waarde betekent geen push.
 */
export function pushBeschikbaarOp(os: string, extra: unknown): boolean {
  if (os !== 'android') return true;
  return (extra as { androidPushConfigured?: unknown } | null | undefined)?.androidPushConfigured === true;
}

/**
 * Of deze iOS-build Apple's Critical Alerts-entitlement heeft (app.config.ts
 * zet extra.iosCriticalAlerts bij IOS_CRITICAL_ALERTS=1). Alleen een echte
 * `true` telt.
 */
export function iosKritiekInBuild(extra: unknown): boolean {
  return (extra as { iosCriticalAlerts?: unknown } | null | undefined)?.iosCriticalAlerts === true;
}

/**
 * Wat het noodalarm (17-12-2026) naar de server stuurt.
 * - `critical`: een Emergency Warning voor je eigen plek of een plek die je
 *   volgt mag door stil heen. Op Android via het kanaal dispatch_kritiek.
 * - `criticalAlerts`: alleen iOS, en alleen als de build de entitlement heeft
 *   én de gebruiker kritieke meldingen toestond. Anders stuurt de server
 *   een time-sensitive melding (door Focus heen, niet door de stilschakelaar).
 */
export function kritiekVelden(
  noodalarm: boolean, os: string, iosKritiekToegestaan: boolean,
): { critical: boolean; criticalAlerts: boolean } {
  const critical = noodalarm === true;
  return { critical, criticalAlerts: critical && os === 'ios' && iosKritiekToegestaan === true };
}
