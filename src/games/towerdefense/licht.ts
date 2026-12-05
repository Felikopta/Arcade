/**
 * Lichtkarte: wie hell ist jedes Feld?
 *
 * Jede Lichtquelle leuchtet in einem Radius (in Feldern). Im Kern ist es 3 hell,
 * dann 2, am Rand 1. Mehrere Lichter addieren sich, aber hoechstens bis 5.
 *   Abstand <= Radius / 2      -> 3
 *   Abstand <= Radius * 3 / 4  -> 2
 *   Abstand <= Radius          -> 1
 */

export const MAX_HELL = 5;

export interface Lichtquelle {
  x: number;
  y: number;
  radius: number;
}

/** Helligkeit eines Lichts im Abstand d (in Feldern). */
export function helligkeit(radius: number, d: number): number {
  if (radius <= 0 || d > radius) return 0;
  if (d <= radius / 2) return 3;
  if (d <= (radius * 3) / 4) return 2;
  return 1;
}

export function berechneLicht(breite: number, hoehe: number, quellen: readonly Lichtquelle[]): Uint8Array {
  const hell = new Uint8Array(breite * hoehe);
  for (const q of quellen) {
    const r = Math.ceil(q.radius);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = q.x + dx;
        const y = q.y + dy;
        if (x < 0 || y < 0 || x >= breite || y >= hoehe) continue;
        const h = helligkeit(q.radius, Math.hypot(dx, dy));
        if (h === 0) continue;
        const c = y * breite + x;
        hell[c] = Math.min(MAX_HELL, hell[c]! + h);
      }
    }
  }
  return hell;
}
