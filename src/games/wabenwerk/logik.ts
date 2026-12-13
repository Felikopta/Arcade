/**
 * Die Regeln von Wabenwerk, ohne Canvas - damit sie sich testen lassen.
 *
 * Ein Brett entsteht aus einem Seed. Der Generator wirft so lange Minen
 * (im Spiel: Wespen) aus, bis der Solver es vom Startfeld aus ohne Raten
 * schafft. Das Startfeld ist am Anfang schon offen und immer eine leere Wabe.
 */

import { loesbarOhneRaten, nachbarIndizes, findeSchluesse, type Schluss } from "./solver";
import { zufall } from "./zufall";

export type Groesse = "klein" | "mittel" | "gross";

export const GROESSEN: Record<Groesse, { spalten: number; reihen: number; minen: number; name: string }> = {
  klein: { spalten: 9, reihen: 7, minen: 10, name: "Klein" },
  mittel: { spalten: 15, reihen: 10, minen: 30, name: "Mittel" },
  gross: { spalten: 21, reihen: 13, minen: 58, name: "Groß" },
};

export const ZU = 0;
export const OFFEN = 1;
export const FAHNE = 2;

export type Ergebnis = "weiter" | "gewonnen" | "verloren";

export interface Brett {
  spalten: number;
  reihen: number;
  minenZahl: number;
  start: number;
  mine: Uint8Array;
  /** Anzahl Nachbar-Minen jeder Wabe */
  ziffer: Uint8Array;
  /** wie viele Wuerfe der Generator gebraucht hat (fuer Tests und Neugier) */
  versuche: number;
}

/**
 * Baut ein Brett, das ohne Raten loesbar ist. Gleicher Seed -> gleiches Brett.
 * Nach maxVersuche gibt der Generator das letzte Brett trotzdem zurueck
 * (passiert in der Praxis nicht, siehe Tests).
 */
export function erzeugeBrett(spalten: number, reihen: number, minenZahl: number, seed: number, maxVersuche = 4000): Brett {
  const rnd = zufall(seed);
  const n = spalten * reihen;
  const nb = nachbarIndizes(spalten, reihen);
  let mine = new Uint8Array(n);
  let start = 0;
  let versuche = 0;

  while (versuche < maxVersuche) {
    versuche++;
    // Startfeld nicht direkt am Rand, damit die erste Oeffnung Platz hat
    const s = 1 + Math.floor(rnd() * Math.max(1, spalten - 2));
    const r = 1 + Math.floor(rnd() * Math.max(1, reihen - 2));
    start = r * spalten + s;

    const gesperrt = new Set([start, ...nb[start]!]);
    const frei: number[] = [];
    for (let i = 0; i < n; i++) if (!gesperrt.has(i)) frei.push(i);
    // Fisher-Yates, nur so weit wie noetig
    for (let k = 0; k < minenZahl && k < frei.length; k++) {
      const j = k + Math.floor(rnd() * (frei.length - k));
      [frei[k], frei[j]] = [frei[j]!, frei[k]!];
    }
    mine = new Uint8Array(n);
    for (let k = 0; k < minenZahl && k < frei.length; k++) mine[frei[k]!] = 1;

    if (loesbarOhneRaten(spalten, reihen, mine, start)) break;
  }

  const ziffer = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (const j of nb[i]!) c += mine[j]!;
    ziffer[i] = c;
  }
  return { spalten, reihen, minenZahl, start, mine, ziffer, versuche };
}

/** Eine laufende Partie auf einem Brett. */
export class Partie {
  readonly brett: Brett;
  readonly zustand: Uint8Array;
  ergebnis: Ergebnis = "weiter";
  /** die Wespe, die man erwischt hat */
  getroffen = -1;
  offen = 0;
  fahnen = 0;
  tipps = 0;
  /** hat der Spieler schon irgendetwas getan? (Uhr laeuft erst dann) */
  begonnen = false;
  private readonly nb: number[][];

  constructor(brett: Brett) {
    this.brett = brett;
    this.zustand = new Uint8Array(brett.spalten * brett.reihen);
    this.nb = nachbarIndizes(brett.spalten, brett.reihen);
    this.aufdecken(brett.start);
  }

  get gesamt(): number {
    return this.brett.spalten * this.brett.reihen;
  }

  nachbarn(i: number): number[] {
    return this.nb[i]!;
  }

  /** Oeffnet eine Wabe (leere Waben oeffnen ihre Nachbarn mit). Gibt die neu geoeffneten zurueck. */
  oeffne(i: number): number[] {
    if (this.ergebnis !== "weiter" || this.zustand[i] !== ZU) return [];
    this.begonnen = true;
    if (this.brett.mine[i]) {
      this.zustand[i] = OFFEN;
      this.getroffen = i;
      this.ergebnis = "verloren";
      return [i];
    }
    const neu = this.aufdecken(i);
    if (this.offen === this.gesamt - this.brett.minenZahl) this.gewinnen();
    return neu;
  }

  /** Fahne setzen oder wegnehmen. */
  fahne(i: number): void {
    if (this.ergebnis !== "weiter") return;
    if (this.zustand[i] === ZU) {
      this.zustand[i] = FAHNE;
      this.fahnen++;
      this.begonnen = true;
    } else if (this.zustand[i] === FAHNE) {
      this.zustand[i] = ZU;
      this.fahnen--;
    }
  }

  /**
   * Klick auf eine offene Ziffer: Liegen ringsum schon so viele Fahnen,
   * oeffnet das alle uebrigen Nachbarn auf einmal.
   */
  akkord(i: number): number[] {
    if (this.ergebnis !== "weiter" || this.zustand[i] !== OFFEN) return [];
    const z = this.brett.ziffer[i]!;
    if (z === 0) return [];
    let f = 0;
    for (const j of this.nb[i]!) if (this.zustand[j] === FAHNE) f++;
    if (f !== z) return [];
    const neu: number[] = [];
    for (const j of this.nb[i]!) {
      if (this.zustand[j] === ZU) neu.push(...this.oeffne(j));
      if ((this.ergebnis as Ergebnis) === "verloren") break;
    }
    return neu;
  }

  /**
   * Der naechste Schritt, den man sicher wissen kann - nur aus den offenen
   * Ziffern, die Fahnen des Spielers zaehlen nicht (die koennten falsch sein).
   * Bevorzugt eine sichere Wabe; sonst eine sichere Wespe.
   */
  tipp(): Schluss | null {
    const n = this.gesamt;
    const zahl = new Int8Array(n).fill(-1);
    for (let i = 0; i < n; i++) if (this.zustand[i] === OFFEN) zahl[i] = this.brett.ziffer[i]!;
    const w = { spalten: this.brett.spalten, reihen: this.brett.reihen, minenZahl: this.brett.minenZahl, zahl, mine: new Uint8Array(n) };

    // Erkannte Wespen merken und weiterdenken, bis eine sichere Wabe herausfaellt.
    // Fehlt einer Wespe, die man schon wissen kann, die Fahne, ist das der Tipp.
    for (let runde = 0; runde < n; runde++) {
      const schluesse = findeSchluesse(w);
      const sicher = schluesse.find((s) => s.art === "sicher");
      if (sicher) return sicher;
      const offeneWespe = schluesse.find((s) => s.art === "mine" && this.zustand[s.index] !== FAHNE);
      if (offeneWespe || schluesse.length === 0) return offeneWespe ?? null;
      for (const s of schluesse) w.mine[s.index] = 1;
    }
    return null;
  }

  private aufdecken(i: number): number[] {
    const neu: number[] = [];
    const stapel = [i];
    while (stapel.length) {
      const k = stapel.pop()!;
      if (this.zustand[k] === OFFEN) continue;
      if (this.zustand[k] === FAHNE) {
        // Eine falsche Fahne auf einer leeren Flaeche raeumt die Lawine weg.
        this.fahnen--;
      }
      this.zustand[k] = OFFEN;
      this.offen++;
      neu.push(k);
      if (this.brett.ziffer[k] === 0) {
        for (const j of this.nb[k]!) if (this.zustand[j] !== OFFEN) stapel.push(j);
      }
    }
    return neu;
  }

  private gewinnen(): void {
    this.ergebnis = "gewonnen";
    // Alle Wespen bekommen automatisch ihre Fahne.
    for (let i = 0; i < this.gesamt; i++) {
      if (this.brett.mine[i] && this.zustand[i] !== FAHNE) {
        this.zustand[i] = FAHNE;
        this.fahnen++;
      }
    }
  }
}
