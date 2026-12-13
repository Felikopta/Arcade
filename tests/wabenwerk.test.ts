import { describe, expect, test } from "vitest";
import { nachbarn, vonPixel, zuPixel } from "../src/games/wabenwerk/hex";
import { erzeugeBrett, FAHNE, GROESSEN, OFFEN, Partie } from "../src/games/wabenwerk/logik";
import { findeSchluesse, loesbarOhneRaten } from "../src/games/wabenwerk/solver";
import { seedAusText, tagesSchluessel, zufall } from "../src/games/wabenwerk/zufall";

describe("Hex-Gitter", () => {
  test("innen sechs Nachbarn, in der Ecke weniger", () => {
    expect(nachbarn(4, 4, 9, 9)).toHaveLength(6);
    expect(nachbarn(3, 4, 9, 9)).toHaveLength(6);
    expect(nachbarn(0, 0, 9, 9)).toHaveLength(2);
  });

  test("Nachbarschaft ist symmetrisch", () => {
    for (let s = 0; s < 7; s++) {
      for (let r = 0; r < 6; r++) {
        for (const n of nachbarn(s, r, 7, 6)) {
          expect(nachbarn(n.spalte, n.reihe, 7, 6)).toContainEqual({ spalte: s, reihe: r });
        }
      }
    }
  });

  test("Nachbarn liegen alle gleich weit weg", () => {
    const g = 10;
    for (const [s, r] of [[3, 3], [4, 3]] as const) {
      const c = zuPixel(s, r, g);
      for (const n of nachbarn(s, r, 9, 9)) {
        const p = zuPixel(n.spalte, n.reihe, g);
        expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeCloseTo(g * Math.sqrt(3), 6);
      }
    }
  });

  test("Pixel -> Wabe trifft den Mittelpunkt und knapp daneben", () => {
    for (let s = 0; s < 8; s++) {
      for (let r = 0; r < 6; r++) {
        const p = zuPixel(s, r, 20);
        expect(vonPixel(p.x, p.y, 20)).toEqual({ spalte: s, reihe: r });
        expect(vonPixel(p.x + 8, p.y - 7, 20)).toEqual({ spalte: s, reihe: r });
      }
    }
  });
});

describe("Zufall", () => {
  test("gleicher Seed, gleiche Folge", () => {
    const a = zufall(42);
    const b = zufall(42);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
  });

  test("Tagesschluessel in Ortszeit", () => {
    expect(tagesSchluessel(new Date(2026, 11, 7, 23, 59))).toBe("2026-12-07");
    expect(seedAusText("a")).not.toBe(seedAusText("b"));
  });
});

describe("Solver", () => {
  test("Stufe 1: Ziffer 1 mit einem verdeckten Nachbarn ist eine Mine", () => {
    // 3x1-Streifen: [offen 1][verdeckt][...]
    const w = {
      spalten: 3, reihen: 1, minenZahl: 1,
      zahl: Int8Array.from([1, -1, -1]), mine: new Uint8Array(3),
    };
    const s = findeSchluesse(w);
    expect(s).toContainEqual(expect.objectContaining({ index: 1, art: "mine", stufe: 1 }));
  });

  test("Kette: Start leer, dann Ziffer 1, die letzte Wabe ist klar", () => {
    // 4x1 ist eine Kette 0-1-2-3, Wespe ganz hinten
    expect(loesbarOhneRaten(4, 1, Uint8Array.from([0, 0, 0, 1]), 0)).toBe(true);
  });

  test("echtes 50:50 gilt als nicht loesbar", () => {
    // 2x2: Start 0 sieht die Waben 1 und 2, die Wespe liegt auf einer davon.
    expect(loesbarOhneRaten(2, 2, Uint8Array.from([0, 1, 0, 0]), 0)).toBe(false);
  });

});

describe("Generator", () => {
  test("gleicher Seed -> gleiches Brett", () => {
    const a = erzeugeBrett(15, 10, 30, 1234);
    const b = erzeugeBrett(15, 10, 30, 1234);
    expect(a.start).toBe(b.start);
    expect([...a.mine]).toEqual([...b.mine]);
  });

  test.each(Object.entries(GROESSEN))("%s: 40 Seeds, alle ohne Raten loesbar, Start leer", (_, g) => {
    for (let seed = 1; seed <= 40; seed++) {
      const b = erzeugeBrett(g.spalten, g.reihen, g.minen, seed);
      expect(b.mine.reduce((s, m) => s + m, 0)).toBe(g.minen);
      expect(b.ziffer[b.start]).toBe(0);
      expect(loesbarOhneRaten(g.spalten, g.reihen, b.mine, b.start)).toBe(true);
    }
  });
});

describe("Partie", () => {
  test("Start ist offen, Klick auf Wespe verliert", () => {
    const b = erzeugeBrett(9, 7, 10, 7);
    const p = new Partie(b);
    expect(p.zustand[b.start]).toBe(OFFEN);
    expect(p.begonnen).toBe(false);
    const wespe = b.mine.indexOf(1);
    p.oeffne(wespe);
    expect(p.ergebnis).toBe("verloren");
    expect(p.getroffen).toBe(wespe);
  });

  test("nur mit Tipps bis zum Sieg", () => {
    for (const seed of [3, 11, 99]) {
      const g = GROESSEN.gross;
      const p = new Partie(erzeugeBrett(g.spalten, g.reihen, g.minen, seed));
      let schritte = 0;
      while (p.ergebnis === "weiter" && schritte++ < 2000) {
        const t = p.tipp();
        expect(t).not.toBeNull();
        if (t!.art === "sicher") {
          expect(p.brett.mine[t!.index]).toBe(0);
          p.oeffne(t!.index);
        } else {
          expect(p.brett.mine[t!.index]).toBe(1);
          p.fahne(t!.index);
        }
      }
      expect(p.ergebnis).toBe("gewonnen");
      // Alle Wespen tragen am Ende eine Fahne
      for (let i = 0; i < p.gesamt; i++) if (p.brett.mine[i]) expect(p.zustand[i]).toBe(FAHNE);
    }
  });

  test("Akkord oeffnet die Nachbarn, wenn die Fahnen stimmen", () => {
    const b = erzeugeBrett(15, 10, 30, 5);
    const p = new Partie(b);
    // eine offene Ziffer mit verdeckten Nachbarn suchen
    let ziel = -1;
    for (let i = 0; i < p.gesamt && ziel < 0; i++) {
      if (p.zustand[i] === OFFEN && b.ziffer[i]! > 0 && p.nachbarn(i).some((j) => p.zustand[j] !== OFFEN && !b.mine[j])) ziel = i;
    }
    expect(ziel).toBeGreaterThanOrEqual(0);
    expect(p.akkord(ziel)).toEqual([]); // noch keine Fahnen
    for (const j of p.nachbarn(ziel)) if (b.mine[j]) p.fahne(j);
    const neu = p.akkord(ziel);
    expect(neu.length).toBeGreaterThan(0);
    expect(p.ergebnis).not.toBe("verloren");
  });
});
