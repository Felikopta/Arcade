/** Ein Raetsel in Arbeit: Zahlen, Notizen, Fehler. Keine Zeichnung, keine Uhr. */

import { istNachbar, type Raster } from "./raster";

export class Partie {
  readonly vorgabe: boolean[];
  /** eingetragene Zahlen (Vorgaben inklusive), 0 = leer */
  readonly werte: number[];
  /** Notizen als Bitmaske: Bit n-1 gesetzt = Zahl n notiert */
  readonly notizen: number[];
  fehler = 0;

  constructor(
    readonly raetsel: Raster,
    readonly loesung: Raster,
  ) {
    this.vorgabe = raetsel.map((n) => n !== 0);
    this.werte = [...raetsel];
    this.notizen = new Array<number>(81).fill(0);
  }

  /** Stand aus dem Speicher zurueckholen; kaputte Daten werden ignoriert. */
  uebernimm(werte: unknown, notizen: unknown, fehler: unknown): void {
    if (!Array.isArray(werte) || !Array.isArray(notizen) || werte.length !== 81 || notizen.length !== 81) return;
    for (let i = 0; i < 81; i++) {
      const w = werte[i];
      const n = notizen[i];
      if (this.vorgabe[i]) continue;
      if (Number.isInteger(w) && w >= 0 && w <= 9) this.werte[i] = w;
      if (Number.isInteger(n) && n >= 0 && n < 512) this.notizen[i] = n;
    }
    if (Number.isInteger(fehler) && (fehler as number) >= 0) this.fehler = fehler as number;
  }

  falsch(i: number): boolean {
    return !this.vorgabe[i] && this.werte[i] !== 0 && this.werte[i] !== this.loesung[i];
  }

  /** Liegt in Zelle i eine richtig gesetzte Zahl (Vorgabe oder eigene)? */
  richtig(i: number): boolean {
    return this.werte[i] !== 0 && this.werte[i] === this.loesung[i];
  }

  geloest(): boolean {
    return this.werte.every((n, i) => n === this.loesung[i]);
  }

  /** Wie oft steht die Zahl schon richtig im Feld? (neun = fertig) */
  anzahlRichtig(n: number): number {
    let c = 0;
    for (let i = 0; i < 81; i++) if (this.werte[i] === n && this.loesung[i] === n) c++;
    return c;
  }

  hatNotiz(i: number, n: number): boolean {
    return (this.notizen[i]! & (1 << (n - 1))) !== 0;
  }

  /** Setzt eine Zahl oder schaltet eine Notiz um. Gibt zurueck, was passiert ist. */
  setze(i: number, n: number, alsNotiz: boolean): "nichts" | "notiz" | "richtig" | "falsch" {
    if (this.vorgabe[i]) return "nichts";
    if (alsNotiz) {
      if (this.werte[i] !== 0) return "nichts";
      this.notizen[i]! ^= 1 << (n - 1);
      return "notiz";
    }
    if (this.werte[i] === n) return "nichts";
    this.werte[i] = n;
    this.notizen[i] = 0;
    if (n !== this.loesung[i]) {
      this.fehler++;
      return "falsch";
    }
    // Die Zahl faellt als Notiz aus Zeile, Spalte und Block heraus.
    for (let k = 0; k < 81; k++) if (istNachbar(k, i)) this.notizen[k]! &= ~(1 << (n - 1));
    return "richtig";
  }

  loesche(i: number): boolean {
    if (this.vorgabe[i] || (this.werte[i] === 0 && this.notizen[i] === 0)) return false;
    this.werte[i] = 0;
    this.notizen[i] = 0;
    return true;
  }
}
