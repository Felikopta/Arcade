// Kleine Bruchstücke, die beim Zerstören eines Ziegels wegfliegen.
// Jedes Partikel hat Position, Geschwindigkeit und eine Lebensdauer.

const SCHWERKRAFT = 900;   // Pixel pro Sekunde²
const LEBENSDAUER = 0.6;   // Sekunden

interface Partikel {
  x: number;
  y: number;
  vx: number;   // Pixel pro Sekunde
  vy: number;
  groesse: number;
  alter: number;   // Sekunden seit der Entstehung
  farbe: string;
}

function zufall(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class Partikelsystem {
  private partikel: Partikel[] = [];

  // Verteilt Bruchstücke über die Fläche des Ziegels.
  // stossX/stossY: Flugrichtung des Balls, die Stücke fliegen leicht in diese Richtung mit
  ziegelbruch(
    x: number,
    y: number,
    breite: number,
    hoehe: number,
    farbe: string,
    stossX: number,
    stossY: number
  ): void {
    for (let i = 0; i < 14; i++) {
      this.partikel.push({
        x: x + zufall(0, breite),
        y: y + zufall(0, hoehe),
        vx: zufall(-160, 160) + stossX * 25,
        vy: zufall(-220, 40) + stossY * 25,
        groesse: zufall(3, 7),
        alter: 0,
        farbe,
      });
    }
  }

  // dt = vergangene Zeit seit dem letzten Bild in Sekunden
  aktualisieren(dt: number): void {
    for (const p of this.partikel) {
      p.vy += SCHWERKRAFT * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alter += dt;
    }
    // abgelaufene Partikel entfernen
    this.partikel = this.partikel.filter(p => p.alter < LEBENSDAUER);
  }

  zeichnen(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const p of this.partikel) {
      const rest = 1 - p.alter / LEBENSDAUER;   // 1 = neu, 0 = verschwunden
      ctx.globalAlpha = rest;
      ctx.fillStyle = p.farbe;
      const g = p.groesse * (0.5 + 0.5 * rest);
      ctx.fillRect(p.x - g / 2, p.y - g / 2, g, g);
    }
    ctx.restore();
  }

  leeren(): void {
    this.partikel = [];
  }
}
