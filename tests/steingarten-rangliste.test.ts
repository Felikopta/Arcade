import { describe, expect, it } from "vitest";
import { tagPlus } from "../src/games/steingarten/datum";
import { loeseFrei, loeseTag, STANDARD_FORTSCHRITT, type Fortschritt } from "../src/games/steingarten/serie";
import { fortschrittSpeicher, ranglistenWert } from "../src/games/steingarten/speicher";
import type { StorageLike } from "../src/shell/save";

function memory(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const START = "2026-12-19";

function tage(anzahl: number, ab = START, f: Fortschritt = STANDARD_FORTSCHRITT): Fortschritt {
  for (let i = 0; i < anzahl; i++) f = loeseTag(f, tagPlus(ab, i)).fortschritt;
  return f;
}

function gespeichert(f: Fortschritt): StorageLike {
  const storage = memory();
  fortschrittSpeicher(storage).save(f);
  return storage;
}

describe("Steingarten-Werte fuer die Rangliste", () => {
  it("zaehlt Tagesraetsel und Freies Spiel zusammen", () => {
    const f = loeseFrei(loeseFrei(tage(3), START).fortschritt, START).fortschritt;
    expect(ranglistenWert("sudoku", gespeichert(f))).toBe(5);
  });

  it("nimmt die laengste Serie, auch wenn die aktuelle gerissen ist", () => {
    const f = tage(2, tagPlus(START, 20), tage(5));
    expect(f.serie).toBe(2);
    expect(ranglistenWert("sudoku.serie", gespeichert(f))).toBe(5);
  });

  it("ist 0 ohne Spielstand", () => {
    expect(ranglistenWert("sudoku", memory())).toBe(0);
    expect(ranglistenWert("sudoku.serie", memory())).toBe(0);
  });

  it("liest Spielstaende, die es vor der Rangliste schon gab", () => {
    const storage = memory();
    storage.setItem("steingarten.fortschritt", JSON.stringify({ v: 1, data: tage(3) }));
    expect(ranglistenWert("sudoku", storage)).toBe(3);
  });
});
