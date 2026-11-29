/**
 * Die sieben Steine und das Super Rotation System (SRS).
 *
 * Koordinaten wie auf dem Canvas: x nach rechts, y nach UNTEN. Die offiziellen
 * SRS-Tabellen rechnen mit y nach oben - beim Eintragen der Kicks unten ist das
 * Vorzeichen von y deshalb schon umgedreht.
 *
 * Reine Daten und Rechnerei, kein Canvas. Getestet in tests/tetris.test.ts.
 */

export type Art = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
export const ARTEN: readonly Art[] = ["I", "O", "T", "S", "Z", "J", "L"];

/** 0 = Startlage, 1 = rechts gedreht (R), 2 = auf dem Kopf, 3 = links gedreht (L) */
export type Drehung = 0 | 1 | 2 | 3;

export type Zelle = readonly [x: number, y: number];

interface Form {
  /** Kantenlaenge der Box, in der der Stein gedreht wird */
  box: number;
  /** Zellen in der Startlage, relativ zur linken oberen Ecke der Box */
  zellen: Zelle[];
}

const FORMEN: Record<Art, Form> = {
  I: { box: 4, zellen: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  O: { box: 2, zellen: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  T: { box: 3, zellen: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  S: { box: 3, zellen: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  Z: { box: 3, zellen: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  J: { box: 3, zellen: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  L: { box: 3, zellen: [[2, 0], [0, 1], [1, 1], [2, 1]] },
};

/** Eine Vierteldrehung im Uhrzeigersinn innerhalb der Box. */
function drehe(zellen: Zelle[], box: number): Zelle[] {
  return zellen.map(([x, y]) => [box - 1 - y, x] as const);
}

/** Alle vier Lagen jedes Steins, einmal vorab ausgerechnet. */
const LAGEN: Record<Art, Zelle[][]> = Object.fromEntries(
  ARTEN.map((art) => {
    const { box, zellen } = FORMEN[art];
    const lagen = [zellen];
    for (let i = 1; i < 4; i++) lagen.push(drehe(lagen[i - 1]!, box));
    return [art, lagen];
  }),
) as Record<Art, Zelle[][]>;

export function zellenVon(art: Art, drehung: Drehung): Zelle[] {
  return LAGEN[art][drehung]!;
}

export function boxVon(art: Art): number {
  return FORMEN[art].box;
}

// ------------------------------------------------------------- Wall-Kicks

/**
 * Klemmt eine Drehung, probiert SRS der Reihe nach diese fuenf Verschiebungen.
 * Die erste, bei der der Stein frei ist, gewinnt. Schluessel: "von>nach".
 * (y hier schon nach unten - in den SRS-Tabellen steht jeweils das Gegenteil.)
 */
type Kicks = Record<string, Zelle[]>;

const KICKS_JLSTZ: Kicks = {
  "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const KICKS_I: Kicks = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

export function kicksFuer(art: Art, von: Drehung, nach: Drehung): Zelle[] {
  if (art === "O") return [[0, 0]]; // das O dreht sich, ohne sich zu bewegen
  const tabelle = art === "I" ? KICKS_I : KICKS_JLSTZ;
  return tabelle[`${von}>${nach}`] ?? [[0, 0]];
}

// ------------------------------------------------------------------ 7-Bag

/**
 * Der Zufallsgenerator von modernem Tetris: alle sieben Steine kommen in einen
 * Beutel, werden gemischt und der Reihe nach gezogen. Erst wenn der Beutel leer
 * ist, gibt es einen neuen. Dadurch wartet man nie laenger als 12 Steine auf ein I.
 */
export class Beutel {
  private readonly vorrat: Art[] = [];

  constructor(private readonly zufall: () => number = Math.random) {}

  ziehe(): Art {
    if (this.vorrat.length === 0) this.nachfuellen();
    return this.vorrat.shift()!;
  }

  /** Die naechsten n Steine, ohne sie zu ziehen (fuer die Vorschau). */
  vorschau(n: number): Art[] {
    while (this.vorrat.length < n) this.nachfuellen();
    return this.vorrat.slice(0, n);
  }

  private nachfuellen(): void {
    const neu = [...ARTEN];
    // Fisher-Yates: jede Reihenfolge gleich wahrscheinlich
    for (let i = neu.length - 1; i > 0; i--) {
      const j = Math.floor(this.zufall() * (i + 1));
      [neu[i], neu[j]] = [neu[j]!, neu[i]!];
    }
    this.vorrat.push(...neu);
  }
}
