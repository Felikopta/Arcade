/**
 * Wegkarte mit Kosten pro Feld: Dijkstra vom Ziel aus, acht Richtungen.
 *
 * Wie src/shared/flowfield.ts, nur dass jedes Feld einen eigenen Preis hat:
 * Gelaende plus Helligkeit mal Lichtscheu. Ein Schritt auf ein Feld kostet
 * 10 (gerade) bzw. 14 (schraeg) mal dessen Preis. Jeder Gegnertyp bekommt so
 * seine eigene Karte und damit seinen eigenen Weg.
 *
 * Schraeg geht es nur, wenn beide angrenzenden geraden Felder begehbar sind,
 * sonst schluepft ein Gegner zwischen zwei Tuermen durch die Ecke.
 */

export const GERADE = 10;
export const SCHRAEG = 14;
export const UNERREICHBAR = -1;
/** Preis fuer ein Feld, das gar nicht betreten werden kann. */
export const GESPERRT = -1;

const RICHTUNGEN: ReadonlyArray<readonly [dx: number, dy: number, basis: number]> = [
  [1, 0, GERADE],
  [-1, 0, GERADE],
  [0, 1, GERADE],
  [0, -1, GERADE],
  [1, 1, SCHRAEG],
  [1, -1, SCHRAEG],
  [-1, 1, SCHRAEG],
  [-1, -1, SCHRAEG],
];

export interface Kostenfeld {
  breite: number;
  hoehe: number;
  /** Preis pro Feld (ganze Zahl >= 1) oder GESPERRT */
  preis: Int32Array;
}

function frei(k: Kostenfeld, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < k.breite && y < k.hoehe && k.preis[y * k.breite + x]! !== GESPERRT;
}

function nachbarn(k: Kostenfeld, c: number, besuche: (n: number, basis: number) => void): void {
  const x = c % k.breite;
  const y = (c - x) / k.breite;
  for (const [dx, dy, basis] of RICHTUNGEN) {
    const nx = x + dx;
    const ny = y + dy;
    if (!frei(k, nx, ny)) continue;
    if (dx !== 0 && dy !== 0 && !(frei(k, x + dx, y) && frei(k, x, y + dy))) continue;
    besuche(ny * k.breite + nx, basis);
  }
}

/** Restkosten jedes Feldes bis zum Ziel. Gesperrte und abgeschnittene Felder: UNERREICHBAR. */
export function baueWegkarte(k: Kostenfeld, ziel: number): Int32Array {
  const dist = new Int32Array(k.breite * k.hoehe).fill(UNERREICHBAR);
  if (k.preis[ziel] === GESPERRT) return dist;
  const heap = new MinHeap();
  dist[ziel] = 0;
  heap.push(ziel, 0);
  while (heap.size > 0) {
    const [c, d] = heap.pop();
    if (d !== dist[c]) continue;
    // Wer von n nach c geht, zahlt den Preis von c
    const preis = k.preis[c]!;
    nachbarn(k, c, (n, basis) => {
      const neu = d + basis * preis;
      const alt = dist[n]!;
      if (alt === UNERREICHBAR || neu < alt) {
        dist[n] = neu;
        heap.push(n, neu);
      }
    });
  }
  return dist;
}

/** Naechstes Feld auf dem guenstigsten Weg. c selbst am Ziel, UNERREICHBAR ohne Weg. */
export function naechstesFeld(k: Kostenfeld, dist: Int32Array, c: number): number {
  const eigene = dist[c]!;
  if (eigene === UNERREICHBAR) return UNERREICHBAR;
  if (eigene === 0) return c;
  let beste = UNERREICHBAR;
  let besterWert = Infinity;
  nachbarn(k, c, (n, basis) => {
    const d = dist[n]!;
    if (d === UNERREICHBAR) return;
    const wert = d + basis * k.preis[n]!;
    if (wert < besterWert) {
      besterWert = wert;
      beste = n;
    }
  });
  return beste;
}

/** Der ganze Weg von start bis zum Ziel als Feldliste (leer, wenn es keinen gibt). */
export function wegVon(k: Kostenfeld, dist: Int32Array, start: number): number[] {
  const weg: number[] = [];
  let c = start;
  for (let i = 0; i < k.breite * k.hoehe; i++) {
    if (dist[c] === UNERREICHBAR) return [];
    weg.push(c);
    if (dist[c] === 0) return weg;
    c = naechstesFeld(k, dist, c);
  }
  return weg;
}

class MinHeap {
  private felder: number[] = [];
  private werte: number[] = [];

  get size(): number {
    return this.felder.length;
  }

  push(feld: number, wert: number): void {
    this.felder.push(feld);
    this.werte.push(wert);
    let i = this.felder.length - 1;
    while (i > 0) {
      const e = (i - 1) >> 1;
      if (this.werte[e]! <= wert) break;
      this.tausche(i, e);
      i = e;
    }
  }

  pop(): [number, number] {
    const oben: [number, number] = [this.felder[0]!, this.werte[0]!];
    const f = this.felder.pop()!;
    const w = this.werte.pop()!;
    if (this.felder.length > 0) {
      this.felder[0] = f;
      this.werte[0] = w;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let k = i;
        if (l < this.werte.length && this.werte[l]! < this.werte[k]!) k = l;
        if (r < this.werte.length && this.werte[r]! < this.werte[k]!) k = r;
        if (k === i) break;
        this.tausche(i, k);
        i = k;
      }
    }
    return oben;
  }

  private tausche(a: number, b: number): void {
    [this.felder[a], this.felder[b]] = [this.felder[b]!, this.felder[a]!];
    [this.werte[a], this.werte[b]] = [this.werte[b]!, this.werte[a]!];
  }
}
