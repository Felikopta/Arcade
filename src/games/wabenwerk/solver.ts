/**
 * Der Constraint-Solver: Er spielt die Wabe so, wie ein Mensch ohne Raten
 * spielen koennte, und sagt, ob das bis zum Ende reicht.
 *
 * Jede offene Ziffer ist eine Bedingung: "unter diesen verdeckten Nachbarn
 * liegen genau n Minen". Daraus folgt, in drei Stufen:
 *
 *  1. Einzeln:  n = 0 -> alle sicher,  n = Anzahl -> alle Minen.
 *  2. Paare:    zwei Bedingungen, die sich ueberlappen. Liegen in A ohne B
 *               so viele Minen, wie dort Platz ist, sind es dort alles Minen
 *               und B ohne A ist frei (und umgekehrt).
 *  3. Rest:     wenn kaum noch Waben uebrig sind, hilft die Gesamtzahl der Minen.
 *
 * Der Generator wuerfelt so lange neue Bretter, bis der Solver eines ohne
 * Raten schafft. Der Tipp-Knopf im Spiel nutzt dieselben Schluesse.
 */

import { nachbarn } from "./hex";

export interface Wissen {
  spalten: number;
  reihen: number;
  minenZahl: number;
  /** Ziffer jeder offenen Wabe, -1 fuer verdeckt */
  zahl: Int8Array;
  /** sicher als Mine erkannt (vom Solver, nicht die Fahnen des Spielers) */
  mine: Uint8Array;
}

export interface Schluss {
  index: number;
  art: "sicher" | "mine";
  /** die offenen Ziffern, aus denen der Schluss folgt (fuer den Tipp im Spiel) */
  aus: number[];
  stufe: 1 | 2 | 3;
}

interface Bedingung {
  quelle: number;
  zellen: number[];
  minen: number;
}

/** Nachbar-Indizes aller Waben, einmal vorberechnet pro Brettgroesse. */
const nachbarCache = new Map<string, number[][]>();
export function nachbarIndizes(spalten: number, reihen: number): number[][] {
  const key = `${spalten}x${reihen}`;
  let tab = nachbarCache.get(key);
  if (!tab) {
    tab = [];
    for (let r = 0; r < reihen; r++) {
      for (let s = 0; s < spalten; s++) {
        tab[r * spalten + s] = nachbarn(s, r, spalten, reihen).map((z) => z.reihe * spalten + z.spalte);
      }
    }
    nachbarCache.set(key, tab);
  }
  return tab;
}

function bedingungen(w: Wissen, nb: number[][]): Bedingung[] {
  const out: Bedingung[] = [];
  for (let i = 0; i < w.zahl.length; i++) {
    const n = w.zahl[i]!;
    if (n <= 0) continue;
    const zellen: number[] = [];
    let bekannt = 0;
    for (const j of nb[i]!) {
      if (w.zahl[j]! >= 0) continue;
      if (w.mine[j]) bekannt++;
      else zellen.push(j);
    }
    if (zellen.length > 0) out.push({ quelle: i, zellen, minen: n - bekannt });
  }
  return out;
}

/**
 * Sucht Schluesse im aktuellen Wissen. Gibt die der niedrigsten Stufe zurueck,
 * die etwas findet (leere Liste = ohne Raten geht es nicht weiter).
 */
export function findeSchluesse(w: Wissen): Schluss[] {
  const nb = nachbarIndizes(w.spalten, w.reihen);
  const bed = bedingungen(w, nb);
  const out: Schluss[] = [];
  const gesehen = new Set<number>();
  const melde = (index: number, art: "sicher" | "mine", aus: number[], stufe: 1 | 2 | 3) => {
    if (gesehen.has(index)) return;
    gesehen.add(index);
    out.push({ index, art, aus, stufe });
  };

  // Stufe 1
  for (const b of bed) {
    if (b.minen === 0) for (const z of b.zellen) melde(z, "sicher", [b.quelle], 1);
    else if (b.minen === b.zellen.length) for (const z of b.zellen) melde(z, "mine", [b.quelle], 1);
  }
  if (out.length) return out;

  // Stufe 2: nur Paare, die sich wirklich ueberlappen
  const proZelle = new Map<number, Bedingung[]>();
  for (const b of bed) {
    for (const z of b.zellen) {
      let l = proZelle.get(z);
      if (!l) proZelle.set(z, (l = []));
      l.push(b);
    }
  }
  for (const a of bed) {
    const partner = new Set<Bedingung>();
    for (const z of a.zellen) for (const b of proZelle.get(z)!) if (b !== a) partner.add(b);
    const inA = new Set(a.zellen);
    for (const b of partner) {
      const inB = new Set(b.zellen);
      const nurA = a.zellen.filter((z) => !inB.has(z));
      const nurB = b.zellen.filter((z) => !inA.has(z));
      // Im gemeinsamen Teil liegen hoechstens b.minen Minen, also in "nur A"
      // mindestens a.minen - b.minen. Passt genau so viel hinein, ist "nur A"
      // voll - und B hat seine Minen alle im gemeinsamen Teil, "nur B" ist leer.
      if (nurA.length > 0 && a.minen - b.minen === nurA.length) {
        for (const z of nurA) melde(z, "mine", [a.quelle, b.quelle], 2);
        for (const z of nurB) melde(z, "sicher", [a.quelle, b.quelle], 2);
      }
    }
  }
  if (out.length) return out;

  // Stufe 3: Gesamtzahl der Minen
  let verdeckt = 0;
  let bekannteMinen = 0;
  for (let i = 0; i < w.zahl.length; i++) {
    if (w.zahl[i]! >= 0) continue;
    if (w.mine[i]) bekannteMinen++;
    else verdeckt++;
  }
  const rest = w.minenZahl - bekannteMinen;
  if (verdeckt > 0 && (rest === 0 || rest === verdeckt)) {
    for (let i = 0; i < w.zahl.length; i++) {
      if (w.zahl[i]! < 0 && !w.mine[i]) melde(i, rest === 0 ? "sicher" : "mine", [], 3);
    }
  }
  return out;
}

/**
 * Spielt ein Brett mit bekannter Minenlage vom Startfeld aus durch,
 * nur mit Schluessen. true = loesbar ohne Raten.
 */
export function loesbarOhneRaten(spalten: number, reihen: number, minen: Uint8Array, start: number): boolean {
  const nb = nachbarIndizes(spalten, reihen);
  const n = spalten * reihen;
  let minenZahl = 0;
  const ziffer = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    if (minen[i]) minenZahl++;
    let c = 0;
    for (const j of nb[i]!) c += minen[j]!;
    ziffer[i] = c;
  }
  if (minen[start]) return false;

  const w: Wissen = { spalten, reihen, minenZahl, zahl: new Int8Array(n).fill(-1), mine: new Uint8Array(n) };
  let offen = 0;
  const ziel = n - minenZahl;

  const oeffne = (i: number) => {
    const stapel = [i];
    while (stapel.length) {
      const k = stapel.pop()!;
      if (w.zahl[k]! >= 0) continue;
      w.zahl[k] = ziffer[k]!;
      offen++;
      if (ziffer[k] === 0) for (const j of nb[k]!) if (w.zahl[j]! < 0) stapel.push(j);
    }
  };

  oeffne(start);
  while (offen < ziel) {
    const schluesse = findeSchluesse(w);
    if (schluesse.length === 0) return false;
    for (const s of schluesse) {
      if (s.art === "mine") w.mine[s.index] = 1;
      else {
        if (minen[s.index]) return false; // darf nie passieren - Solver-Fehler
        oeffne(s.index);
      }
    }
  }
  return true;
}
