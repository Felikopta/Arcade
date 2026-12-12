/**
 * Zufall mit Seed: dieselbe Zahl ergibt dasselbe Brett, auf jedem Rechner.
 * Darauf baut die Tageswabe - alle bekommen am selben Tag dieselbe Wabe.
 */

/** Text -> 32-Bit-Zahl (FNV-1a). */
export function seedAusText(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: klein, schnell, gut genug fuer Spiele. Liefert Zahlen in [0, 1). */
export function zufall(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** "2026-12-12" in Ortszeit - der Tag der Tageswabe. */
export function tagesSchluessel(d = new Date()): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
