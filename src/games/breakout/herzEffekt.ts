// Effekt beim Verlust eines Lebens (alle Zeiten in Millisekunden ab dem Treffer):
//
//   0 –  50  Treffer:     Flash (weiß → rot), kompakter Funken-Burst, Herz erscheint weißglühend
//  50 – 300  Zerstörung:  Herz staucht sich (Squash), streckt sich (Stretch) und explodiert
//                         bei 220 ms in Bruchstücke, dazu eine kräftige Schockwelle
// 300 – 650  Nachklingen: Bruchstücke verblassen und driften nach unten weg
//
// Läuft gleichzeitig mit LebenEffekt (das kleine Herz in der Anzeige).
// Das Wackeln übernimmt LebenEffekt, damit das Feld nicht doppelt wackelt.

const SQUASH_START = 50;
const STRETCH_START = 140;
const EXPLOSION = 220;
const NACHKLINGEN = 300;
const GESAMT = 650;

const HERZ_FARBE = "#e5484d";
const BRUCH_FARBEN = ["#e5484d", "#e5484d", "#ff7a85", "#c22f3a", "#ffd0d4"];
const FUNKEN_FARBEN = ["#ffffff", "#ffe9a8", "#ffb08a"];

interface Funke {
  vx: number; // Startgeschwindigkeit in Pixel pro Sekunde
  vy: number;
  laenge: number;
  farbe: string;
}

interface Bruchstueck {
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  groesse: number;
  winkel: number;
  drehung: number; // Bogenmaß pro Sekunde
  farbe: string;
}

function zufall(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function zufallsElement<T>(liste: T[]): T {
  return liste[Math.floor(Math.random() * liste.length)] as T;
}

function begrenze(t: number): number {
  return Math.min(Math.max(t, 0), 1);
}

function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

// Strecke, die ein Teilchen mit Luftwiderstand zurücklegt:
// Es startet mit v und wird immer langsamer (k = wie stark es bremst)
function wegMitBremsung(v: number, k: number, sek: number): number {
  return (v * (1 - Math.exp(-k * sek))) / k;
}

export class HerzEffekt {
  private startZeit = 0;
  private funken: Funke[] = [];
  private bruchstuecke: Bruchstueck[] = [];
  private beimNachklingen: (() => void) | null = null;
  private nachklingenGemeldet = false;

  constructor(
    private mitteX: number,
    private mitteY: number,
    private skala: number, // Größe des Herzens (ca. 32 × skala Pixel breit)
    private canvasBreite: number,
    private canvasHoehe: number
  ) { }

  // Punkt auf dem Herzen. t = Winkel 0..2π, r = 0 (Mitte) bis 1 (Rand)
  private herzPunkt(t: number, r: number = 1): { x: number; y: number } {
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return {
      x: this.mitteX + x * this.skala * r,
      y: this.mitteY - y * this.skala * r, // minus, weil y im Canvas nach unten wächst
    };
  }

  // beimNachklingen wird einmal aufgerufen, sobald die Nachklingen-Phase beginnt
  starten(zeit: number, beimNachklingen?: () => void): void {
    this.startZeit = zeit;
    this.beimNachklingen = beimNachklingen ?? null;
    this.nachklingenGemeldet = false;

    // Kompakter Funken-Burst aus der Mitte (sofort beim Treffer)
    this.funken = [];
    for (let i = 0; i < 46; i++) {
      const winkel = zufall(0, Math.PI * 2);
      const tempo = zufall(500, 1400);
      this.funken.push({
        vx: Math.cos(winkel) * tempo,
        vy: Math.sin(winkel) * tempo,
        laenge: zufall(10, 26),
        farbe: zufallsElement(FUNKEN_FARBEN),
      });
    }

    // Bruchstücke des Herzens (fliegen erst bei der Explosion los)
    this.bruchstuecke = [];
    for (let i = 0; i < 130; i++) {
      const punkt = this.herzPunkt(zufall(0, Math.PI * 2), Math.sqrt(Math.random()));
      const winkel = Math.atan2(punkt.y - this.mitteY, punkt.x - this.mitteX) + zufall(-0.35, 0.35);
      const tempo = zufall(380, 1100);
      this.bruchstuecke.push({
        startX: punkt.x,
        startY: punkt.y,
        vx: Math.cos(winkel) * tempo,
        vy: Math.sin(winkel) * tempo,
        groesse: zufall(3, 9),
        winkel: zufall(0, Math.PI * 2),
        drehung: zufall(-14, 14),
        farbe: zufallsElement(BRUCH_FARBEN),
      });
    }
  }

  // Einmal pro Bild aufrufen: meldet den Beginn des Nachklingens
  aktualisieren(zeit: number): void {
    if (!this.nachklingenGemeldet && zeit - this.startZeit >= NACHKLINGEN) {
      this.nachklingenGemeldet = true;
      this.beimNachklingen?.();
    }
  }

  fertig(zeit: number): boolean {
    return zeit - this.startZeit >= GESAMT;
  }

  // Wie weit das Spielfeld gerade wackeln soll (stark beim Treffer und bei der Explosion)
  verwacklung(zeit: number): { x: number; y: number } {
    const e = zeit - this.startZeit;
    let staerke = 0;
    if (e < 180) staerke = 9 * (1 - e / 180);
    if (e >= EXPLOSION && e < EXPLOSION + 200) staerke = Math.max(staerke, 12 * (1 - (e - EXPLOSION) / 200));
    return { x: zufall(-staerke, staerke), y: zufall(-staerke, staerke) };
  }

  zeichnen(ctx: CanvasRenderingContext2D, zeit: number): void {
    const e = zeit - this.startZeit;

    this.zeichneAbdunkeln(ctx, e);
    this.zeichneFlash(ctx, e);

    if (e < EXPLOSION) {
      this.zeichneHerz(ctx, e);
    }

    // kleine Schockwelle beim Treffer, große bei der Explosion
    this.zeichneRing(ctx, e, 200, 10, 130, 8, "255, 255, 255");
    this.zeichneRing(ctx, e - EXPLOSION, 400, 40, 340, 20, "255, 200, 205");
    this.zeichneRing(ctx, e - EXPLOSION - 70, 340, 30, 250, 7, "255, 255, 255");

    this.zeichneFunken(ctx, e);
    if (e >= EXPLOSION) {
      this.zeichneBruchstuecke(ctx, e - EXPLOSION, e);
    }
  }

  private zeichneAbdunkeln(ctx: CanvasRenderingContext2D, e: number): void {
    const deckkraft = 0.4 * (1 - begrenze((e - (GESAMT - 200)) / 200));
    ctx.save();
    ctx.fillStyle = `rgba(20, 11, 26, ${deckkraft})`;
    ctx.fillRect(0, 0, this.canvasBreite, this.canvasHoehe);
    ctx.restore();
  }

  // Ganzer Bildschirm blitzt erst weiß, dann rot auf
  private zeichneFlash(ctx: CanvasRenderingContext2D, e: number): void {
    const weiss = 0.75 * (1 - begrenze(e / 60));
    const rot = 0.45 * (1 - begrenze(e / 200));
    ctx.save();
    if (rot > 0) {
      ctx.fillStyle = `rgba(229, 72, 77, ${rot})`;
      ctx.fillRect(0, 0, this.canvasBreite, this.canvasHoehe);
    }
    if (weiss > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${weiss})`;
      ctx.fillRect(0, 0, this.canvasBreite, this.canvasHoehe);
    }
    ctx.restore();
  }

  // Squash & Stretch: erst breit und flach, dann schmal und hoch, dann Explosion
  private herzSkalierung(e: number): { sx: number; sy: number } {
    if (e < SQUASH_START) {
      const s = 1.15 - 0.15 * (e / SQUASH_START); // kurzes "Aufploppen"
      return { sx: s, sy: s };
    }
    if (e < STRETCH_START) {
      const p = easeOut((e - SQUASH_START) / (STRETCH_START - SQUASH_START));
      return { sx: 1 + 0.3 * p, sy: 1 - 0.3 * p };
    }
    const p = Math.pow((e - STRETCH_START) / (EXPLOSION - STRETCH_START), 2);
    return { sx: 1.3 - 0.55 * p, sy: 0.7 + 0.6 * p };
  }

  private zeichneHerz(ctx: CanvasRenderingContext2D, e: number): void {
    const { sx, sy } = this.herzSkalierung(e);
    const gluehen = 1 - begrenze(e / 90); // am Anfang weißglühend

    ctx.save();
    ctx.translate(this.mitteX, this.mitteY);
    ctx.scale(sx, sy);
    ctx.translate(-this.mitteX, -this.mitteY);

    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const p = this.herzPunkt((i / 80) * Math.PI * 2);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();

    ctx.shadowColor = HERZ_FARBE;
    ctx.shadowBlur = 40;
    ctx.fillStyle = HERZ_FARBE;
    ctx.fill();

    if (gluehen > 0) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(255, 255, 255, ${gluehen})`;
      ctx.fill();
    }
    ctx.restore();
  }

  // Ring, der sich ausdehnt, dünner wird und verblasst. e = Zeit seit Start des Rings
  private zeichneRing(
    ctx: CanvasRenderingContext2D,
    e: number,
    dauer: number,
    startRadius: number,
    endRadius: number,
    dicke: number,
    farbeRGB: string
  ): void {
    if (e < 0 || e > dauer) return;
    const q = e / dauer;
    ctx.save();
    ctx.strokeStyle = `rgba(${farbeRGB}, ${1 - q})`;
    ctx.lineWidth = dicke * (1 - q) + 1;
    ctx.shadowColor = `rgba(${farbeRGB}, 1)`;
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(this.mitteX, this.mitteY, startRadius + easeOut(q) * (endRadius - startRadius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Funken als kurze Striche in Flugrichtung, werden schnell langsamer und verglühen
  private zeichneFunken(ctx: CanvasRenderingContext2D, e: number): void {
    const lebensdauer = 380;
    if (e > lebensdauer) return;
    const sek = e / 1000;
    const k = 7;
    const bremsung = Math.exp(-k * sek); // 1 = volles Tempo, wird kleiner

    ctx.save();
    ctx.lineCap = "round";
    ctx.globalAlpha = 1 - e / lebensdauer;
    for (const f of this.funken) {
      const x = this.mitteX + wegMitBremsung(f.vx, k, sek);
      const y = this.mitteY + wegMitBremsung(f.vy, k, sek);
      const tempo = Math.hypot(f.vx, f.vy);
      const schweif = f.laenge * bremsung + 2;
      ctx.strokeStyle = f.farbe;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - (f.vx / tempo) * schweif, y - (f.vy / tempo) * schweif);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bruchstücke als kleine, sich drehende Dreiecke.
  // seitExplosion = Zeit seit der Explosion, e = Zeit seit dem Treffer
  private zeichneBruchstuecke(ctx: CanvasRenderingContext2D, seitExplosion: number, e: number): void {
    const sek = seitExplosion / 1000;
    const k = 4;            // Luftwiderstand
    const schwerkraft = 900; // Pixel pro Sekunde², zieht die Teile nach unten
    const deckkraft = 1 - begrenze((e - NACHKLINGEN) / (GESAMT - NACHKLINGEN));

    ctx.save();
    ctx.globalAlpha = deckkraft;
    for (const b of this.bruchstuecke) {
      const x = b.startX + wegMitBremsung(b.vx, k, sek);
      const y = b.startY + wegMitBremsung(b.vy, k, sek) + 0.5 * schwerkraft * sek * sek;
      const g = b.groesse * (1 - 0.4 * begrenze((e - NACHKLINGEN) / (GESAMT - NACHKLINGEN)));

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(b.winkel + b.drehung * sek);
      ctx.fillStyle = b.farbe;
      ctx.beginPath();
      ctx.moveTo(0, -g);
      ctx.lineTo(g * 0.9, g * 0.7);
      ctx.lineTo(-g * 0.9, g * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
