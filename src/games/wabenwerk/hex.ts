/**
 * Hex-Gitter mit flachen Sechsecken in versetzten Spalten ("odd-q"):
 * jede ungerade Spalte sitzt eine halbe Wabe tiefer - genau wie auf
 * der Karte im Hub und im Teaser.
 *
 * Gespeichert wird das Brett als Rechteck (spalte, reihe). Fuer Nachbarn und
 * fuer "welche Wabe liegt unter dem Finger" rechnen wir kurz in
 * Wuerfelkoordinaten (q, r, s mit q + r + s = 0) um - dort sind alle sechs
 * Richtungen gleich und Runden ist eindeutig.
 */

export interface Zelle {
  spalte: number;
  reihe: number;
}

/** Die sechs Nachbarn, getrennt fuer gerade und ungerade Spalten. */
const NACHBARN_GERADE: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [1, -1], [1, 0], [0, 1], [-1, 0], [-1, -1],
];
const NACHBARN_UNGERADE: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0],
];

/** Alle Nachbarn innerhalb des Bretts (am Rand weniger als sechs). */
export function nachbarn(spalte: number, reihe: number, spalten: number, reihen: number): Zelle[] {
  const tabelle = spalte % 2 === 0 ? NACHBARN_GERADE : NACHBARN_UNGERADE;
  const out: Zelle[] = [];
  for (const [ds, dr] of tabelle) {
    const s = spalte + ds;
    const r = reihe + dr;
    if (s >= 0 && s < spalten && r >= 0 && r < reihen) out.push({ spalte: s, reihe: r });
  }
  return out;
}

const WURZEL3 = Math.sqrt(3);

/** Mittelpunkt einer Wabe in Pixeln, bei Radius (Mitte bis Ecke) = groesse. */
export function zuPixel(spalte: number, reihe: number, groesse: number): { x: number; y: number } {
  return {
    x: groesse * 1.5 * spalte,
    y: groesse * WURZEL3 * (reihe + 0.5 * (spalte & 1)),
  };
}

/** Pixel (relativ zum Mittelpunkt von Wabe 0,0) -> Wabe. Kann ausserhalb des Bretts liegen. */
export function vonPixel(x: number, y: number, groesse: number): Zelle {
  // Pixel -> axial (gebrochen)
  const q = ((2 / 3) * x) / groesse;
  const r = ((-1 / 3) * x + (WURZEL3 / 3) * y) / groesse;
  // Wuerfel-Runden: die Achse mit dem groessten Fehler wird aus den anderen beiden berechnet.
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // axial -> odd-q
  const spalte = rq;
  const reihe = rr + (rq - (rq & 1)) / 2;
  return { spalte, reihe };
}

/** Gesamtgroesse des Bretts in Pixeln (von Kante zu Kante). */
export function brettMasse(spalten: number, reihen: number, groesse: number): { breite: number; hoehe: number } {
  return {
    breite: groesse * (1.5 * spalten + 0.5),
    hoehe: groesse * WURZEL3 * (reihen + (spalten > 1 ? 0.5 : 0)),
  };
}
