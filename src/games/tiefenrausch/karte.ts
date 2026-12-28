/**
 * Karte des Korallenlabyrinths: Text rein, Gitter und Startpunkte raus.
 *
 *   #  Wand            S  Start             X  Ausgang (sitzt in der Wand)
 *   o  Schatz          b  Akkuzelle         F  Anglerfisch
 *   q  Qualle          p  Plankton          A B C  Landmark der Zone 0, 1, 2
 */

export interface Punkt {
  x: number;
  y: number;
}

export interface Landmark extends Punkt {
  zone: number;
}

export interface Karte {
  breite: number;
  hoehe: number;
  /** 0 = Wasser, 1 = Wand, 2 = Landmark: man sieht daran vorbei, schwimmt aber nicht durch */
  waende: Uint8Array;
  /** Dinge stehen in der Mitte ihrer Zelle */
  start: Punkt;
  ausgang: Punkt | null;
  schaetze: Punkt[];
  akkus: Punkt[];
  fische: Punkt[];
  quallen: Punkt[];
  plankton: Punkt[];
  landmarks: Landmark[];
}

/** Korallengarten, versunkener Tempel, Wrack - von links nach rechts. */
export const ZONEN = ["Korallengarten", "Versunkener Tempel", "Schiffswrack"] as const;

export function zoneVon(karte: Karte, x: number): number {
  return Math.min(2, Math.max(0, Math.floor((x / karte.breite) * 3)));
}

export function leseKarte(zeilen: string[]): Karte {
  const breite = zeilen[0]!.length;
  const hoehe = zeilen.length;
  const karte: Karte = {
    breite,
    hoehe,
    waende: new Uint8Array(breite * hoehe),
    start: { x: 1.5, y: 1.5 },
    ausgang: null,
    schaetze: [],
    akkus: [],
    fische: [],
    quallen: [],
    plankton: [],
    landmarks: [],
  };

  zeilen.forEach((zeile, y) => {
    if (zeile.length !== breite) throw new Error(`Kartenzeile ${y} ist ${zeile.length} statt ${breite} breit`);
    [...zeile].forEach((zeichen, x) => {
      const p = { x: x + 0.5, y: y + 0.5 };
      if (zeichen === "#" || zeichen === "X") karte.waende[y * breite + x] = 1;
      if (zeichen === "S") karte.start = p;
      else if (zeichen === "X") karte.ausgang = p;
      else if (zeichen === "o") karte.schaetze.push(p);
      else if (zeichen === "b") karte.akkus.push(p);
      else if (zeichen === "F") karte.fische.push(p);
      else if (zeichen === "q") karte.quallen.push(p);
      else if (zeichen === "p") karte.plankton.push(p);
      else if ("ABC".includes(zeichen)) {
        karte.landmarks.push({ ...p, zone: "ABC".indexOf(zeichen) });
        karte.waende[y * breite + x] = 2;
      }
    });
  });
  return karte;
}

/** Ausserhalb der Karte ist alles Wand. */
export function istWand(karte: Karte, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= karte.breite || y >= karte.hoehe) return true;
  return karte.waende[y * karte.breite + x] === 1;
}

/** Kann man hier schwimmen? */
export function istFrei(karte: Karte, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < karte.breite && y < karte.hoehe && karte.waende[y * karte.breite + x] === 0;
}

/** Schritte von (zielX, zielY) zu jeder Zelle, -1 = nicht erreichbar (Breitensuche). */
export function wegfeld(karte: Karte, zielX: number, zielY: number, feld: Int16Array = new Int16Array(karte.breite * karte.hoehe)): Int16Array {
  feld.fill(-1);
  if (!istFrei(karte, zielX, zielY)) return feld;
  const b = karte.breite;
  const schlange = [zielY * b + zielX];
  feld[schlange[0]!] = 0;
  for (let kopf = 0; kopf < schlange.length; kopf++) {
    const i = schlange[kopf]!;
    const x = i % b;
    const y = (i - x) / b;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      const n = ny * b + nx;
      if (!istFrei(karte, nx, ny) || feld[n] !== -1) continue;
      feld[n] = feld[i]! + 1;
      schlange.push(n);
    }
  }
  return feld;
}

export const KORALLENLABYRINTH = leseKarte([
  "###########################",
  "#o....#o.....q#.b.#.#....o#",
  "#.#F#b#.###.#.#.#.#.#.###.#",
  "#.#.#.#.#b.p#..p#.#.......#",
  "#.#.#.#.#.#######.#.....#.#",
  "#.#....q#.q...#.p....C..#.#",
  "#.#.....#####F#####....F#.#",
  "#.#..A..#.p.#....q#q....#.#",
  "#.#.....#.#.#####.#####p#b#",
  "#..q....p.#....q..#...#...#",
  "####p######.....###.#.###.#",
  "#.p.....#....B...b..#o..#q#",
  "#.#####b#.#.....#######.#.#",
  "#.#o....#q#F.......o#...#F#",
  "#.#.#####.#########.#.###.#",
  "#S#..p.....b.....q....#.p.#",
  "#######################X###",
]);
