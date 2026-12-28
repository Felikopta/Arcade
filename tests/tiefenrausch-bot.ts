/**
 * Spielt Tiefenrausch: holt alle Schaetze, laedt nach, wenn der Akku knapp wird,
 * leuchtet Fische an, die ihm zu nahe kommen, und schwimmt dann zum Ausgang.
 * Spielt bewusst nicht perfekt - er soll zeigen, dass das Level schaffbar ist.
 */

import { istFrei, wegfeld, type Punkt } from "../src/games/tiefenrausch/karte";
import { normWinkel, type Eingabe, type Tauchgang } from "../src/games/tiefenrausch/simulation";
import { siehtMan } from "../src/games/tiefenrausch/strahl";

export class Bot {
  private readonly t: Tauchgang;
  private readonly alleSchaetze: boolean;

  constructor(t: Tauchgang, alleSchaetze = true) {
    this.t = t;
    this.alleSchaetze = alleSchaetze;
  }

  eingabe(): Eingabe {
    const t = this.t;
    const fisch = t.fische
      .filter((f) => f.jagt && f.geblendet <= 0 && Math.hypot(f.x - t.x, f.y - t.y) < 4.5 && siehtMan(t.karte, t, f))
      .sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
    if (fisch && t.akku > 0) {
      return { vor: 0, seit: 0, dreh: this.drehZu(fisch), kegelWechsel: !t.breit };
    }
    const ziel = this.naechsterSchritt();
    const weg = Math.abs(normWinkel(Math.atan2(ziel.y - t.y, ziel.x - t.x) - t.winkel));
    return { vor: weg < 0.5 ? 1 : 0, seit: 0, dreh: this.drehZu(ziel), kegelWechsel: t.breit };
  }

  private drehZu(p: Punkt): number {
    const w = normWinkel(Math.atan2(p.y - this.t.y, p.x - this.t.x) - this.t.winkel);
    return Math.max(-1, Math.min(1, w * 5));
  }

  private naechsterSchritt(): Punkt {
    const t = this.t;
    const k = t.karte;
    const von = wegfeld(k, Math.floor(t.x), Math.floor(t.y));
    const schritte = (p: Punkt) => von[Math.floor(p.y) * k.breite + Math.floor(p.x)]!;
    const nah = (a: Punkt, b: Punkt) => schritte(a) - schritte(b);
    const offen = t.funde.filter((f) => f.da && f.art === "schatz").sort(nah);
    const akku = t.funde.filter((f) => f.da && f.art === "akku").sort(nah)[0];

    let ziel: Punkt | undefined = this.alleSchaetze ? offen[0] : undefined;
    if (akku && t.akku < 0.6 && (t.akku < 0.35 || schritte(akku) < 8)) ziel = akku;
    if (!ziel) {
      const a = k.ausgang!;
      ziel = [[0, -1], [0, 1], [-1, 0], [1, 0]]
        .map(([dx, dy]) => ({ x: a.x + dx!, y: a.y + dy! }))
        .find((p) => schritte(p) >= 0)!;
      if (schritte(ziel) === 0) return a;
    }
    const zumZiel = wegfeld(k, Math.floor(ziel.x), Math.floor(ziel.y));
    const cx = Math.floor(t.x);
    const cy = Math.floor(t.y);
    const hier = zumZiel[cy * k.breite + cx]!;
    if (hier === 0) return ziel;
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as const) {
      if (istFrei(k, nx, ny) && zumZiel[ny * k.breite + nx] === hier - 1) return { x: nx + 0.5, y: ny + 0.5 };
    }
    return ziel;
  }
}
