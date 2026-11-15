/**
 * Effekt beim Verlust eines Lebens. Alle Zeiten in Millisekunden ab dem Treffer.
 *
 *   0 –  33  Hitfreeze: das Bild steht kurz still (ca. 2 Frames), roter Randblitz
 *   0 – 180  Screen-Shake des Spielfelds, klingt schnell ab
 *  50 – 220  Das betroffene Herz in der Anzeige: Squash (breit) -> Stretch (hoch)
 *       220  Explosion: Fragmente stroemen radial weg (Ease-Out),
 *            danach driften sie mit zufaelliger Drehung nach unten
 * 300 – 650  Nachklingen: Fragmente verblassen, die restlichen Herzen flackern einmal
 *
 * Die Klasse zeichnet nur die Fragmente selbst. Fuer alles andere (Herz, Wackeln,
 * Randblitz, Flackern) liefert sie Werte, die das Spiel beim Zeichnen benutzt.
 */

const EINFRIEREN = 33;
const SHAKE_DAUER = 180;
const SQUASH_START = 50;
const STRETCH_START = 140;
const EXPLOSION = 220;
const NACHKLINGEN = 300;
const FLACKERN_START = 320;
const FLACKERN_ENDE = 420;
const GESAMT = 650;

const FRAGMENT_FARBEN = ["#e5484d", "#e5484d", "#ff6b74", "#b8323b", "#ffd0d4", "#ffffff"];

interface Fragment {
  winkel: number; // Flugrichtung
  weite: number; // wie weit es radial fliegt, in Pixel
  groesse: number;
  drehung: number; // Startwinkel
  drehtempo: number; // Bogenmass pro Sekunde
  fall: number; // Fallbeschleunigung beim Driften, Pixel pro Sekunde²
  farbe: string;
}

export interface HerzZustand {
  sichtbar: boolean;
  sx: number; // Skalierung waagrecht
  sy: number; // Skalierung senkrecht
  weiss: number; // 0..1, wie stark es weiss aufglueht
}

function zufall(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function begrenze(t: number): number {
  return Math.min(Math.max(t, 0), 1);
}

function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export class LebenEffekt {
  private startZeit = -Infinity;
  private x = 0;
  private y = 0;
  private fragmente: Fragment[] = [];

  /** (x, y) = Mitte des Herzens in der Anzeige, das gerade verloren geht */
  starten(zeit: number, x: number, y: number): void {
    this.startZeit = zeit;
    this.x = x;
    this.y = y;

    this.fragmente = [];
    for (let i = 0; i < 42; i++) {
      this.fragmente.push({
        winkel: zufall(0, Math.PI * 2),
        weite: zufall(40, 150),
        groesse: zufall(2, 5.5),
        drehung: zufall(0, Math.PI * 2),
        drehtempo: zufall(-16, 16),
        fall: zufall(250, 520),
        farbe: FRAGMENT_FARBEN[Math.floor(Math.random() * FRAGMENT_FARBEN.length)] ?? "#e5484d",
      });
    }
  }

  private vergangen(zeit: number): number {
    return zeit - this.startZeit;
  }

  fertig(zeit: number): boolean {
    return this.vergangen(zeit) >= GESAMT;
  }

  /** Hitfreeze: in diesen ersten Millisekunden bleibt der Ball noch sichtbar stehen */
  eingefroren(zeit: number): boolean {
    return this.vergangen(zeit) < EINFRIEREN;
  }

  /** Solange das Herz zerbricht, leuchtet der Rahmen rot statt in der Ziegelfarbe */
  imTreffer(zeit: number): boolean {
    return this.vergangen(zeit) < NACHKLINGEN;
  }

  /** Verschiebung des Spielfelds in Pixel - stark beim Treffer, schnell abklingend */
  verwacklung(zeit: number): { x: number; y: number } {
    const e = this.vergangen(zeit);
    if (e >= SHAKE_DAUER) return { x: 0, y: 0 };
    const staerke = 11 * Math.pow(1 - e / SHAKE_DAUER, 2);
    return { x: zufall(-staerke, staerke), y: zufall(-staerke, staerke) };
  }

  /** 0..1: wie stark der Rand des Spielfelds gerade rot/weiss aufblitzt */
  randBlitz(zeit: number): number {
    const e = this.vergangen(zeit);
    return Math.pow(1 - begrenze(e / 240), 2);
  }

  /** Wie das betroffene Herz in der Anzeige gerade aussieht */
  herz(zeit: number): HerzZustand {
    const e = this.vergangen(zeit);
    if (e >= EXPLOSION) return { sichtbar: false, sx: 1, sy: 1, weiss: 0 };

    if (e < SQUASH_START) {
      // kurz anschwellen und weiss aufgluehen
      const p = e / SQUASH_START;
      const s = 1 + 0.45 * p;
      return { sichtbar: true, sx: s, sy: s, weiss: 0.7 * p };
    }
    if (e < STRETCH_START) {
      // Squash: breit und flach
      const p = easeOut((e - SQUASH_START) / (STRETCH_START - SQUASH_START));
      return { sichtbar: true, sx: 1.45 + 0.45 * p, sy: 1.45 - 0.85 * p, weiss: 0.7 };
    }
    // Stretch: schmal und hoch, kurz vor dem Platzen
    const p = Math.pow((e - STRETCH_START) / (EXPLOSION - STRETCH_START), 2);
    return { sichtbar: true, sx: 1.9 - 1.3 * p, sy: 0.6 + 1.3 * p, weiss: 0.7 + 0.3 * p };
  }

  /** Die verbleibenden Herzen flackern einmal kurz auf */
  flackern(zeit: number): boolean {
    const e = this.vergangen(zeit);
    return e >= FLACKERN_START && e < FLACKERN_ENDE;
  }

  /** Zeichnet Schockwelle und Fragmente (in denselben Koordinaten wie die Anzeige) */
  zeichnen(ctx: CanvasRenderingContext2D, zeit: number): void {
    const e = this.vergangen(zeit);
    if (e < EXPLOSION || e >= GESAMT) return;

    const seit = e - EXPLOSION; // ms seit der Explosion
    const sek = seit / 1000;
    const deckkraft = 1 - begrenze((e - NACHKLINGEN) / (GESAMT - NACHKLINGEN));

    // kleine Schockwelle am Herz
    if (seit < 220) {
      const q = seit / 220;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 190, 196, ${1 - q})`;
      ctx.lineWidth = 3 * (1 - q) + 0.5;
      ctx.shadowColor = "#ff6b74";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 6 + easeOut(q) * 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Fragmente: radial weg mit Ease-Out, dann nach unten driften
    const ausbreitung = easeOut(begrenze(seit / 260));
    ctx.save();
    ctx.globalAlpha = deckkraft;
    for (const f of this.fragmente) {
      const px = this.x + Math.cos(f.winkel) * f.weite * ausbreitung;
      const py = this.y + Math.sin(f.winkel) * f.weite * ausbreitung + 0.5 * f.fall * sek * sek;
      const g = f.groesse * (1 - 0.35 * begrenze((e - NACHKLINGEN) / (GESAMT - NACHKLINGEN)));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(f.drehung + f.drehtempo * sek);
      ctx.fillStyle = f.farbe;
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
