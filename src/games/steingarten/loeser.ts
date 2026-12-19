import { EINHEITEN, block, kannSetzen, spalte, zeile, type Raster } from "./raster";

/** Sucht die leere Zelle mit den wenigsten moeglichen Zahlen. */
function besteLeere(raster: Raster): { index: number; kandidaten: number[] } | null {
  let best: { index: number; kandidaten: number[] } | null = null;
  for (let i = 0; i < 81; i++) {
    if (raster[i] !== 0) continue;
    const kandidaten: number[] = [];
    for (let n = 1; n <= 9; n++) if (kannSetzen(raster, i, n)) kandidaten.push(n);
    if (!best || kandidaten.length < best.kandidaten.length) {
      best = { index: i, kandidaten };
      if (kandidaten.length <= 1) break;
    }
  }
  return best;
}

/** Zaehlt Loesungen, hoert aber bei `limit` auf: "genau eine?" ist limit = 2. */
export function zaehleLoesungen(raster: Raster, limit = 2): number {
  const zelle = besteLeere(raster);
  if (!zelle) return 1;
  let anzahl = 0;
  for (const n of zelle.kandidaten) {
    raster[zelle.index] = n;
    anzahl += zaehleLoesungen(raster, limit - anzahl);
    raster[zelle.index] = 0;
    if (anzahl >= limit) break;
  }
  return anzahl;
}

/** Fuellt das Raster mit der (einzigen) Loesung. Gibt false zurueck, wenn es keine gibt. */
export function loese(raster: Raster): boolean {
  const zelle = besteLeere(raster);
  if (!zelle) return true;
  for (const n of zelle.kandidaten) {
    raster[zelle.index] = n;
    if (loese(raster)) return true;
    raster[zelle.index] = 0;
  }
  return false;
}

/**
 * Laesst sich das Raster allein mit "einzig moeglicher Zahl im Feld" und
 * "einziger Platz fuer die Zahl in Zeile/Spalte/Block" loesen? Dann braucht
 * niemand zu raten - das ist, was wir "leicht" nennen.
 */
export function loesbarMitEinzelnen(start: Raster): boolean {
  const g = [...start];
  for (;;) {
    const zeilen = new Array<number>(9).fill(0);
    const spalten = new Array<number>(9).fill(0);
    const bloecke = new Array<number>(9).fill(0);
    for (let i = 0; i < 81; i++) {
      const n = g[i]!;
      if (n === 0) continue;
      const bit = 1 << (n - 1);
      zeilen[zeile(i)]! |= bit;
      spalten[spalte(i)]! |= bit;
      bloecke[block(i)]! |= bit;
    }
    const kand = new Array<number>(81).fill(0);
    let leer = 0;
    let gesetzt = false;
    for (let i = 0; i < 81; i++) {
      if (g[i] !== 0) continue;
      leer++;
      const m = 511 & ~(zeilen[zeile(i)]! | spalten[spalte(i)]! | bloecke[block(i)]!);
      if (m === 0) return false;
      kand[i] = m;
      if ((m & (m - 1)) === 0) {
        g[i] = Math.log2(m) + 1;
        gesetzt = true;
      }
    }
    if (leer === 0) return true;
    if (gesetzt) continue;

    for (const einheit of EINHEITEN) {
      for (let n = 1; n <= 9; n++) {
        const bit = 1 << (n - 1);
        let platz = -1;
        let anzahl = 0;
        for (const i of einheit) {
          if (g[i] === n) {
            anzahl = -1;
            break;
          }
          if (g[i] === 0 && (kand[i]! & bit) !== 0) {
            anzahl++;
            platz = i;
          }
        }
        if (anzahl === 1) {
          g[platz] = n;
          gesetzt = true;
        }
      }
      if (gesetzt) break;
    }
    if (!gesetzt) return false;
  }
}
