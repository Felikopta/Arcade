/**
 * Raycasting per DDA: Der Strahl springt von Gitterlinie zu Gitterlinie,
 * statt in kleinen Schritten zu tasten. So kann er keine Wand uebersehen.
 */

import { istWand, type Karte, type Punkt } from "./karte";

export interface Treffer {
  zelleX: number;
  zelleY: number;
  /**
   * In Laengen von `dir`. Mit normiertem dir ist das der echte Abstand. Mit
   * dir = Blickrichtung + Kameraebene * Spalte ist es gleich der senkrechte
   * Abstand zur Kamera, also schon ohne Fischaugen-Effekt.
   */
  abstand: number;
  /** "x": eine senkrechte Gitterlinie wurde getroffen, "y": eine waagrechte */
  seite: "x" | "y";
  /** Trefferstelle auf der Wand, 0..1 - die Spalte der Textur */
  wandU: number;
}

export function castRay(karte: Karte, pos: Punkt, dir: Punkt): Treffer {
  let zelleX = Math.floor(pos.x);
  let zelleY = Math.floor(pos.y);
  // Genau auf einer Gitterlinie und Blick nach links/oben: die Zelle davor zaehlt.
  if (dir.x < 0 && zelleX === pos.x) zelleX--;
  if (dir.y < 0 && zelleY === pos.y) zelleY--;

  const schrittX = dir.x < 0 ? -1 : 1;
  const schrittY = dir.y < 0 ? -1 : 1;
  // Parallel zur Achse wird die andere Gitterlinie nie erreicht. Infinity ausdruecklich
  // setzen, sonst entsteht auf der Linie 0 * Infinity = NaN.
  const deltaX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
  const deltaY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
  let naechsteX = dir.x === 0 ? Infinity : (dir.x < 0 ? pos.x - zelleX : zelleX + 1 - pos.x) * deltaX;
  let naechsteY = dir.y === 0 ? Infinity : (dir.y < 0 ? pos.y - zelleY : zelleY + 1 - pos.y) * deltaY;

  let abstand = 0;
  let seite: "x" | "y" = Math.abs(dir.x) >= Math.abs(dir.y) ? "x" : "y";

  // Jeder Strahl endet: ausserhalb der Karte ist alles Wand.
  while (!istWand(karte, zelleX, zelleY)) {
    if (naechsteX <= naechsteY) {
      abstand = naechsteX;
      naechsteX += deltaX;
      zelleX += schrittX;
      seite = "x";
    } else {
      abstand = naechsteY;
      naechsteY += deltaY;
      zelleY += schrittY;
      seite = "y";
    }
  }

  const entlang = seite === "x" ? pos.y + dir.y * abstand : pos.x + dir.x * abstand;
  return { zelleX, zelleY, abstand, seite, wandU: entlang - Math.floor(entlang) };
}

/** Freie Sicht zwischen zwei Punkten? */
export function siehtMan(karte: Karte, von: Punkt, nach: Punkt): boolean {
  const dx = nach.x - von.x;
  const dy = nach.y - von.y;
  const weit = Math.hypot(dx, dy);
  if (weit < 1e-6) return true;
  return castRay(karte, von, { x: dx / weit, y: dy / weit }).abstand >= weit;
}
