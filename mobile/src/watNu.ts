/**
 * "What to do now" bij een Watch and Act of Emergency Warning (23-12-2026):
 * wat het niveau betekent en wie je belt. Bewust kort en algemeen: wat je
 * precies moet doen, zegt alleen de dienst zelf.
 */
export interface WatNu { uitleg: string; bellen: Array<{ nummer: string; tel: string; waarvoor: string }> }

export function watNu(niveau: number, discipline: string): WatNu | null {
  if (niveau < 2) return null;
  return {
    uitleg: niveau >= 3
      ? 'Emergency Warning is the highest level. If you are in or near this area you may be in danger. Read the official advice and act on it immediately.'
      : 'Watch and Act means there is a heightened threat and conditions can change. If you are in or near this area, read the official advice and start acting on it now.',
    bellen: [
      { nummer: '000', tel: 'tel:000', waarvoor: 'Life in danger: police, fire or ambulance' },
      // Landelijk nummer van de SES.
      ...(discipline === 'Storm'
        ? [{ nummer: '132 500', tel: 'tel:132500', waarvoor: 'SES, for help with flood or storm damage' }]
        : []),
    ],
  };
}
