/**
 * Die Schilfbucht: 24 x 14 Felder ueber dem Spielfeldbild (bilder/spielfeld.jpg).
 *
 * Das Bild ist fertig gemalt (Wald, See, Steg, Laterne). Hier steht nur, welches
 * Feld was ist - passend zu dem, was man auf dem Bild sieht. Felsen, Baumstumpf
 * und Nest kommen als eigene Sprites dazu.
 *
 *   #  gesperrt (Wald, Berge, tiefes Wasser, gemalte Felsen und Steg)
 *   .  Wiese        m  Schlamm        ~  Seichtwasser
 *   w  Waldweg: dunkler Waldrand, aus dem die Gegner kommen (begehbar, nicht bebaubar)
 *   F  grosser Fels   f  kleiner Fels   S  Baumstumpf   (feste Hindernisse)
 *   L  Hafenlaterne (Ziel)   N  Entennest
 */

export const SPALTEN = 24;
export const ZEILEN = 14;
/** Pixel pro Feld. Simulation und Zeichnen rechnen in diesen Spielfeld-Pixeln. */
export const FELD = 56;

const PLAN = [
  "########################",
  "########################",
  "########################",
  "########.......~~#######",
  "######......Fmm..#######",
  "####..............~#####",
  "###....F.........L~#####",
  "www..............N######",
  "###...............~~####",
  "###......S.........~####",
  "####..mmm.........~~####",
  "####..........f....~#~##",
  "wwww.................~~#",
  "####..................~#",
];

export const enum Gelaende {
  Wiese = 0,
  Schlamm = 1,
  Seicht = 2,
  Waldweg = 3,
  Gesperrt = 4,
}

export type PropArt = "fels_gross" | "fels_klein" | "baumstumpf" | "nest";

export interface Prop {
  art: PropArt;
  zelle: number;
}

export const ZIEL_X = 17;
export const ZIEL_Y = 6;
/** Eingaenge am linken Waldrand. Der zweite kommt erst ab Welle 15 dazu. */
export const EINGAENGE: ReadonlyArray<readonly [x: number, y: number]> = [
  [0, 7],
  [0, 12],
];

export function zelleVon(x: number, y: number): number {
  return y * SPALTEN + x;
}

export function mitte(c: number): { x: number; y: number } {
  const x = c % SPALTEN;
  const y = (c - x) / SPALTEN;
  return { x: (x + 0.5) * FELD, y: (y + 0.5) * FELD };
}

export function feldVon(px: number, py: number): number {
  const x = Math.floor(px / FELD);
  const y = Math.floor(py / FELD);
  if (x < 0 || y < 0 || x >= SPALTEN || y >= ZEILEN) return -1;
  return y * SPALTEN + x;
}

function lese(): { gelaende: Uint8Array; props: Prop[] } {
  const gelaende = new Uint8Array(SPALTEN * ZEILEN);
  const props: Prop[] = [];
  PLAN.forEach((zeile, y) => {
    if (zeile.length !== SPALTEN) throw new Error(`Karte: Zeile ${y} hat ${zeile.length} Zeichen`);
    for (let x = 0; x < SPALTEN; x++) {
      const c = zelleVon(x, y);
      const z = zeile[x]!;
      gelaende[c] =
        z === "." || z === "L" ? Gelaende.Wiese
        : z === "m" ? Gelaende.Schlamm
        : z === "~" ? Gelaende.Seicht
        : z === "w" ? Gelaende.Waldweg
        : Gelaende.Gesperrt;
      if (z === "F") props.push({ art: "fels_gross", zelle: c });
      if (z === "f") props.push({ art: "fels_klein", zelle: c });
      if (z === "S") props.push({ art: "baumstumpf", zelle: c });
      if (z === "N") props.push({ art: "nest", zelle: c });
    }
  });
  return { gelaende, props };
}

export const KARTE = lese();

/** Darf hier ein Turm stehen? (Gelaende allein, ohne Tuerme und Gegner) */
export function bebaubar(g: Gelaende): boolean {
  return g === Gelaende.Wiese || g === Gelaende.Schlamm;
}
