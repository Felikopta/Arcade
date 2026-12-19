import { seedAusText, zufall } from "../wabenwerk/zufall";
import { tagesSchluessel, wochentag } from "./datum";
import { loesbarMitEinzelnen, zaehleLoesungen } from "./loeser";
import { kannSetzen, type Raster } from "./raster";

export interface Stufe {
  name: "Leicht" | "Mittel" | "Knifflig";
  /** So viele Vorgaben bleiben stehen, wenn es geht. Weniger = schwerer. */
  vorgaben: number;
  /** Muss ohne Raten loesbar sein (nur Einzelzahlen)? */
  ohneRaten: boolean;
}

/** Montag (leicht) bis Sonntag (knifflig): jeder Tag ein bisschen schwerer. */
export const TAGES_STUFEN: readonly Stufe[] = [
  { name: "Leicht", vorgaben: 42, ohneRaten: true },
  { name: "Leicht", vorgaben: 39, ohneRaten: true },
  { name: "Mittel", vorgaben: 36, ohneRaten: true },
  { name: "Mittel", vorgaben: 34, ohneRaten: false },
  { name: "Knifflig", vorgaben: 32, ohneRaten: false },
  { name: "Knifflig", vorgaben: 29, ohneRaten: false },
  { name: "Knifflig", vorgaben: 26, ohneRaten: false },
];

/** Freies Spiel: drei Stufen, jeweils eine aus der Wochenleiter. */
export const FREIE_STUFEN: readonly Stufe[] = [TAGES_STUFEN[1]!, TAGES_STUFEN[3]!, TAGES_STUFEN[5]!];

function mische<T>(liste: T[], zufall01: () => number): T[] {
  for (let i = liste.length - 1; i > 0; i--) {
    const j = Math.floor(zufall01() * (i + 1));
    [liste[i], liste[j]] = [liste[j]!, liste[i]!];
  }
  return liste;
}

/** Wie loese(), aber mit gemischter Zahlenfolge: auf einem leeren Raster entsteht ein volles. */
function fuelleZufaellig(raster: Raster, zufall01: () => number): boolean {
  const i = raster.indexOf(0);
  if (i === -1) return true;
  for (const n of mische([1, 2, 3, 4, 5, 6, 7, 8, 9], zufall01)) {
    if (kannSetzen(raster, i, n)) {
      raster[i] = n;
      if (fuelleZufaellig(raster, zufall01)) return true;
      raster[i] = 0;
    }
  }
  return false;
}

/**
 * Baut ein Raetsel mit genau einer Loesung. Dieselbe Zufallsfolge ergibt
 * auf jedem Rechner dasselbe Raetsel - darauf baut das Tagesraetsel.
 */
export function erzeuge(zufall01: () => number, stufe: Stufe): { raetsel: Raster; loesung: Raster } {
  const loesung: Raster = new Array(81).fill(0);
  fuelleZufaellig(loesung, zufall01);

  const raetsel = [...loesung];
  let stehen = 81;
  for (const i of mische([...Array(81).keys()], zufall01)) {
    if (stehen <= stufe.vorgaben) break;
    const alt = raetsel[i]!;
    raetsel[i] = 0;
    const ok = stufe.ohneRaten ? loesbarMitEinzelnen(raetsel) : zaehleLoesungen([...raetsel], 2) === 1;
    if (ok) stehen--;
    else raetsel[i] = alt;
  }
  return { raetsel, loesung };
}

export interface Raetsel {
  raetsel: Raster;
  loesung: Raster;
  stufe: Stufe;
  seed: number;
}

export function tagesRaetsel(tag = tagesSchluessel()): Raetsel & { stufeIndex: number } {
  const stufeIndex = wochentag(tag);
  const stufe = TAGES_STUFEN[stufeIndex]!;
  const seed = seedAusText(`steingarten-${tag}`);
  return { ...erzeuge(zufall(seed), stufe), stufe, seed, stufeIndex };
}

export function freiesRaetsel(seed: number, stufeIndex: number): Raetsel {
  const stufe = FREIE_STUFEN[stufeIndex] ?? FREIE_STUFEN[1]!;
  return { ...erzeuge(zufall(seed), stufe), stufe, seed };
}
