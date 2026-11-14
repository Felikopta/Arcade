/**
 * Die reine Rechenlogik von Breakout - ohne Canvas, ohne Browser.
 * Dadurch laesst sie sich mit "npm test" pruefen (siehe tests/breakout.test.ts).
 */

export interface Kreis {
  x: number;
  y: number;
  radius: number;
}

export interface Rechteck {
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

export interface Treffer {
  /** "x" = seitlich getroffen (dx kippt), "y" = oben/unten getroffen (dy kippt) */
  achse: "x" | "y";
  /** um so viel muss der Ball auf dieser Achse verschoben werden, damit er wieder draussen ist */
  verschiebung: number;
}

/**
 * Beruehrt der Ball das Rechteck? Wenn ja: von welcher Seite, und wie weit steckt er drin?
 *
 * Der Ball wird dabei wie ein Quadrat behandelt (AABB). Die kleinere Ueberlappung
 * verraet die Seite, durch die er hineingekommen ist.
 */
export function pruefeKollision(ball: Kreis, r: Rechteck): Treffer | null {
  const beruehrt =
    ball.x + ball.radius >= r.x &&
    ball.x - ball.radius <= r.x + r.breite &&
    ball.y + ball.radius >= r.y &&
    ball.y - ball.radius <= r.y + r.hoehe;
  if (!beruehrt) return null;

  // Wie tief steckt der Ball in jeder Richtung drin?
  const vonLinks = ball.x + ball.radius - r.x;
  const vonRechts = r.x + r.breite - (ball.x - ball.radius);
  const vonOben = ball.y + ball.radius - r.y;
  const vonUnten = r.y + r.hoehe - (ball.y - ball.radius);

  const ueberlappX = Math.min(vonLinks, vonRechts);
  const ueberlappY = Math.min(vonOben, vonUnten);

  if (ueberlappX < ueberlappY) {
    return { achse: "x", verschiebung: vonLinks < vonRechts ? -ueberlappX : ueberlappX };
  }
  return { achse: "y", verschiebung: vonOben < vonUnten ? -ueberlappY : ueberlappY };
}

/** Groesster Abprallwinkel am Schlaegerrand, gemessen von der Senkrechten (60 Grad). */
export const MAX_ABPRALLWINKEL = Math.PI / 3;

/**
 * Neue Flugrichtung nach einem Treffer auf dem Schlaeger.
 * Mitte -> senkrecht nach oben, Rand -> flach zur Seite. Das Tempo bleibt gleich.
 */
export function abprallVomSchlaeger(
  ballX: number,
  schlaegerX: number,
  schlaegerBreite: number,
  tempo: number,
): { vx: number; vy: number } {
  const mitte = schlaegerX + schlaegerBreite / 2;
  // -1 = linker Rand, 0 = Mitte, 1 = rechter Rand
  const treffer = Math.max(-1, Math.min(1, (ballX - mitte) / (schlaegerBreite / 2)));
  const winkel = treffer * MAX_ABPRALLWINKEL;
  return {
    vx: tempo * Math.sin(winkel),
    vy: -tempo * Math.cos(winkel),
  };
}
