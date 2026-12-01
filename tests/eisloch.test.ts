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
  it("alle Karten bauen und haben Laterne, Nest und zwei Eingaenge", () => {
    for (const id of KARTEN_REIHENFOLGE) {
      const k = karte(id);
      expect(k.ziel).toBeGreaterThanOrEqual(0);
      expect(k.starts.length).toBe(2);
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
