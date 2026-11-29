/**
 * Balancing: Wie weit kommen die Bots? npm run balancing zeigt die Tabelle.
 * Die Grenzen sind locker - der Test soll nur melden, wenn eine Aenderung
 * das Spiel kippt (viel zu leicht oder unschaffbar).
 */

import { expect, it } from "vitest";
import { spielePartie } from "./bot";

it("geschickter Bot gewinnt, fauler Bot verliert frueh", () => {
  const geschickt = spielePartie("geschickt");
  const faul = spielePartie("faul");
  console.table(geschickt.wellen);
  console.log(`geschickt: ${geschickt.sieg ? "Sieg" : "verloren"}, ${geschickt.punkte} Punkte`);
  console.log(`faul: verloren in Welle ${faul.wellen.length}`);
  expect(geschickt.sieg).toBe(true);
  expect(faul.sieg).toBe(false);
  expect(faul.wellen.length).toBeLessThanOrEqual(5);
});
