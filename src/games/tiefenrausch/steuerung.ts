/** Virtueller Stick fuer Touch: erscheint dort, wo der Daumen aufsetzt. */

const TOTZONE = 0.16;

/** Auslenkung in Pixeln -> Werte von -1 bis 1, mit Totzone in der Mitte. */
export function stickWerte(dx: number, dy: number, radius: number): { x: number; y: number } {
  const weit = Math.hypot(dx, dy) / radius;
  if (weit < TOTZONE) return { x: 0, y: 0 };
  const staerke = (Math.min(1, weit) - TOTZONE) / (1 - TOTZONE);
  return { x: (dx / radius / weit) * staerke, y: (dy / radius / weit) * staerke };
}
