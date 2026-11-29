/**
 * Die Spielregeln von Tetris - ohne Canvas, ohne Tastatur, ohne Browser.
 *
 * index.ts uebersetzt Tasten in Befehle (links, drehen, fallenlassen ...) und
 * ruft schritt() mit der vergangenen Zeit auf. Was dabei passiert (Reihen weg,
 * Level hoch, Game Over), landet in "ereignisse" - daran haengen Effekte und Erfolge.
 *
 * Die drei Techniken dieser Woche stecken hier:
 *  - SRS: Drehen mit Wall-Kicks (siehe steine.ts)
 *  - 7-Bag: der faire Zufall (siehe steine.ts)
 *  - Lock-Delay: ein Stein am Boden rastet erst nach einer halben Sekunde ein,
 *    und jede Bewegung schenkt ihm neue Zeit - aber hoechstens 15-mal.
 */

import { Beutel, kicksFuer, zellenVon, type Art, type Drehung, type Zelle } from "./steine";

export const SPALTEN = 10;
/** 20 sichtbare Reihen plus 2 versteckte oben, in denen neue Steine erscheinen */
export const REIHEN = 22;
export const VERSTECKT = 2;

export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;
/** So viel schneller faellt der Stein, solange "runter" gehalten wird */
export const SOFT_DROP_FAKTOR = 20;
export const VORSCHAU = 5;

/** null = leer, sonst die Art des Steins, der hier eingerastet ist (fuer die Farbe) */
export type Feld = (Art | null)[][];

export interface Stein {
  art: Art;
  drehung: Drehung;
  /** linke obere Ecke der Dreh-Box auf dem Feld */
  x: number;
  y: number;
}

export type TSpin = "keiner" | "mini" | "voll";

export type Ereignis =
  | {
      art: "reihen";
      /** Feld-Reihen (0 = ganz oben, inklusive versteckter), die gerade verschwunden sind */
      reihen: number[];
      tspin: TSpin;
      backToBack: boolean;
      combo: number;
      perfekt: boolean;
      punkte: number;
    }
  | { art: "tspin"; tspin: TSpin; punkte: number } // T-Spin ohne Reihe
  | { art: "eingerastet"; zellen: Zelle[]; hardDrop: number }
  | { art: "level"; level: number }
  | { art: "gameOver" };

/** Sekunden pro Reihe im Level - die Formel aus den offiziellen Tetris-Richtlinien. */
export function fallzeit(level: number): number {
  const l = Math.min(Math.max(level, 1), 20);
  return Math.pow(0.8 - (l - 1) * 0.007, l - 1);
}

const PUNKTE_REIHEN = [0, 100, 300, 500, 800];
const PUNKTE_TSPIN = [400, 800, 1200, 1600];
const PUNKTE_TSPIN_MINI = [100, 200, 400];
// Annahme: Bonus fuer ein komplett leeres Feld, nach Anzahl Reihen
const PUNKTE_PERFEKT = [0, 800, 1200, 1800, 2000];

export function leeresFeld(): Feld {
  return Array.from({ length: REIHEN }, () => Array<Art | null>(SPALTEN).fill(null));
}

/** Absolute Feld-Koordinaten der vier Zellen eines Steins. */
export function zellenAufFeld(stein: Stein): Zelle[] {
  return zellenVon(stein.art, stein.drehung).map(([x, y]) => [stein.x + x, stein.y + y] as const);
}

/**
 * Passt der Stein hierhin? Ueber dem Feld (y < 0) ist Luft - dorthin darf ein
 * Kick einen Stein schieben. Seitlich und unten ist Wand.
 */
export function passt(feld: Feld, stein: Stein): boolean {
  for (const [x, y] of zellenAufFeld(stein)) {
    if (x < 0 || x >= SPALTEN || y >= REIHEN) return false;
    if (y >= 0 && feld[y]![x] !== null) return false;
  }
  return true;
}

function belegt(feld: Feld, x: number, y: number): boolean {
  if (x < 0 || x >= SPALTEN || y >= REIHEN) return true;
  return y >= 0 && feld[y]![x] !== null;
}

/** Wo der Stein beim Fallenlassen landen wuerde (der "Geist"). */
export function landeplatz(feld: Feld, stein: Stein): Stein {
  let y = stein.y;
  while (passt(feld, { ...stein, y: y + 1 })) y++;
  return { ...stein, y };
}

/** Startposition: mittig, in den versteckten Reihen. */
export function startStein(art: Art): Stein {
  if (art === "O") return { art, drehung: 0, x: 4, y: 0 };
  // Das I liegt in seiner Box in Reihe 1 - eine Reihe hoeher anfangen, damit es in Reihe 0 liegt
  return { art, drehung: 0, x: 3, y: art === "I" ? -1 : 0 };
}

export interface Optionen {
  zufall?: () => number;
  startLevel?: number;
  /** fuer Tests: ein vorbereitetes Feld */
  feld?: Feld;
}

export class TetrisLogik {
  feld: Feld;
  stein!: Stein;
  halten: Art | null = null;
  /** Schon gehalten seit dem letzten Einrasten? Dann geht es erst beim naechsten Stein wieder. */
  haltenGesperrt = false;

  punkte = 0;
  reihen = 0;
  level: number;
  vorbei = false;

  /** -1 = keine Serie. Jede Reihe in Folge zaehlt eins hoch. */
  combo = -1;
  /** Letzte Reihe war "schwierig" (Tetris oder T-Spin) - die naechste schwierige gibt x1,5 */
  backToBack = false;

  ereignisse: Ereignis[] = [];

  private readonly beutel: Beutel;
  private readonly startLevel: number;
  private fallUhr = 0;
  private lockUhr = 0;
  private lockResets = 0;
  /** tiefste Reihe, die der aktuelle Stein schon erreicht hat - darunter gibt es neue Resets */
  private tiefsteY = 0;
  /** War die letzte erfolgreiche Aktion eine Drehung? (Voraussetzung fuer T-Spins) */
  private letzteWarDrehung = false;
  /** Welcher Kick bei dieser Drehung gegriffen hat (0..4) */
  private letzterKick = 0;

  constructor(optionen: Optionen = {}) {
    this.beutel = new Beutel(optionen.zufall);
    this.startLevel = optionen.startLevel ?? 1;
    this.level = this.startLevel;
    this.feld = optionen.feld ?? leeresFeld();
    this.naechsterStein(this.beutel.ziehe());
  }

  get naechste(): Art[] {
    return this.beutel.vorschau(VORSCHAU);
  }

  get geist(): Stein {
    return landeplatz(this.feld, this.stein);
  }

  /** Liegt der Stein auf? */
  get amBoden(): boolean {
    return !passt(this.feld, { ...this.stein, y: this.stein.y + 1 });
  }

  /** Wie weit der Lock-Delay abgelaufen ist, 0..1 (fuers Zeichnen) */
  get lockAnteil(): number {
    return this.amBoden ? Math.min(1, this.lockUhr / LOCK_DELAY_MS) : 0;
  }

  // -------------------------------------------------------------- Befehle

  /** richtung -1 = links, 1 = rechts. Gibt zurueck, ob es ging. */
  schieben(richtung: number): boolean {
    if (this.vorbei) return false;
    const neu = { ...this.stein, x: this.stein.x + richtung };
    if (!passt(this.feld, neu)) return false;
    this.stein = neu;
    this.letzteWarDrehung = false;
    this.bewegt();
    return true;
  }

  /** richtung 1 = im Uhrzeigersinn, -1 = dagegen */
  drehen(richtung: 1 | -1): boolean {
    if (this.vorbei) return false;
    const von = this.stein.drehung;
    const nach = ((von + richtung + 4) % 4) as Drehung;
    const kicks = kicksFuer(this.stein.art, von, nach);
    for (let i = 0; i < kicks.length; i++) {
      const [dx, dy] = kicks[i]!;
      const neu = { ...this.stein, drehung: nach, x: this.stein.x + dx, y: this.stein.y + dy };
      if (passt(this.feld, neu)) {
        this.stein = neu;
        this.letzteWarDrehung = true;
        this.letzterKick = i;
        this.bewegt();
        return true;
      }
    }
    return false;
  }

  /** Sofort ganz nach unten und einrasten. 2 Punkte pro Reihe. */
  fallenlassen(): void {
    if (this.vorbei) return;
    const ziel = landeplatz(this.feld, this.stein);
    const strecke = ziel.y - this.stein.y;
    if (strecke > 0) this.letzteWarDrehung = false;
    this.stein = ziel;
    this.punkte += strecke * 2;
    this.einrasten(strecke);
  }

  /** Stein beiseitelegen und den gehaltenen (oder den naechsten) nehmen. */
  halte(): boolean {
    if (this.vorbei || this.haltenGesperrt) return false;
    const vorher = this.halten;
    this.halten = this.stein.art;
    this.naechsterStein(vorher ?? this.beutel.ziehe());
    this.haltenGesperrt = true;
    return true;
  }

  /**
   * Zeit vergeht. ms = Millisekunden seit dem letzten Aufruf,
   * softDrop = haelt der Spieler gerade "runter"?
   */
  schritt(ms: number, softDrop = false): void {
    if (this.vorbei) return;

    const proReihe = (fallzeit(this.level) * 1000) / (softDrop ? SOFT_DROP_FAKTOR : 1);
    this.fallUhr += ms;
    while (this.fallUhr >= proReihe) {
      if (!this.amBoden) {
        this.fallUhr -= proReihe;
        this.stein = { ...this.stein, y: this.stein.y + 1 };
        this.letzteWarDrehung = false;
        if (softDrop) this.punkte += 1;
        this.neueTiefe();
      } else {
        this.fallUhr = 0;
        break;
      }
    }

    if (this.amBoden) {
      this.lockUhr += ms;
      // Alle Resets verbraucht: beim naechsten Aufsetzen ist sofort Schluss
      if (this.lockUhr >= LOCK_DELAY_MS || this.lockResets >= MAX_LOCK_RESETS) this.einrasten(0);
    } else {
      this.lockUhr = 0;
    }
  }

  // ---------------------------------------------------------------- intern

  /** Nach jeder erfolgreichen Bewegung/Drehung: Lock-Delay neu starten, solange Resets da sind. */
  private bewegt(): void {
    this.neueTiefe();
    if (this.lockResets < MAX_LOCK_RESETS) {
      this.lockUhr = 0;
      this.lockResets++;
    }
  }

  /** Neue tiefste Reihe erreicht -> der Stein bekommt alle Resets zurueck. */
  private neueTiefe(): void {
    if (this.stein.y > this.tiefsteY) {
      this.tiefsteY = this.stein.y;
      this.lockResets = 0;
      this.lockUhr = 0;
    }
  }

  private naechsterStein(art: Art): void {
    const stein = startStein(art);
    this.fallUhr = 0;
    this.lockUhr = 0;
    this.lockResets = 0;
    this.letzteWarDrehung = false;

    if (!passt(this.feld, stein)) {
      // Block Out: der neue Stein hat keinen Platz mehr
      this.stein = stein;
      this.spielEnde();
      return;
    }
    // Wie in den Richtlinien: gleich eine Reihe nach unten, wenn Platz ist
    const tiefer = { ...stein, y: stein.y + 1 };
    this.stein = passt(this.feld, tiefer) ? tiefer : stein;
    this.tiefsteY = this.stein.y;
  }

  /** 3-Ecken-Regel: dreht sich ein T in eine Luecke, bei der 3 von 4 Ecken zu sind. */
  private tSpinArt(): TSpin {
    const s = this.stein;
    if (s.art !== "T" || !this.letzteWarDrehung) return "keiner";

    // Mitte des T ist in der Box immer (1, 1)
    const mx = s.x + 1;
    const my = s.y + 1;
    // Ecken im Uhrzeigersinn ab links oben
    const ecken = [
      belegt(this.feld, mx - 1, my - 1),
      belegt(this.feld, mx + 1, my - 1),
      belegt(this.feld, mx + 1, my + 1),
      belegt(this.feld, mx - 1, my + 1),
    ];
    if (ecken.filter(Boolean).length < 3) return "keiner";

    // Die beiden Ecken, auf die die Spitze des T zeigt
    const vorne = [ecken[s.drehung]!, ecken[(s.drehung + 1) % 4]!];
    if (vorne[0] && vorne[1]) return "voll";
    // Der letzte (weiteste) Kick zaehlt immer als voller T-Spin
    return this.letzterKick === 4 ? "voll" : "mini";
  }

  private einrasten(hardDrop: number): void {
    const zellen = zellenAufFeld(this.stein);
    const tspin = this.tSpinArt();

    // Lock Out: ganz ueber dem sichtbaren Bereich eingerastet, oder ueber den Rand hinaus
    if (zellen.some(([, y]) => y < 0) || zellen.every(([, y]) => y < VERSTECKT)) {
      this.spielEnde();
      return;
    }

    for (const [x, y] of zellen) this.feld[y]![x] = this.stein.art;
    this.ereignisse.push({ art: "eingerastet", zellen, hardDrop });

    const volle: number[] = [];
    for (let y = 0; y < REIHEN; y++) {
      if (this.feld[y]!.every((z) => z !== null)) volle.push(y);
    }
    // Von unten nach oben entfernen, oben leere Reihen nachschieben
    for (const y of volle) {
      this.feld.splice(y, 1);
      this.feld.unshift(Array<Art | null>(SPALTEN).fill(null));
    }

    this.werten(volle, tspin);

    this.haltenGesperrt = false;
    this.naechsterStein(this.beutel.ziehe());
  }

  private werten(volle: number[], tspin: TSpin): void {
    const anzahl = volle.length;

    if (anzahl === 0) {
      this.combo = -1;
      if (tspin !== "keiner") {
        const punkte = (tspin === "voll" ? PUNKTE_TSPIN[0]! : PUNKTE_TSPIN_MINI[0]!) * this.level;
        this.punkte += punkte;
        this.ereignisse.push({ art: "tspin", tspin, punkte });
      }
      return;
    }

    let basis: number;
    if (tspin === "voll") basis = PUNKTE_TSPIN[anzahl] ?? 0;
    else if (tspin === "mini") basis = PUNKTE_TSPIN_MINI[anzahl] ?? PUNKTE_TSPIN_MINI[2]!;
    else basis = PUNKTE_REIHEN[anzahl] ?? 0;

    const schwierig = anzahl === 4 || tspin !== "keiner";
    const b2b = schwierig && this.backToBack;
    this.backToBack = schwierig;

    this.combo++;
    const perfekt = this.feld.every((reihe) => reihe.every((z) => z === null));

    let punkte = basis * this.level * (b2b ? 1.5 : 1);
    if (this.combo > 0) punkte += 50 * this.combo * this.level;
    if (perfekt) punkte += (PUNKTE_PERFEKT[anzahl] ?? 0) * this.level;
    punkte = Math.floor(punkte);
    this.punkte += punkte;

    this.ereignisse.push({
      art: "reihen",
      reihen: volle,
      tspin,
      backToBack: b2b,
      combo: this.combo,
      perfekt,
      punkte,
    });

    this.reihen += anzahl;
    const neuesLevel = this.startLevel + Math.floor(this.reihen / 10);
    if (neuesLevel > this.level) {
      this.level = neuesLevel;
      this.ereignisse.push({ art: "level", level: neuesLevel });
    }
  }

  private spielEnde(): void {
    this.vorbei = true;
    this.ereignisse.push({ art: "gameOver" });
  }
}
