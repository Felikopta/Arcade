/** Zweite Karte "Eisloch": Aufbau, Wege und duennes Eis. */

import { describe, expect, it } from "vitest";
import { wegVon } from "../src/games/towerdefense/wegkarte";
import { Simulation } from "../src/games/towerdefense/simulation";
import { Gelaende, KARTEN_REIHENFOLGE, bebaubar, karte } from "../src/games/towerdefense/karte";

const EIS = karte("eisloch");

function eisFelder(weg: number[]): number {
  return weg.filter((c) => EIS.gelaende[c] === Gelaende.Eis).length;
}

describe("Karten", () => {
  it("alle Karten bauen und haben Laterne, Nest und mindestens einen Eingang", () => {
    for (const id of KARTEN_REIHENFOLGE) {
      const k = karte(id);
      expect(k.ziel).toBeGreaterThanOrEqual(0);
      expect(k.starts.length).toBeGreaterThanOrEqual(k.breiterEingang ? 1 : 2);
      expect(k.props.some((p) => p.art === "nest")).toBe(true);
    }
  });

  it("Eisloch nutzt den Winter-Skin und den Tag", () => {
    expect(EIS.skin).toBe("winter");
    expect(EIS.stimmung).toBe("tag");
  });

  it("auf duennem Eis darf nichts gebaut werden", () => {
    expect(bebaubar(Gelaende.Eis)).toBe(false);
    const sim = new Simulation(EIS);
    const eis = EIS.gelaende.findIndex((g) => g === Gelaende.Eis);
    expect(sim.baue(eis, 0)).toBe("gelaende");
  });
});

describe("Eisloch-Wege", () => {
  it("von beiden Eingaengen fuehrt fuer jede Art ein Weg zur Laterne", () => {
    const sim = new Simulation(EIS);
    for (const s of sim.starts) {
      for (const w of ["wiesel", "molch", "kurz"] as const) {
        const weg = wegVon(sim.netz.kosten[w], sim.netz.dist[w], s);
        expect(weg[0]).toBe(s);
        expect(weg.at(-1)).toBe(sim.ziel);
      }
    }
  });

  it("Wiesel nehmen die Abkuerzung uebers Eis, Molche meiden es", () => {
    const sim = new Simulation(EIS);
    const s = sim.starts[0]!;
    const wiesel = wegVon(sim.netz.kosten.wiesel, sim.netz.dist.wiesel, s);
    const molch = wegVon(sim.netz.kosten.molch, sim.netz.dist.molch, s);
    expect(eisFelder(wiesel)).toBeGreaterThan(eisFelder(molch));
    expect(eisFelder(molch)).toBeLessThanOrEqual(1);
  });

  it("eine Welle auf dem Eisloch laeuft durch, ohne zu haengen", () => {
    const sim = new Simulation(EIS);
    expect(sim.starteWelle()).toBe(true);
    for (let i = 0; i < 60 * 120 && sim.phase !== "bau"; i++) sim.schritt(1 / 60);
    expect(sim.phase).not.toBe("welle");
  });
});

describe("Schwierigkeit", () => {
  it("Leicht: auch ab Welle 15 nur ein Eingang", () => {
    const leicht = new Simulation(EIS, { zweiterEingang: false });
    const normal = new Simulation(EIS);
    leicht.welle = 14;
    normal.welle = 14;
    expect(leicht.aktiveStarts().length).toBe(1);
    expect(normal.aktiveStarts().length).toBe(2);
  });
});

describe("Offene Wiese (breiter Eingang)", () => {
  const WIESE = karte("wiese");

  it("nutzt ein vorhandenes Theme und hat einen breiten Eingangsbereich", () => {
    expect(WIESE.skin).toBe("wiese");
    expect(WIESE.bereich.length).toBeGreaterThanOrEqual(8);
  });

  it("Gegner starten verteilt ueber den ganzen Bereich", () => {
    const sim = new Simulation(WIESE);
    const starts = new Set<number>();
    for (let i = 0; i < 60; i++) starts.add(sim.spawne("wiesel").nach);
    expect(starts.size).toBeGreaterThanOrEqual(5);
    for (const s of starts) expect(WIESE.bereich).toContain(s);
  });

  it("von jedem Feld des Bereichs fuehrt ein Weg zur Laterne", () => {
    const sim = new Simulation(WIESE);
    for (const s of WIESE.bereich) {
      const weg = wegVon(sim.netz.kosten.wiesel, sim.netz.dist.wiesel, s);
      expect(weg.at(-1)).toBe(sim.ziel);
    }
  });

  it("man kann keinen Teil des Bereichs zubauen", () => {
    const sim = new Simulation(WIESE);
    sim.gluehwuermchen = 1e6;
    let blockiert = 0;
    // Wand direkt vor dem Eingang: Spalte 1 komplett
    for (let y = 0; y < 14; y++) {
      const r = sim.baue(y * 24 + 1, 0);
      if (r === "blockiert") blockiert++;
    }
    expect(blockiert).toBeGreaterThan(0);
    for (const s of WIESE.bereich) {
      const weg = wegVon(sim.netz.kosten.wiesel, sim.netz.dist.wiesel, s);
      expect(weg.at(-1)).toBe(sim.ziel);
    }
  });
});
