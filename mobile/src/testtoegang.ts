/**
 * Test access for the review of Google Play (01-01-2027).
 *
 * With the full paywall (muurRegels.ts) a new install shows nothing without a
 * subscription, and a Google reviewer may not buy anything or start a trial.
 * Play rejected 112 Meldingen for exactly that on 27-10-2026 ("App content is
 * restricted by a paywall"). So: "Enter test code" on the locked screen, and a
 * valid code opens the whole app on this phone for 30 days. The steps and the
 * code are in the Play Console under App content, App access.
 *
 * Android only: Apple does not allow codes that unlock content (3.1.1), and
 * its reviewers use a sandbox purchase.
 *
 * The app holds only the SHA-256 of the code, the same code as 112 Meldingen.
 * A new code means a new hash here, a new build and the Play Console.
 */

/** SHA-256 of the normalised code (no dashes, upper case). */
export const TESTCODE_HASH = 'd39856fb5df934c8ba172d3b7aeac55117c68ecb4392d10622022fe1e83ae903';
/** After this date the code no longer works, not in this build either. */
export const TESTCODE_GELDIG_TOT = Date.parse('2027-06-30T23:59:59Z');
/** How long a valid code opens the app on this phone. */
export const TESTTOEGANG_DUUR_MS = 30 * 24 * 3600 * 1000;

export function normaliseer(code: string): string {
  return code.replace(/[\s-]+/g, '').toUpperCase();
}

export function codeKlopt(code: string, nu = Date.now(), hash = TESTCODE_HASH, geldigTot = TESTCODE_GELDIG_TOT): boolean {
  const n = normaliseer(code);
  return n.length >= 8 && nu <= geldigTot && sha256Hex(n) === hash;
}

/** Until when a valid code entered now gives access. */
export function toegangTot(nu = Date.now()): number {
  return nu + TESTTOEGANG_DUUR_MS;
}

// SHA-256 (FIPS 180-4) for short ASCII texts; no native module needed.
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(tekst: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst.charCodeAt(i);
    if (c > 0x7f) return ''; // never equals a hash
    bytes.push(c);
  }
  const bitLengte = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLengte >>> (i * 8)) & 0xff);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let blok = 0; blok < bytes.length; blok += 64) {
    for (let i = 0; i < 16; i++) {
      const j = blok + i * 4;
      w[i] = ((bytes[j]! << 24) | (bytes[j + 1]! << 16) | (bytes[j + 2]! << 8) | bytes[j + 3]!) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0; h[1] = (h[1]! + b) >>> 0; h[2] = (h[2]! + c) >>> 0; h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0; h[5] = (h[5]! + f) >>> 0; h[6] = (h[6]! + g) >>> 0; h[7] = (h[7]! + hh) >>> 0;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}
