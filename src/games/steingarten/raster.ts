/** Das 9x9-Feld als flache Liste mit 81 Zahlen, 0 = leer. */
export type Raster = number[];

export function lies(text: string): Raster {
  return [...text].map((ch) => (ch === "." || ch === "0" ? 0 : Number(ch)));
}

export function zeile(i: number): number {
  return Math.floor(i / 9);
}
export function spalte(i: number): number {
  return i % 9;
}
export function block(i: number): number {
  return Math.floor(zeile(i) / 3) * 3 + Math.floor(spalte(i) / 3);
}

/** Darf n auf Feld i, ohne dass es in Zeile, Spalte oder Block schon vorkommt? */
export function kannSetzen(raster: Raster, i: number, n: number): boolean {
  const r = zeile(i);
  const c = spalte(i);
  const br = r - (r % 3);
  const bc = c - (c % 3);
  for (let k = 0; k < 9; k++) {
    if (raster[r * 9 + k] === n) return false;
    if (raster[k * 9 + c] === n) return false;
    if (raster[(br + Math.floor(k / 3)) * 9 + bc + (k % 3)] === n) return false;
  }
  return true;
}

/** Liegen zwei verschiedene Felder in derselben Zeile, Spalte oder demselben Block? */
export function istNachbar(a: number, b: number): boolean {
  return a !== b && (zeile(a) === zeile(b) || spalte(a) === spalte(b) || block(a) === block(b));
}

/** Alle 27 Einheiten (9 Zeilen, 9 Spalten, 9 Bloecke) als Feldnummern. */
export const EINHEITEN: number[][] = (() => {
  const out: number[][] = [];
  for (let r = 0; r < 9; r++) out.push(Array.from({ length: 9 }, (_, k) => r * 9 + k));
  for (let c = 0; c < 9; c++) out.push(Array.from({ length: 9 }, (_, k) => k * 9 + c));
  for (let b = 0; b < 9; b++) {
    const br = Math.floor(b / 3) * 3;
    const bc = (b % 3) * 3;
    out.push(Array.from({ length: 9 }, (_, k) => (br + Math.floor(k / 3)) * 9 + bc + (k % 3)));
  }
  return out;
})();
