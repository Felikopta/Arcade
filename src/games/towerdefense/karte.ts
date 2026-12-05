/**
 * Die Karten: 24 x 14 Felder ueber einem fertig gemalten Spielfeldbild.
 *
 * Das Bild zeigt alles (Wald, Wasser, Eis, Laterne). Hier steht nur, welches
 * Feld was ist - passend zu dem, was man auf dem Bild sieht. Felsen, Baumstumpf
 * und Nest kommen als eigene Sprites dazu.
 *
 *   #  gesperrt (Wald, Berge, tiefes Wasser, gemalte Felsen, Steg, Eisloch)
 *   .  Wiese / Schneewiese          m  Schlamm (Schilfbucht)
 *   ~  Seichtwasser / Schneewehe    i  duennes Eis (Eisloch)
 *   w  Waldweg: Rand, aus dem die Gegner kommen (begehbar, nicht bebaubar)
 *   F  grosser Fels   f  kleiner Fels   S  Baumstumpf   (feste Hindernisse)
 *   L  Laterne (Ziel)   N  Entennest
 */

export const SPALTEN = 24;
export const ZEILEN = 14;
/** Pixel pro Feld. Simulation und Zeichnen rechnen in diesen Spielfeld-Pixeln. */
export const FELD = 56;

export const enum Gelaende {
  Wiese = 0,
  Schlamm = 1,
  Seicht = 2,
  Waldweg = 3,
  Gesperrt = 4,
  /** duennes Eis: nicht bebaubar, leichte Gegner rutschen schneller, schwere brechen fast ein */
  Eis = 5,
}

export type PropArt = "fels_gross" | "fels_klein" | "baumstumpf" | "nest";

export interface Prop {
  art: PropArt;
  zelle: number;
}

export type KartenId = "schilfbucht" | "eisloch" | "wiese";

export interface KartenDef {
  id: KartenId;
  name: string;
  /** eine Zeile fuer die Kartenwahl */
  untertitel: string;
  /** Unterordner in bilder/ mit eigenen Bildern; was dort fehlt, kommt aus bilder/ selbst */
  skin: string | null;
  /** "nacht": blaue Stunde mit warmen Lichtkreisen, "tag": heller Wintertag */
  stimmung: "nacht" | "tag";
  plan: readonly string[];
  /** Eingaenge (Feld x, y). Der zweite kommt erst ab Welle 15 dazu. */
  eingaenge: ReadonlyArray<readonly [x: number, y: number]>;
  /** Wo die gemalte Laterne leuchtet, in Feldern */
  laterne: { x: number; y: number };
  /** Wo zwischen den Wellen Enten schwimmen (Spielfeld-Pixel) */
  seeEnten: { x: number; y: number; bahn: number; anzahl: number };
  /** Ueberschrift der Einfuehrung vor Welle 1 */
  auftrag: string;
  /** Hinweis, wenn ab Welle 15 der zweite Eingang aufgeht */
  zweiterEingang: string;
  /** Text bei Sieg */
  sieg: string;
  /** Breiter Eingang: alle w-Felder bilden eine grosse Oeffnung, jeder Gegner startet irgendwo darin */
  breiterEingang?: boolean;
}

export interface Karte extends KartenDef {
  gelaende: Uint8Array;
  /** Felder der grossen Oeffnung (leer, wenn die Karte feste Eingaenge hat) */
  bereich: number[];
  props: Prop[];
  ziel: number;
  starts: number[];
}

const SCHILFBUCHT: KartenDef = {
  id: "schilfbucht",
  name: "Schilfbucht",
  untertitel: "Blaue Stunde am See, Schlamm bremst",
  skin: null,
  stimmung: "nacht",
  plan: [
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
  ],
  eingaenge: [
    [0, 7],
    [0, 12],
  ],
  laterne: { x: 17.62, y: 5.85 },
  seeEnten: { x: 1130, y: 238, bahn: 150, anzahl: 3 },
  auftrag: "Schütze die Laterne am Steg!",
  zweiterEingang: "Ab jetzt kommen sie auch von unten links!",
  sieg: "Das Ufer ist sicher!",
};

const EISLOCH: KartenDef = {
  id: "eisloch",
  name: "Eisloch",
  untertitel: "Sonniger Wintertag, dünnes Eis",
  skin: "winter",
  stimmung: "tag",
  plan: [
    "########################",
    "########################",
    "##########www.##########",
    "######....F......#######",
    "www..f.............#####",
    "###.....iiiiiii.....####",
    "###....iiiiiiiii....####",
    "####...iiiiiiiiiii#L.###",
    "####...iiiiiiiiii##N####",
    "####....iiiiiiii....####",
    "####.S....iiii....f..###",
    "####..~~~......~~...####",
    "#####.~~...f....#.######",
    "##########......########",
  ],
  eingaenge: [
    [0, 4],
    [11, 2],
  ],
  laterne: { x: 19.62, y: 6.9 },
  seeEnten: { x: 998, y: 462, bahn: 26, anzahl: 2 },
  auftrag: "Schütze die Laterne am Eisloch!",
  zweiterEingang: "Ab jetzt kommen sie auch von den Bergen oben!",
  sieg: "Das Eisloch ist sicher!",
};

const WIESE: KartenDef = {
  id: "wiese",
  name: "Offene Wiese",
  untertitel: "Weites Ufer, sie kommen von überall",
  skin: "wiese",
  stimmung: "nacht",
  plan: [
    "########################",
    "######.............#####",
    "w.....................##",
    "w.......f..............#",
    "w......................#",
    "w.............F........#",
    "w...................L..#",
    "w...S...............N..#",
    "w......................#",
    "w...........f..........#",
    "w......................#",
    "w....~~................#",
    "####.~~~.........#######",
    "########################",
  ],
  eingaenge: [[0, 7]],
  laterne: { x: 20.5, y: 5.9 },
  seeEnten: { x: 1170, y: 690, bahn: 60, anzahl: 0 },
  auftrag: "Halte die offene Wiese!",
  zweiterEingang: "",
  sieg: "Die Wiese ist sicher!",
  breiterEingang: true,
};

export const KARTEN_DEFS: Record<KartenId, KartenDef> = { schilfbucht: SCHILFBUCHT, eisloch: EISLOCH, wiese: WIESE };
export const KARTEN_REIHENFOLGE: readonly KartenId[] = ["schilfbucht", "eisloch", "wiese"];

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

function baue(def: KartenDef): Karte {
  const gelaende = new Uint8Array(SPALTEN * ZEILEN);
  const props: Prop[] = [];
  let ziel = -1;
  if (def.plan.length !== ZEILEN) throw new Error(`Karte ${def.id}: ${def.plan.length} Zeilen`);
  def.plan.forEach((zeile, y) => {
    if (zeile.length !== SPALTEN) throw new Error(`Karte ${def.id}: Zeile ${y} hat ${zeile.length} Zeichen`);
    for (let x = 0; x < SPALTEN; x++) {
      const c = zelleVon(x, y);
      const z = zeile[x]!;
      gelaende[c] =
        z === "." || z === "L" ? Gelaende.Wiese
        : z === "m" ? Gelaende.Schlamm
        : z === "~" ? Gelaende.Seicht
        : z === "w" ? Gelaende.Waldweg
        : z === "i" ? Gelaende.Eis
        : Gelaende.Gesperrt;
      if (z === "F") props.push({ art: "fels_gross", zelle: c });
      if (z === "f") props.push({ art: "fels_klein", zelle: c });
      if (z === "S") props.push({ art: "baumstumpf", zelle: c });
      if (z === "N") props.push({ art: "nest", zelle: c });
      if (z === "L") ziel = c;
    }
  });
  if (ziel < 0) throw new Error(`Karte ${def.id}: keine Laterne (L)`);
  const starts = def.eingaenge.map(([x, y]) => zelleVon(x, y));
  const bereich: number[] = [];
  if (def.breiterEingang) for (let c = 0; c < gelaende.length; c++) if (gelaende[c] === Gelaende.Waldweg) bereich.push(c);
  for (const s of starts) if (gelaende[s] === Gelaende.Gesperrt) throw new Error(`Karte ${def.id}: Eingang ${s} gesperrt`);
  return { ...def, gelaende, props, ziel, starts, bereich };
}

const CACHE = new Map<KartenId, Karte>();

export function karte(id: KartenId): Karte {
  let k = CACHE.get(id);
  if (!k) {
    k = baue(KARTEN_DEFS[id]);
    CACHE.set(id, k);
  }
  return k;
}

/** Die erste Karte (Schilfbucht): Standard fuer Tests und Leistungstest. */
export const KARTE = karte("schilfbucht");

/** Darf hier ein Turm stehen? (Gelaende allein, ohne Tuerme und Gegner) */
export function bebaubar(g: Gelaende): boolean {
  return g === Gelaende.Wiese || g === Gelaende.Schlamm;
}
