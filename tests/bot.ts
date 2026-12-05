/**
 * Bot-Spieler fuers Balancing. Spielt ganze Partien in der Simulation durch,
 * ohne Browser, in wenigen Millisekunden.
 *
 *  - "geschickt": baut neben die Wege der naechsten Welle, dorthin, wo ein Turm
 *    die meisten Wegfelder abdeckt. Mischt Blasrohr, Katapult und spaeter Fackeln,
 *    baut aus, wenn Geld uebrig ist. Lichter nutzt er nur nebenbei (Katapult,
 *    Fackel) - ein Mensch, der mit Lampions Gassen baut, hat es leichter.
 *  - "faul": baut gar nichts.
 */

import { Simulation, SPALTEN, FELD, ZIEL, feldVon, mitte } from "../src/games/towerdefense/simulation";
import { TUERME } from "../src/games/towerdefense/tuerme";
import { WELLEN } from "../src/games/towerdefense/wellen";
import type { WegArt } from "../src/games/towerdefense/gegner";

export type Strategie = "geschickt" | "faul";

export interface WellenErgebnis {
  welle: number;
  verloren: number;
  flammen: number;
  gluehwuermchen: number;
  tuerme: number;
}

export interface Partie {
  sieg: boolean;
  wellen: WellenErgebnis[];
  punkte: number;
}

const REIHENFOLGE = [1, 0, 1, 0, 3, 1, 0, 3]; // Blasrohr, Katapult, ..., Fackel

function relevanteWege(sim: Simulation): number[] {
  const felder: number[] = [];
  const wege = new Set<WegArt>();
  for (const a of sim.artenDerWelle()) {
    if (a === "wiesel") wege.add("wiesel");
    else if (a === "molch") wege.add("molch");
    else wege.add("kurz");
  }
  if (sim.artenDerWelle().includes("falter")) {
    // Falter fliegen gerade zur Laterne: Felder auf der Linie mitzaehlen
    const z = mitte(ZIEL);
    for (const st of sim.aktiveStarts()) {
      const a = mitte(st);
      for (let i = 0; i <= 20; i++) felder.push(feldVon(a.x + ((z.x - a.x) * i) / 20, a.y + ((z.y - a.y) * i) / 20));
    }
  }
  if (wege.size === 0 && felder.length === 0) wege.add("kurz");
  for (const w of wege) for (const p of sim.pfade(sim.netz, w)) felder.push(...p);
  return felder;
}

function bauen(sim: Simulation, zug: { n: number }): void {
  for (let runde = 0; runde < 40; runde++) {
    let index = REIHENFOLGE[zug.n % REIHENFOLGE.length]!;
    // Fackel noch zu teuer: lieber jetzt etwas Billiges als gar nichts
    if (sim.gluehwuermchen < TUERME[index]!.kosten) index = sim.artenDerWelle().includes("molch") ? 0 : 1;
    const typ = TUERME[index]!;
    if (sim.gluehwuermchen < typ.kosten) break;
    const weg = relevanteWege(sim);
    let beste = -1;
    let besteDeckung = 0;
    for (let c = 0; c < sim.turm.length; c++) {
      if (sim.bauverbot(c, index)) continue;
      const m = mitte(c);
      let deckung = 0;
      for (const w of weg) {
        const p = mitte(w);
        if (Math.hypot(p.x - m.x, p.y - m.y) <= typ.reichweite * FELD) deckung++;
      }
      if (deckung > besteDeckung) {
        besteDeckung = deckung;
        beste = c;
      }
    }
    if (beste < 0) break;
    sim.baue(beste, index);
    zug.n++;
  }
  // Rest in Ausbauten stecken, billigster zuerst
  for (let runde = 0; runde < 20; runde++) {
    let bester = -1;
    let besteKosten = Infinity;
    for (const t of sim.turm) {
      if (!t || t.typ.art === "lampion") continue;
      const k = sim.ausbauKosten(t);
      if (k !== null && k < besteKosten) {
        besteKosten = k;
        bester = t.zelle;
      }
    }
    if (bester < 0 || besteKosten > sim.gluehwuermchen) break;
    sim.ausbauen(bester, 0);
  }
}

export function spielePartie(strategie: Strategie): Partie {
  const sim = new Simulation();
  const zug = { n: 0 };
  const wellen: WellenErgebnis[] = [];
  while (sim.phase === "bau" && sim.welle < WELLEN.length) {
    if (strategie === "geschickt") bauen(sim, zug);
    sim.starteWelle();
    let schritte = 0;
    while ((sim.phase as string) === "welle" && schritte++ < 120 * 600) sim.schritt(1 / 120);
    let tuerme = 0;
    for (const t of sim.turm) if (t) tuerme++;
    wellen.push({ welle: sim.welle, verloren: sim.verlorenInWelle, flammen: sim.flammen, gluehwuermchen: sim.gluehwuermchen, tuerme });
  }
  return { sieg: sim.phase === "sieg", wellen, punkte: sim.punkte };
}

/** Kartenausschnitt als Text, nur fuers Debuggen */
export function karteAlsText(sim: Simulation): string {
  let s = "";
  for (let c = 0; c < sim.turm.length; c++) {
    const t = sim.turm[c];
    s += t ? t.typ.art[0]!.toUpperCase() : ".";
    if (c % SPALTEN === SPALTEN - 1) s += "\n";
  }
  return s;
}
