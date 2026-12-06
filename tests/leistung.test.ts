/**
 * Leistungstest der Spiellogik: 200 Gegner gleichzeitig auf einem Feld voller
 * Tuerme. Fertig-Kriterium aus dem Fahrplan: 60 FPS mit 200 Gegnern.
 */

import { expect, it } from "vitest";
import { Simulation } from "../src/games/towerdefense/simulation";
import { baueLeistungstest } from "../src/games/towerdefense/leistungstest";

it("200 Gegner: ein Logik-Schritt bleibt unter 1 ms", () => {
  const sim = new Simulation();
  baueLeistungstest(sim, 200);
  const tuerme = sim.turm.filter((t) => t).length;

  const schritte = 1200;
  const t0 = performance.now();
  let minGegner = Infinity;
  for (let i = 0; i < schritte; i++) {
    sim.schritt(1 / 120);
    minGegner = Math.min(minGegner, sim.gegner.length);
  }
  const msProSchritt = (performance.now() - t0) / schritte;
  console.log(`${tuerme} Tuerme, mindestens ${minGegner} Gegner: ${msProSchritt.toFixed(3)} ms pro Logik-Schritt`);

  expect(tuerme).toBeGreaterThan(25);
  expect(minGegner).toBeGreaterThanOrEqual(200);
  expect(msProSchritt).toBeLessThan(1);
});
