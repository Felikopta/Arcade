import { describe, expect, it } from "vitest";
import {
  MAX_ABPRALLWINKEL,
  abprallVomSchlaeger,
  pruefeKollision,
} from "../src/games/breakout/kollision";

// Ein Ziegel wie im Spiel: 100 breit, 20 hoch, linke obere Ecke bei (100, 100)
const ZIEGEL = { x: 100, y: 100, breite: 100, hoehe: 20 };
const RADIUS = 10;

function ball(x: number, y: number) {
  return { x, y, radius: RADIUS };
}

describe("pruefeKollision", () => {
  it("meldet nichts, wenn der Ball weit weg ist", () => {
    expect(pruefeKollision(ball(300, 300), ZIEGEL)).toBeNull();
  });

  it("meldet nichts, wenn der Ball knapp vorbeifliegt", () => {
    // Unterkante des Ziegels bei y = 120, Oberkante des Balls bei 121
    expect(pruefeKollision(ball(150, 131), ZIEGEL)).toBeNull();
  });

  it("Treffer von unten: y-Achse, Ball wird nach unten geschoben", () => {
    // Ball steckt 2 px von unten im Ziegel
    const t = pruefeKollision(ball(150, 128), ZIEGEL);
    expect(t).toEqual({ achse: "y", verschiebung: 2 });
  });

  it("Treffer von oben: y-Achse, Ball wird nach oben geschoben", () => {
    const t = pruefeKollision(ball(150, 93), ZIEGEL);
    expect(t).toEqual({ achse: "y", verschiebung: -3 });
  });

  it("Treffer von links: x-Achse, Ball wird nach links geschoben", () => {
    const t = pruefeKollision(ball(94, 110), ZIEGEL);
    expect(t).toEqual({ achse: "x", verschiebung: -4 });
  });

  it("Treffer von rechts: x-Achse, Ball wird nach rechts geschoben", () => {
    const t = pruefeKollision(ball(207, 110), ZIEGEL);
    expect(t).toEqual({ achse: "x", verschiebung: 3 });
  });

  it("an der Ecke entscheidet die kleinere Ueberlappung", () => {
    // 1 px seitlich drin, 5 px von unten drin -> seitlicher Treffer
    const t = pruefeKollision(ball(91, 125), ZIEGEL);
    expect(t?.achse).toBe("x");
  });

  it("nach dem Herausschieben gibt es keinen zweiten Treffer mit Tiefe", () => {
    const b = ball(150, 128);
    const t = pruefeKollision(b, ZIEGEL)!;
    b.y += t.verschiebung;
    // Der Ball liegt jetzt genau an der Kante an, steckt aber nicht mehr drin
    expect(pruefeKollision(b, ZIEGEL)?.verschiebung ?? 0).toBeCloseTo(0);
  });
});

describe("abprallVomSchlaeger", () => {
  const SCHLAEGER_X = 300;
  const SCHLAEGER_BREITE = 140;
  const TEMPO = 340;

  it("Mitte: senkrecht nach oben", () => {
    const v = abprallVomSchlaeger(370, SCHLAEGER_X, SCHLAEGER_BREITE, TEMPO);
    expect(v.vx).toBeCloseTo(0);
    expect(v.vy).toBeCloseTo(-TEMPO);
  });

  it("rechter Rand: flach nach rechts oben", () => {
    const v = abprallVomSchlaeger(440, SCHLAEGER_X, SCHLAEGER_BREITE, TEMPO);
    expect(v.vx).toBeCloseTo(TEMPO * Math.sin(MAX_ABPRALLWINKEL));
    expect(v.vy).toBeCloseTo(-TEMPO * Math.cos(MAX_ABPRALLWINKEL));
    expect(v.vx).toBeGreaterThan(Math.abs(v.vy)); // flacher als 45 Grad
  });

  it("linker Rand: spiegelverkehrt zum rechten", () => {
    const links = abprallVomSchlaeger(300, SCHLAEGER_X, SCHLAEGER_BREITE, TEMPO);
    const rechts = abprallVomSchlaeger(440, SCHLAEGER_X, SCHLAEGER_BREITE, TEMPO);
    expect(links.vx).toBeCloseTo(-rechts.vx);
    expect(links.vy).toBeCloseTo(rechts.vy);
  });

  it("das Tempo bleibt immer gleich", () => {
    for (const x of [300, 320, 355, 370, 401, 440]) {
      const v = abprallVomSchlaeger(x, SCHLAEGER_X, SCHLAEGER_BREITE, TEMPO);
      expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(TEMPO);
    }
  });

  it("der Ball fliegt immer nach oben, nie waagrecht oder nach unten", () => {
    // Auch wenn der Ball ueber den Rand hinausragt, wird der Winkel begrenzt
    const v = abprallVomSchlaeger(500, SCHLAEGER_X, SCHLAEGER_BREITE, TEMPO);
    expect(v.vy).toBeLessThan(0);
    expect(v.vy).toBeCloseTo(-TEMPO * Math.cos(MAX_ABPRALLWINKEL));
  });
});
