/**
 * Die 20 Wellen. Jede Gruppe: welcher Gegner, wie viele, Abstand in Sekunden,
 * und aus welchem Eingang (0 = oben, 1 = unten, "wechsel" = abwechselnd).
 * Gruppen einer Welle laufen nacheinander.
 */

import type { GegnerArt } from "./gegner";

export interface Gruppe {
  art: GegnerArt;
  anzahl: number;
  abstand: number;
  eingang?: 0 | 1 | "wechsel";
}

const g = (art: GegnerArt, anzahl: number, abstand: number, eingang?: Gruppe["eingang"]): Gruppe =>
  eingang === undefined ? { art, anzahl, abstand } : { art, anzahl, abstand, eingang };

export const WELLEN: Gruppe[][] = [
  // 1-3: nur Wiesel - Licht und Umwege lernen
  [g("wiesel", 6, 1.2)],
  [g("wiesel", 10, 0.9)],
  [g("wiesel", 16, 0.6)],
  // 4-6: Panzer-Molche - Licht allein reicht nicht
  [g("molch", 4, 2), g("wiesel", 8, 0.8)],
  [g("wiesel", 10, 0.7), g("molch", 6, 1.6)],
  [g("molch", 8, 1.4)],
  // 7-9: Nachtfalter - Licht als Koeder
  [g("falter", 8, 1), g("wiesel", 8, 0.7)],
  [g("falter", 12, 0.8), g("molch", 5, 1.5)],
  [g("wiesel", 14, 0.5), g("falter", 10, 0.7), g("molch", 5, 1.4)],
  // 10: Mini-Boss als Vorgeschmack
  [g("wiesel", 10, 0.6), g("waechterKlein", 1, 0)],
  // 11-19: gemischt, ab 15 zwei Eingaenge
  [g("molch", 10, 1), g("wiesel", 16, 0.4)],
  [g("falter", 18, 0.5), g("molch", 6, 1.2)],
  [g("wiesel", 24, 0.35), g("falter", 10, 0.6)],
  [g("molch", 14, 0.9), g("falter", 12, 0.5)],
  [g("wiesel", 20, 0.4, "wechsel"), g("molch", 8, 1, "wechsel")],
  [g("falter", 20, 0.4, "wechsel"), g("wiesel", 20, 0.35, "wechsel")],
  [g("molch", 18, 0.7, "wechsel"), g("falter", 14, 0.4, "wechsel")],
  [g("wiesel", 30, 0.3, "wechsel"), g("molch", 12, 0.8, "wechsel")],
  [g("falter", 24, 0.35, "wechsel"), g("molch", 16, 0.7, "wechsel"), g("wiesel", 20, 0.3, "wechsel")],
  // 20: Nebel-Waechter mit Begleitern
  [g("wiesel", 16, 0.4, "wechsel"), g("waechter", 1, 2, 0), g("molch", 10, 1, "wechsel"), g("falter", 12, 0.5, "wechsel")],
];

export const START_GLUEHWUERMCHEN = 150;
export const START_FLAMMEN = 20;

/** Gegner werden jede Welle zaeher (linear, Welle 1 = Grundwerte). */
export const LEBEN_PRO_WELLE = 0.2;

export function lebenFaktor(nummer: number): number {
  return 1 + LEBEN_PRO_WELLE * (nummer - 1);
}

/** Fester Bonus nach jeder geschafften Welle */
export function wellenBonus(nummer: number): number {
  return 25 + 3 * nummer;
}

/** Bonus, wenn man die naechste Welle ruft, bevor die laufende vorbei ist */
export function fruehstartBonus(nummer: number): number {
  return 10 + nummer;
}

/** Punkte am Ende */
export const PUNKTE_PRO_WELLE = 100;
export const PUNKTE_PRO_FLAMME = 50;
