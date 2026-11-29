/**
 * Aufbau fuer den Leistungstest: viele Tuerme und viele Gegner, die nicht sterben.
 * Benutzt von tests/leistung.test.ts (nur Logik) und im Browser ueber
 * index.html?leistungstest (Logik und Zeichnen, mit FPS-Anzeige).
 */

import { SPALTEN, ZEILEN, type Simulation } from "./simulation";
import type { GegnerArt } from "./gegner";

export function baueLeistungstest(sim: Simulation, anzahlGegner = 200): void {
  sim.gluehwuermchen = 1_000_000;
  sim.flammen = 1e9;
  // Mauern in jeder dritten Spalte, Luecke abwechselnd oben und unten
  let reihe = 0;
  for (let x = 5; x <= 15; x += 3) {
    const oben = reihe++ % 2 === 0;
    for (let y = 0; y < ZEILEN; y++) {
      if (oben ? y <= 4 : y >= 12) continue;
      sim.baue(y * SPALTEN + x, (x + y) % 4);
    }
  }
  sim.starteWelle();
  const arten: GegnerArt[] = ["wiesel", "molch", "falter"];
  for (let i = 0; i < anzahlGegner; i++) {
    const g = sim.spawne(arten[i % 3]!);
    g.leben = g.maxLeben = 1e9;
    for (let s = 0; s < 6; s++) sim.schritt(1 / 120);
  }
}
