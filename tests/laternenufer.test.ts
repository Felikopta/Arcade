/** Spezifikation der Kernregeln von OpenTowerDefense: Licht, Wege, Bauen, Enten-Lichter. */

import { describe, expect, it } from "vitest";
import { berechneLicht, helligkeit } from "../src/games/towerdefense/licht";
import { GESPERRT, baueWegkarte, wegVon } from "../src/games/towerdefense/wegkarte";
import { Simulation, STARTS, ZIEL, SPALTEN } from "../src/games/towerdefense/simulation";
import { zelleVon } from "../src/games/towerdefense/karte";

const LAMPION = 2;
const BLASROHR = 1;

function lichtAufWeg(sim: Simulation, weg: number[]): number {
  return weg.reduce((s, c) => s + sim.netz.licht[c]!, 0);
}

describe("Licht", () => {
  it("Kern 3, dann 2, Rand 1", () => {
    expect(helligkeit(3, 0)).toBe(3);
    expect(helligkeit(3, 1.5)).toBe(3);
    expect(helligkeit(3, 2)).toBe(2);
    expect(helligkeit(3, 3)).toBe(1);
    expect(helligkeit(3, 3.2)).toBe(0);
    expect(helligkeit(0, 0)).toBe(0);
  });

  it("Lichter addieren sich bis hoechstens 5", () => {
    const l = berechneLicht(5, 1, [{ x: 2, y: 0, radius: 3 }, { x: 2, y: 0, radius: 3 }]);
    expect(l[2]).toBe(5);
  });
});

describe("Wegkarte", () => {
  it("weicht teuren Feldern aus, sperrt aber nicht", () => {
    // 5 x 3, Ziel rechts in der Mitte; die mittlere Reihe ist teuer
    const preis = new Int32Array([1, 1, 1, 1, 1, 9, 9, 9, 9, 1, 1, 1, 1, 1, 1]);
    const k = { breite: 5, hoehe: 3, preis };
    const dist = baueWegkarte(k, 9);
    const weg = wegVon(k, dist, 5);
    expect(weg[0]).toBe(5);
    expect(weg.at(-1)).toBe(9);
    expect(weg.slice(1, -1).every((c) => c < 5 || c >= 10)).toBe(true);
    // ganz gesperrt: kein Weg
    const zu = { breite: 5, hoehe: 3, preis: preis.map((p, i) => (i % 5 === 2 ? GESPERRT : p)) };
    expect(wegVon(zu, baueWegkarte(zu, 9), 5)).toEqual([]);
  });
});

describe("Simulation", () => {
  it("Wiesel meiden das Licht, der kuerzeste Weg nicht", () => {
    const sim = new Simulation();
    // Lampion mitten auf den direkten Weg
    const direkt = sim.pfade(sim.netz, "kurz")[0]!;
    const mitteWeg = direkt[Math.floor(direkt.length / 2)]!;
    let gebaut = false;
    for (const c of [mitteWeg, mitteWeg - SPALTEN, mitteWeg + SPALTEN, mitteWeg + 1]) {
      if (sim.baue(c, LAMPION) === null) {
        gebaut = true;
        break;
      }
    }
    expect(gebaut).toBe(true);
    const wiesel = sim.pfade(sim.netz, "wiesel")[0]!;
    const kurz = sim.pfade(sim.netz, "kurz")[0]!;
    expect(lichtAufWeg(sim, wiesel)).toBeLessThan(lichtAufWeg(sim, kurz));
  });

  it("verweigert einen Turm, der den letzten Weg abschneidet", () => {
    const sim = new Simulation();
    sim.gluehwuermchen = 10_000;
    const ring = [zelleVon(16, 5), zelleVon(17, 5), zelleVon(16, 6), zelleVon(16, 7), zelleVon(15, 6), zelleVon(15, 5)];
    const ergebnisse = ring.map((c) => sim.baue(c, BLASROHR));
    expect(ergebnisse).toContain("blockiert");
    for (const s of STARTS) expect(sim.pfade(sim.netz, "kurz").length).toBeGreaterThan(0), expect(sim.netz.dist.kurz[s]).toBeGreaterThan(0);
  });

  it("ohne Tuerme loescht Welle 1 sechs Flammen", () => {
    const sim = new Simulation();
    sim.starteWelle();
    for (let i = 0; i < 120 * 60 && sim.phase === "welle"; i++) sim.schritt(1 / 120);
    expect(sim.flammen).toBe(20 - 6);
    expect(sim.phase).toBe("bau");
  });

  it("Verkaufen bringt 70 % zurueck", () => {
    const sim = new Simulation();
    const c = zelleVon(8, 5);
    expect(sim.baue(c, BLASROHR)).toBeNull();
    expect(sim.gluehwuermchen).toBe(150 - 40);
    sim.verkaufe(c);
    expect(sim.gluehwuermchen).toBe(150 - 40 + 28);
  });

  it("Licht abdecken aendert die Wege, danach 5 s Abklingzeit", () => {
    const sim = new Simulation();
    const c = zelleVon(9, 7);
    expect(sim.baue(c, LAMPION)).toBeNull();
    const mitLicht = sim.netz.licht[zelleVon(9, 8)]!;
    expect(mitLicht).toBeGreaterThan(0);
    expect(sim.schalteLicht(c)).toBe(true);
    expect(sim.netz.licht[zelleVon(9, 8)]).toBe(0);
    expect(sim.schalteLicht(c)).toBe(false); // Abklingzeit
    for (let i = 0; i < 120 * 5 + 1; i++) sim.schritt(1 / 120);
    expect(sim.schalteLicht(c)).toBe(true);
    expect(sim.netz.licht[zelleVon(9, 8)]).toBe(mitLicht);
  });

  it("Falter umkreisen einen leuchtenden Lampion", () => {
    const sim = new Simulation();
    const c = zelleVon(6, 7);
    expect(sim.baue(c, LAMPION)).toBeNull();
    sim.starteWelle();
    const f = sim.spawne("falter");
    f.leben = f.maxLeben = 1e9;
    let gekreist = false;
    for (let i = 0; i < 120 * 10; i++) {
      sim.schritt(1 / 120);
      if (f.kreisZeit > 0) gekreist = true;
    }
    expect(gekreist).toBe(true);
    expect(f.besucht.has(c)).toBe(true);
  });

  it("der Nebel-Waechter verschluckt das Licht naher Tuerme", () => {
    const sim = new Simulation();
    sim.gluehwuermchen = 10_000;
    const c = zelleVon(3, 6);
    expect(sim.baue(c, LAMPION)).toBeNull();
    sim.starteWelle();
    const boss = sim.spawne("waechter");
    boss.leben = boss.maxLeben = 1e9;
    let dunkel = false;
    for (let i = 0; i < 120 * 6; i++) {
      sim.schritt(1 / 120);
      if (sim.turm[c]!.verschluckt) dunkel = true;
    }
    expect(dunkel).toBe(true);
  });

  it("Ziel ist erreichbar von beiden Eingaengen", () => {
    const sim = new Simulation();
    for (const s of STARTS) expect(sim.netz.dist.kurz[s]).toBeGreaterThan(0);
    expect(sim.netz.dist.kurz[ZIEL]).toBe(0);
  });
});

const FACKEL = 3;
const KOMMANDANT = 4;
const KATAPULT = 0;

describe("Fackel und Kommandant", () => {
  /** Drei Gegner dicht beieinander vor einer Fackel, unsterblich; misst Schaden an den hinteren beiden. */
  function kettenSchaden(spezial: 0 | 1 | null): { erstes: number; andere: number; kette: number } {
    const sim = new Simulation();
    sim.gluehwuermchen = 10_000;
    const c = zelleVon(6, 6);
    expect(sim.baue(c, FACKEL)).toBeNull();
    if (spezial !== null) {
      sim.ausbauen(c, 0);
      sim.ausbauen(c, spezial);
    }
    sim.starteWelle();
    const m = { x: 6.5 * 56, y: 7.5 * 56 };
    const g = [0, 1, 2].map((i) => {
      const e = sim.spawne("molch");
      e.x = e.vorherX = m.x + i * 40;
      e.y = e.vorherY = m.y;
      e.leben = e.maxLeben = 1e9;
      e.starre = 999; // stehen bleiben
      return e;
    });
    let kette = 0;
    for (let i = 0; i < 120 * 2; i++) {
      sim.schritt(1 / 120);
      kette = Math.max(kette, sim.turm[c]!.kette.length);
    }
    const verlust = g.map((e) => 1e9 - e.leben);
    return { erstes: Math.max(...verlust), andere: verlust.reduce((a, b) => a + b, 0) - Math.max(...verlust), kette };
  }

  it("Kettenstrahl trifft zwei weitere Ziele spuerbar", () => {
    const ohne = kettenSchaden(1); // Klare Linse
    const mit = kettenSchaden(0); // Kettenstrahl
    expect(ohne.andere).toBe(0);
    expect(mit.kette).toBe(2);
    expect(mit.andere).toBeGreaterThan(mit.erstes * 0.9);
  });

  it("Kommandant: nur einer, Aura macht Nachbarn schneller", () => {
    const sim = new Simulation();
    sim.gluehwuermchen = 10_000;
    const k = zelleVon(8, 8);
    const t = zelleVon(9, 8);
    expect(sim.baue(t, KATAPULT)).toBeNull();
    expect(sim.auraFaktor(sim.turm[t]!)).toBe(1);
    expect(sim.baue(k, KOMMANDANT)).toBeNull();
    expect(sim.auraFaktor(sim.turm[t]!)).toBeCloseTo(1.2);
    expect(sim.bauverbot(zelleVon(10, 10), KOMMANDANT)).toBe("einmalig");
  });

  it("Grosser Quak laesst nahe Gegner erstarren, dann 30 s Abklingzeit", () => {
    const sim = new Simulation();
    sim.gluehwuermchen = 10_000;
    const k = zelleVon(8, 8);
    expect(sim.baue(k, KOMMANDANT)).toBeNull();
    sim.starteWelle();
    const g = sim.spawne("wiesel");
    g.x = g.vorherX = 8.5 * 56 + 40;
    g.y = g.vorherY = 8.5 * 56;
    expect(sim.grosserQuak()).toBe(true);
    expect(g.starre).toBeGreaterThan(0);
    const x = g.x;
    sim.schritt(0.5);
    expect(g.x).toBe(x);
    expect(sim.grosserQuak()).toBe(false);
    expect(sim.quakAbklingen).toBeGreaterThan(29);
  });
});
