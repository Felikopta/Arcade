import { describe, expect, test } from "vitest";
import { KORALLENLABYRINTH, istWand, leseKarte, wegfeld } from "../src/games/tiefenrausch/karte";
import { BREIT, SCHMAL, lightAt } from "../src/games/tiefenrausch/licht";
import { Tauchgang, type Eingabe } from "../src/games/tiefenrausch/simulation";
import { castRay } from "../src/games/tiefenrausch/strahl";
import { stickWerte } from "../src/games/tiefenrausch/steuerung";
import { Bot } from "./tiefenrausch-bot";

const RAUM = leseKarte([
  "#######", //
  "#S....#",
  "#.....#",
  "#..#..#",
  "#.....#",
  "#######",
]);

describe("castRay", () => {
  test("trifft die Wand geradeaus: Zelle, Abstand, Seite", () => {
    expect(castRay(RAUM, { x: 1.5, y: 1.5 }, { x: 1, y: 0 })).toMatchObject({ zelleX: 6, zelleY: 1, abstand: 4.5, seite: "x" });
    expect(castRay(RAUM, { x: 1.5, y: 1.5 }, { x: 0, y: 1 })).toMatchObject({ zelleX: 1, zelleY: 5, abstand: 3.5, seite: "y" });
  });

  test("laeuft exakt auf einer Gitterlinie, ohne NaN", () => {
    const t = castRay(RAUM, { x: 1.5, y: 2 }, { x: 1, y: 0 });
    expect(t).toMatchObject({ zelleX: 6, zelleY: 2, abstand: 4.5 });
    const zurueck = castRay(RAUM, { x: 4, y: 1.5 }, { x: 0, y: -1 });
    expect(zurueck).toMatchObject({ zelleX: 4, zelleY: 0, abstand: 0.5 });
  });

  test("schluepft nicht diagonal durch eine Ecke", () => {
    const ecke = leseKarte(["####", "#S##", "##.#", "####"]);
    const t = castRay(ecke, { x: 1.5, y: 1.5 }, { x: Math.SQRT1_2, y: Math.SQRT1_2 });
    expect(istWand(ecke, t.zelleX, t.zelleY)).toBe(true);
    expect(t.abstand).toBeCloseTo(Math.SQRT1_2, 9);
  });

  test("direkt an der Wand ist der Abstand 0", () => {
    expect(castRay(RAUM, { x: 6, y: 1.5 }, { x: 1, y: 0 }).abstand).toBe(0);
    expect(castRay(RAUM, { x: 1, y: 1.5 }, { x: -1, y: 0 }).abstand).toBe(0);
  });

  test("sagt, wo auf der Wand der Strahl auftrifft (fuer die Textur)", () => {
    expect(castRay(RAUM, { x: 1.5, y: 1.25 }, { x: 1, y: 0 }).wandU).toBeCloseTo(0.25, 9);
  });

  test("Fischaugen-Korrektur: mit Kameraebene ist eine gerade Wand ueberall gleich weit weg", () => {
    // Richtung + Ebene * Spalte statt normierter Strahl -> senkrechter Abstand
    for (const s of [-0.5, 0, 0.5]) {
      expect(castRay(RAUM, { x: 4.5, y: 2.5 }, { x: 1, y: s }).abstand).toBeCloseTo(1.5, 9);
    }
  });
});

describe("lightAt", () => {
  test("leerer Akku macht kein Licht", () => {
    expect(lightAt(0, 0, 0, BREIT)).toBe(0);
    expect(lightAt(2, 0.1, 0, SCHMAL)).toBe(0);
  });

  test("ist direkt vor der Lampe mit vollem Akku am hellsten", () => {
    expect(lightAt(0, 0, 1, BREIT)).toBe(1);
  });

  test("faellt mit Abstand und Winkel ab", () => {
    expect(lightAt(4, 0, 1, BREIT)).toBeLessThan(lightAt(2, 0, 1, BREIT));
    expect(lightAt(2, BREIT.halb * 0.8, 1, BREIT)).toBeLessThan(lightAt(2, 0, 1, BREIT));
    expect(lightAt(2, -0.3, 1, BREIT)).toBe(lightAt(2, 0.3, 1, BREIT));
  });

  test("ausserhalb von Kegel und Reichweite ist es dunkel", () => {
    expect(lightAt(2, BREIT.halb, 1, BREIT)).toBe(0);
    expect(lightAt(BREIT.reichweite, 0, 1, BREIT)).toBe(0);
  });

  test("schmal reicht weiter, breit reicht zur Seite", () => {
    expect(lightAt(6, 0, 1, SCHMAL)).toBeGreaterThan(lightAt(6, 0, 1, BREIT));
    expect(lightAt(2, 0.4, 1, BREIT)).toBeGreaterThan(lightAt(2, 0.4, 1, SCHMAL));
  });

  test("wird bei schwachem Akku dunkler", () => {
    expect(lightAt(2, 0, 0.1, BREIT)).toBeLessThan(lightAt(2, 0, 1, BREIT));
  });
});

const NICHTS: Eingabe = { vor: 0, seit: 0, dreh: 0, kegelWechsel: false };
const DT = 1 / 120;

function laufe(t: Tauchgang, sekunden: number, e: Partial<Eingabe> = {}) {
  const alle: string[] = [];
  for (let i = 0; i < Math.round(sekunden / DT); i++) alle.push(...t.schritt(DT, { ...NICHTS, ...e }));
  return alle;
}

const gang = (...zeilen: string[]) => new Tauchgang(leseKarte(zeilen));

describe("Akku", () => {
  test("breiter Kegel leert den Akku schneller als ein schmaler", () => {
    const breit = gang("#####", "#S..#", "#####");
    const schmal = gang("#####", "#S..#", "#####");
    if (!breit.breit) breit.schritt(DT, { ...NICHTS, kegelWechsel: true });
    if (schmal.breit) schmal.schritt(DT, { ...NICHTS, kegelWechsel: true });
    laufe(breit, 5);
    laufe(schmal, 5);
    expect(1 - breit.akku).toBeGreaterThan((1 - schmal.akku) * 1.5);
  });

  test("bleibt bei 0 stehen und meldet das genau einmal", () => {
    const t = gang("#####", "#S..#", "#####");
    t.akku = 0.01;
    const e = laufe(t, 10);
    expect(t.akku).toBe(0);
    expect(e.filter((x) => x === "leer")).toHaveLength(1);
  });

  test("Akkuzelle laedt auf, aber nie ueber voll", () => {
    const t = gang("######", "#S.b.#", "######");
    expect(laufe(t, 2, { vor: 1 })).toContain("akku");
    expect(t.akku).toBeLessThanOrEqual(1);
    expect(t.akku).toBeGreaterThan(0.95);
  });
});

describe("Tauchboot", () => {
  test("bleibt vor der Wand stehen", () => {
    const t = gang("#####", "#S..#", "#####");
    laufe(t, 5, { vor: 1 });
    expect(t.x).toBeLessThan(4);
    expect(t.x).toBeGreaterThan(3.5);
    expect(t.y).toBeCloseTo(1.5, 5);
  });

  test("sammelt Schaetze ein und findet den Ausgang", () => {
    const t = gang("######", "#S.o.X", "######");
    const e = laufe(t, 5, { vor: 1 });
    expect(e.filter((x) => x === "schatz")).toHaveLength(1);
    expect(e.filter((x) => x === "geschafft")).toHaveLength(1);
    expect(t.zustand).toBe("geschafft");
    expect(t.schaetzeGefunden).toBe(1);
  });
});

describe("Landmark", () => {
  test("man schwimmt nicht hindurch, sieht aber daran vorbei", () => {
    const t = gang("#######", "#S.A..#", "#######");
    laufe(t, 5, { vor: 1 });
    expect(t.x).toBeLessThan(3);
    expect(castRay(t.karte, { x: 1.5, y: 1.5 }, { x: 1, y: 0 }).zelleX).toBe(6);
  });
});

describe("Anglerfisch", () => {
  const FLUR = ["##########", "#S....F..#", "##########"];
  const abstand = (t: Tauchgang) => Math.hypot(t.fische[0]!.x - t.x, t.fische[0]!.y - t.y);

  test("kommt im Dunkeln naeher und erwischt mich", () => {
    const t = gang(...FLUR);
    t.akku = 0;
    const vorher = abstand(t);
    laufe(t, 1);
    expect(abstand(t)).toBeLessThan(vorher);
    expect(laufe(t, 10)).toContain("erwischt");
    expect(t.zustand).toBe("erwischt");
  });

  test("kommt nicht naeher, solange Licht auf ihn faellt", () => {
    const t = gang(...FLUR);
    let vorher = abstand(t);
    for (let i = 0; i < 20; i++) {
      laufe(t, 0.25);
      expect(abstand(t)).toBeGreaterThanOrEqual(vorher - 1e-9);
      vorher = abstand(t);
    }
  });

  test("kommt naeher, wenn ich wegschaue", () => {
    const t = gang(...FLUR);
    t.winkel = Math.PI;
    const vorher = abstand(t);
    laufe(t, 1);
    expect(abstand(t)).toBeLessThan(vorher);
  });

  test("flieht geblendet und beisst dann nicht", () => {
    const t = gang(...FLUR);
    laufe(t, 2);
    expect(t.fische[0]!.geblendet).toBeGreaterThan(0);
    t.akku = 0;
    t.fische[0]!.x = t.x;
    t.schritt(DT, NICHTS);
    expect(t.zustand).toBe("tauchen");
  });

  test("beisst nicht im Licht des Tors", () => {
    const t = gang("#######", "#S.F..#", "####X##");
    t.akku = 0;
    t.x = 5.5;
    t.winkel = 0;
    laufe(t, 6);
    expect(t.zustand).toBe("tauchen");
  });

  test("hinter einer Wand trifft ihn kein Licht", () => {
    const t = gang("######", "#S#F.#", "#....#", "######");
    t.schritt(DT, NICHTS);
    expect(t.fische[0]!.beleuchtet).toBe(false);
  });

  test("findet den Weg um die Ecke", () => {
    const t = gang("######", "#S#F.#", "#....#", "######");
    t.akku = 0;
    expect(laufe(t, 15)).toContain("erwischt");
  });

  test("ist zu hoeren, bevor er zu sehen ist", () => {
    const t = gang("######", "#S#F.#", "#....#", "######");
    t.winkel = Math.PI;
    t.schritt(DT, NICHTS);
    expect(t.gefahr().staerke).toBeGreaterThan(0.3);
  });
});

describe("Fog of War", () => {
  test("zeigt nur, was ich gesehen habe", () => {
    const t = gang("#######", "#S..#.#", "#######");
    laufe(t, 0.5);
    expect(t.gesehen(3, 1)).toBe(true);
    expect(t.gesehen(5, 1)).toBe(false);
  });
});

describe("Touch-Stick", () => {
  test("hat eine Totzone und geht nie ueber 1", () => {
    expect(stickWerte(2, 1, 50)).toEqual({ x: 0, y: 0 });
    const voll = stickWerte(300, 0, 50);
    expect(voll.x).toBeCloseTo(1, 9);
    expect(voll.y).toBeCloseTo(0, 9);
  });
});

describe("Level Korallenlabyrinth", () => {
  const k = KORALLENLABYRINTH;
  const feld = wegfeld(k, Math.floor(k.start.x), Math.floor(k.start.y));
  const weg = (x: number, y: number) => feld[Math.floor(y) * k.breite + Math.floor(x)]!;

  test("ist rundherum zu", () => {
    for (let x = 0; x < k.breite; x++) expect(istWand(k, x, 0) && istWand(k, x, k.hoehe - 1)).toBe(true);
    for (let y = 0; y < k.hoehe; y++) expect(istWand(k, 0, y) && istWand(k, k.breite - 1, y)).toBe(true);
  });

  test("jeder Schatz, jede Zelle und der Ausgang sind erreichbar", () => {
    for (const d of [...k.schaetze, ...k.akkus]) expect(weg(d.x, d.y)).toBeGreaterThan(0);
    const a = k.ausgang!;
    expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => weg(a.x + dx!, a.y + dy!) > 0)).toBe(true);
  });

  test("hat ein Landmark pro Zone und keinen Fisch direkt am Start", () => {
    expect(k.landmarks.map((l) => l.zone).sort()).toEqual([0, 1, 2]);
    for (const f of k.fische) expect(weg(f.x, f.y)).toBeGreaterThan(12);
  });

  test("ist mit allen Schaetzen schaffbar", () => {
    const t = new Tauchgang(k);
    const bot = new Bot(t);
    for (let i = 0; i < 120 * 400 && t.zustand === "tauchen"; i++) t.schritt(DT, bot.eingabe());
    expect(t.zustand).toBe("geschafft");
    expect(t.schaetzeGefunden).toBe(k.schaetze.length);
  });
});
