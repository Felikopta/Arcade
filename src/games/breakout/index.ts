/**
 * Breakout auf der Game-Shell.
 *
 * Die Shell ruft update() exakt 120-mal pro Sekunde auf und render() so oft der
 * Bildschirm kann. Deshalb rechnet hier alles in Pixel pro SEKUNDE (mal dt),
 * nicht mehr in Pixel pro Bild - das Spiel ist auf jedem Monitor gleich schnell.
 *
 * Das Spielfeld ist intern immer 800 x 600 gross (plus Anzeige-Leiste oben).
 * render() skaliert es passend in den Canvas, egal wie gross der gerade ist.
 */

import { fitCanvas, type Game } from "../../shell/loop";
import { Input } from "../../shell/input";
import { getScore, submitScore } from "../../shell/save";
import { unlock } from "../../shell/achievements";
import { HerzEffekt } from "./herzEffekt";
import { Partikelsystem } from "./partikel";
import { abprallVomSchlaeger, pruefeKollision } from "./kollision";

const SPIEL_ID = "breakout";

// Internes Koordinatensystem
const BREITE = 800;
const FELD_HOEHE = 600;
const HUD_HOEHE = 56; // Anzeige-Leiste ueber dem Spielfeld
const HOEHE = HUD_HOEHE + FELD_HOEHE;

const BALL_TEMPO = 340; // Pixel pro Sekunde
const BALL_RADIUS = 10;
const SCHLAEGER_TEMPO = 540; // Pixel pro Sekunde (Tastatur)
const MAX_LEBEN = 3;
const PUNKTE_PRO_ZIEGEL = 10;

const BALL_START_X = BREITE / 2;
const BALL_START_Y = FELD_HOEHE - 80;

const ABSTAND = 6;
const ZIEGEL_HOEHE = 28;
const RAND_OBEN = 60;
// Eine Farbe pro Reihe (von oben nach unten)
const ZIEGEL_FARBEN = ["#e5484d", "#e8772e", "#f5c04a", "#2da08c"];

const FARBE_FELD = "#0c141f";
const FARBE_TEXT = "#f1ece2";
const FARBE_TEXT_BLASS = "rgba(224, 216, 202, 0.55)";
const FARBE_HERZ = "#e5484d";
const SCHRIFT = "Inter, system-ui, 'Segoe UI', sans-serif";

// "#" = Ziegel, "." = Luecke
const LEVELS: string[][] = [
  [
    "###..###",
    "#..##..#",
    "########",
    ".##..##.",
  ],
  [
    "########",
    "##.##.##",
    "########",
    ".######.",
  ],
  [
    "########",
    "#.####.#",
    "########",
    ".##..##.",
  ],
  [
    "########",
    "########",
    "########",
    "########",
  ],
];

class Ziegel {
  sichtbar = true;

  constructor(
    public x: number,
    public y: number,
    public breite: number,
    public hoehe: number,
    public farbe: string,
  ) {}

  zeichnen(ctx: CanvasRenderingContext2D): void {
    if (!this.sichtbar) return;
    ctx.fillStyle = this.farbe;
    ctx.fillRect(this.x, this.y, this.breite, this.hoehe);
  }
}

class Ball {
  vx = 0; // Pixel pro Sekunde
  vy = 0;
  // Position im vorigen Logik-Schritt, fuer weiches Zeichnen zwischen zwei Schritten
  altX: number;
  altY: number;

  constructor(
    public x: number,
    public y: number,
    public radius: number,
    public farbe: string = "white",
  ) {
    this.altX = x;
    this.altY = y;
    this.zuruecksetzen(x, y);
  }

  bewegen(dt: number): void {
    this.altX = this.x;
    this.altY = this.y;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  /** alpha 0..1 = wie weit zwischen dem vorigen und dem aktuellen Logik-Schritt */
  zeichnen(ctx: CanvasRenderingContext2D, alpha: number): void {
    const x = this.altX + (this.x - this.altX) * alpha;
    const y = this.altY + (this.y - this.altY) * alpha;
    ctx.save();
    ctx.shadowColor = this.farbe; // leichtes Leuchten um den Ball
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(x, y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.farbe;
    ctx.fill();
    ctx.restore();
  }

  /** Startposition, Flug schraeg nach rechts oben (45 Grad) */
  zuruecksetzen(x: number, y: number): void {
    this.x = this.altX = x;
    this.y = this.altY = y;
    this.vx = BALL_TEMPO * Math.SQRT1_2;
    this.vy = -BALL_TEMPO * Math.SQRT1_2;
  }
}

class Paddle {
  constructor(
    public x: number,
    public y: number,
    public breite: number,
    public hoehe: number,
    public farbe: string = "#f6efe6",
  ) {}

  zeichnen(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = this.farbe;
    ctx.fillRect(this.x, this.y, this.breite, this.hoehe);
  }

  /** Maus/Touch: Mitte des Schlaegers unter den Zeiger */
  folgen(zeigerX: number): void {
    this.x = zeigerX - this.breite / 2;
    this.begrenzen();
  }

  /** Tastatur: richtung -1 / 0 / 1 */
  bewegen(richtung: number, dt: number): void {
    this.x += richtung * SCHLAEGER_TEMPO * dt;
    this.begrenzen();
  }

  private begrenzen(): void {
    if (this.x < 0) this.x = 0;
    if (this.x + this.breite > BREITE) this.x = BREITE - this.breite;
  }
}

function erstelleZiegel(level: string[]): Ziegel[] {
  const liste: Ziegel[] = [];
  const spalten = level[0]?.length ?? 0;
  const breite = (BREITE - ABSTAND * (spalten + 1)) / spalten;

  for (let reihe = 0; reihe < level.length; reihe++) {
    for (let spalte = 0; spalte < spalten; spalte++) {
      if (level[reihe]?.[spalte] !== "#") continue;
      const x = ABSTAND + spalte * (breite + ABSTAND);
      const y = RAND_OBEN + reihe * (ZIEGEL_HOEHE + ABSTAND);
      const farbe = ZIEGEL_FARBEN[reihe % ZIEGEL_FARBEN.length] ?? "orange";
      liste.push(new Ziegel(x, y, breite, ZIEGEL_HOEHE, farbe));
    }
  }
  return liste;
}

/** Kleines Herz fuer die Anzeige. (x, y) = Mitte, groesse = Breite in Pixel */
function zeichneHerz(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  groesse: number,
  gefuellt: boolean,
): void {
  const s = groesse / 32;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    const px = 16 * Math.pow(Math.sin(t), 3);
    const py = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    if (i === 0) ctx.moveTo(x + px * s, y - py * s);
    else ctx.lineTo(x + px * s, y - py * s);
  }
  ctx.closePath();
  if (gefuellt) {
    ctx.fillStyle = FARBE_HERZ;
    ctx.fill();
  } else {
    ctx.strokeStyle = "rgba(229, 72, 77, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

// "spielen"     -> normales Spiel
// "herzEffekt"  -> ein Leben ging verloren, der Herz-Effekt laeuft (Spiel pausiert)
// "gameOver"    -> alle Leben weg, Bildschirm mit Neustart
// "gewonnen"    -> alle Level geschafft, Bildschirm mit Neustart
type Zustand = "spielen" | "herzEffekt" | "gameOver" | "gewonnen";

export default class Breakout implements Game {
  private ctx!: CanvasRenderingContext2D;
  private input!: Input;

  private zustand: Zustand = "spielen";
  /** Spielzeit in Millisekunden, waechst mit jedem Logik-Schritt */
  private zeit = 0;

  private punkte = 0;
  private leben = MAX_LEBEN;
  /** Was die Anzeige gerade zeigt - haengt beim Herz-Effekt kurz hinterher */
  private angezeigteLeben = MAX_LEBEN;
  private levelNummer = 0;
  private lebenVerlorenImLevel = false;

  private rekord = 0;
  private rekordBeiSpielstart = 0;

  private ziegel: Ziegel[] = [];
  private readonly ball = new Ball(BALL_START_X, BALL_START_Y, BALL_RADIUS);
  private readonly paddle = new Paddle(BREITE / 2 - 70, FELD_HOEHE - 30, 140, 14);
  private readonly herzEffekt = new HerzEffekt(BREITE / 2, FELD_HOEHE / 2, 6, BREITE, FELD_HOEHE);
  private readonly partikel = new Partikelsystem();

  /** Zeitpunkt, zu dem die Herzen in der Anzeige zuletzt aufgeflackert sind */
  private hudTrefferZeit = -Infinity;

  // Wie das 800er-Spielfeld gerade im Canvas liegt (fuer die Umrechnung der Maus)
  private skala = 1;
  private versatzX = 0;
  private letzterZeigerX = NaN;

  init(ctx: CanvasRenderingContext2D): void {
    this.ctx = ctx;
    this.input = new Input(ctx.canvas);
    this.neuesSpiel();
    this.layout();
  }

  dispose(): void {
    this.input.dispose();
  }

  /** Alles auf Anfang */
  private neuesSpiel(): void {
    this.punkte = 0;
    this.leben = MAX_LEBEN;
    this.angezeigteLeben = MAX_LEBEN;
    this.levelNummer = 0;
    this.lebenVerlorenImLevel = false;
    this.rekord = getScore(SPIEL_ID);
    this.rekordBeiSpielstart = this.rekord;
    this.ziegel = erstelleZiegel(LEVELS[0] ?? []);
    this.ball.zuruecksetzen(BALL_START_X, BALL_START_Y);
    this.partikel.leeren();
    this.zustand = "spielen";
  }

  private istSpielVorbei(): boolean {
    return this.zustand === "gameOver" || this.zustand === "gewonnen";
  }

  // ------------------------------------------------------------------ Logik

  update(dt: number): void {
    this.zeit += dt * 1000;
    this.partikel.aktualisieren(dt);

    if (this.istSpielVorbei()) {
      // Leertaste, Enter, Klick oder Tippen startet neu
      if (this.input.wasPressed("a") || this.input.pointer.pressed) this.neuesSpiel();
    } else {
      this.bewegeSchlaeger(dt);
    }

    if (this.zustand === "spielen") {
      this.spielSchritt(dt);
    } else if (this.zustand === "herzEffekt") {
      this.herzEffekt.aktualisieren(this.zeit);
      if (this.herzEffekt.fertig(this.zeit)) {
        if (this.leben > 0) {
          this.ball.zuruecksetzen(BALL_START_X, BALL_START_Y);
          this.zustand = "spielen";
        } else {
          this.zustand = "gameOver";
        }
      }
    }

    // "neu gedrueckt" gilt genau einen Logik-Schritt lang
    this.input.endOfStep();
  }

  private bewegeSchlaeger(dt: number): void {
    // Maus/Touch: nur folgen, wenn sich der Zeiger wirklich bewegt hat -
    // sonst wuerde die ruhende Maus die Tastatur blockieren
    const zeigerX = this.input.pointer.x;
    if (zeigerX !== this.letzterZeigerX) {
      if (!Number.isNaN(this.letzterZeigerX) || this.input.pointer.down) {
        this.paddle.folgen((zeigerX - this.versatzX) / this.skala);
      }
      this.letzterZeigerX = zeigerX;
    }

    this.paddle.bewegen(this.input.axis().x, dt);
  }

  private spielSchritt(dt: number): void {
    const ball = this.ball;
    const paddle = this.paddle;
    ball.bewegen(dt);

    // Waende: Richtung fest setzen statt umdrehen, dann kann der Ball nie an der Wand "kleben"
    if (ball.x - ball.radius <= 0) ball.vx = Math.abs(ball.vx);
    if (ball.x + ball.radius >= BREITE) ball.vx = -Math.abs(ball.vx);
    if (ball.y - ball.radius <= 0) ball.vy = Math.abs(ball.vy);

    // Ball unten raus: Leben weg, Herz-Effekt starten
    if (ball.y + ball.radius >= FELD_HOEHE) {
      this.leben--;
      this.lebenVerlorenImLevel = true;
      // Die Anzeige oben aendert sich erst, wenn der Effekt ins Nachklingen uebergeht
      this.herzEffekt.starten(this.zeit, () => {
        this.angezeigteLeben = this.leben;
        this.hudTrefferZeit = this.zeit;
      });
      this.zustand = "herzEffekt";
      return;
    }

    // Kollision Ball <-> Ziegel
    for (const ziegel of this.ziegel) {
      if (!ziegel.sichtbar) continue;
      const treffer = pruefeKollision(ball, ziegel);
      if (!treffer) continue;

      if (treffer.achse === "x") {
        ball.vx *= -1;
        ball.x += treffer.verschiebung;
      } else {
        ball.vy *= -1;
        ball.y += treffer.verschiebung;
      }

      ziegel.sichtbar = false;
      // Die Bruchstuecke fliegen leicht in Ballrichtung mit (Faktor wie im Original: 4 px/Bild = 240 px/s)
      this.partikel.ziegelbruch(
        ziegel.x, ziegel.y, ziegel.breite, ziegel.hoehe, ziegel.farbe,
        ball.vx / 60, ball.vy / 60,
      );
      this.punkte += PUNKTE_PRO_ZIEGEL;
      if (this.punkte > this.rekord) {
        this.rekord = this.punkte;
        submitScore(SPIEL_ID, this.punkte);
      }
      break; // nur einen Ziegel pro Schritt treffen
    }

    // Ball trifft Schlaeger (nur wenn er nach unten fliegt)
    if (ball.vy > 0 && pruefeKollision(ball, paddle)) {
      const neu = abprallVomSchlaeger(ball.x, paddle.x, paddle.breite, Math.hypot(ball.vx, ball.vy));
      ball.vx = neu.vx;
      ball.vy = neu.vy;
      ball.y = paddle.y - ball.radius; // auf den Schlaeger setzen, nicht drin stecken lassen
    }

    if (this.ziegel.every((z) => !z.sichtbar)) this.levelGeschafft();
  }

  private levelGeschafft(): void {
    unlock("breakout.first-level");
    if (!this.lebenVerlorenImLevel) unlock("breakout.flawless");

    if (this.levelNummer + 1 < LEVELS.length) {
      this.levelNummer++;
      this.lebenVerlorenImLevel = false;
      this.ziegel = erstelleZiegel(LEVELS[this.levelNummer] ?? []);
      this.ball.zuruecksetzen(BALL_START_X, BALL_START_Y);
    } else {
      unlock("breakout.all-levels");
      this.zustand = "gewonnen";
    }
  }

  // --------------------------------------------------------------- Zeichnen

  /** Rechnet aus, wie das Spielfeld in den Canvas passt (zentriert, Seitenverhaeltnis bleibt) */
  private layout(): { versatzY: number } {
    const groesse = fitCanvas(this.ctx.canvas, this.ctx);
    this.skala = Math.min(groesse.width / BREITE, groesse.height / HOEHE);
    this.versatzX = (groesse.width - BREITE * this.skala) / 2;
    return { versatzY: (groesse.height - HOEHE * this.skala) / 2 };
  }

  render(alpha: number): void {
    const ctx = this.ctx;
    const { versatzY } = this.layout();
    const canvas = ctx.canvas;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(this.versatzX, versatzY);
    ctx.scale(this.skala, this.skala);

    this.zeichneHud(ctx);

    // Ab hier Spielfeld-Koordinaten: (0, 0) = linke obere Ecke des Feldes
    ctx.translate(0, HUD_HOEHE);
    ctx.beginPath();
    ctx.rect(0, 0, BREITE, FELD_HOEHE);
    ctx.clip(); // nichts ragt aus dem Feld, auch nicht beim Wackeln

    ctx.fillStyle = FARBE_FELD;
    ctx.fillRect(0, 0, BREITE, FELD_HOEHE);

    // Spielfeld wackelt waehrend des Herz-Effekts
    const wackeln =
      this.zustand === "herzEffekt" ? this.herzEffekt.verwacklung(this.zeit) : { x: 0, y: 0 };
    ctx.save();
    ctx.translate(wackeln.x, wackeln.y);
    for (const z of this.ziegel) z.zeichnen(ctx);
    this.partikel.zeichnen(ctx);
    if (this.zustand === "spielen") this.ball.zeichnen(ctx, alpha); // waehrend des Effekts ist der Ball weg
    this.paddle.zeichnen(ctx);
    ctx.restore();

    if (this.zustand === "herzEffekt") {
      this.herzEffekt.zeichnen(ctx, this.zeit);
    } else if (this.zustand === "gameOver") {
      this.zeichneEndbildschirm(ctx, "Game Over", "#e5484d");
    } else if (this.zustand === "gewonnen") {
      this.zeichneEndbildschirm(ctx, "Gewonnen!", "#2da08c");
    }

    ctx.restore();
  }

  /** Anzeige-Leiste: Level, Punkte, Rekord links - Leben als Herzen rechts */
  private zeichneHud(ctx: CanvasRenderingContext2D): void {
    const werte: Array<[string, string]> = [
      ["LEVEL", `${this.levelNummer + 1} / ${LEVELS.length}`],
      ["PUNKTE", this.punkte.toString()],
      ["REKORD", this.rekord.toString()],
    ];

    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    werte.forEach(([titel, wert], i) => {
      const x = 8 + i * 190;
      ctx.fillStyle = FARBE_TEXT_BLASS;
      ctx.font = `600 11px ${SCHRIFT}`;
      ctx.fillText(titel, x, 16);
      ctx.fillStyle = FARBE_TEXT;
      ctx.font = `700 24px ${SCHRIFT}`;
      ctx.fillText(wert, x, 42);
    });

    ctx.textAlign = "right";
    ctx.fillStyle = FARBE_TEXT_BLASS;
    ctx.font = `600 11px ${SCHRIFT}`;
    ctx.fillText("LEBEN", BREITE - 8, 16);

    // Leben verloren: Herzen zucken kurz zusammen und flackern (500 ms)
    const t = (this.zeit - this.hudTrefferZeit) / 500;
    let groesse = 22;
    if (t >= 0 && t < 1) {
      groesse *= 1 + 0.35 * Math.cos(t * Math.PI * 3) * (1 - t);
      ctx.globalAlpha = Math.floor(t * 8) % 2 === 1 ? 0.35 : 1;
    }
    for (let i = 0; i < MAX_LEBEN; i++) {
      const x = BREITE - 20 - (MAX_LEBEN - 1 - i) * 30;
      zeichneHerz(ctx, x, 33, groesse, i < this.angezeigteLeben);
    }
    ctx.restore();
  }

  /** Halbdurchsichtige Flaeche mit Titel, Punkten und Neustart-Hinweis */
  private zeichneEndbildschirm(ctx: CanvasRenderingContext2D, titel: string, farbe: string): void {
    const mitteX = BREITE / 2;
    const mitteY = FELD_HOEHE / 2;

    ctx.save();
    ctx.fillStyle = "rgba(9, 16, 28, 0.84)";
    ctx.fillRect(0, 0, BREITE, FELD_HOEHE);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = farbe;
    ctx.shadowColor = farbe;
    ctx.shadowBlur = 24;
    ctx.font = `700 72px ${SCHRIFT}`;
    ctx.fillText(titel, mitteX, mitteY - 70);
    ctx.shadowBlur = 0;

    ctx.fillStyle = FARBE_TEXT;
    ctx.font = `28px ${SCHRIFT}`;
    ctx.fillText(`Punkte: ${this.punkte}`, mitteX, mitteY + 10);

    if (this.punkte > this.rekordBeiSpielstart) {
      ctx.fillStyle = "#f5c04a";
      ctx.font = `700 22px ${SCHRIFT}`;
      ctx.fillText("★ Neuer Rekord! ★", mitteX, mitteY + 50);
    } else {
      ctx.fillStyle = FARBE_TEXT_BLASS;
      ctx.font = `22px ${SCHRIFT}`;
      ctx.fillText(`Rekord: ${this.rekord}`, mitteX, mitteY + 50);
    }

    // Hinweis pulsiert leicht, damit man ihn bemerkt
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.zeit / 300);
    ctx.fillStyle = FARBE_TEXT;
    ctx.font = `20px ${SCHRIFT}`;
    ctx.fillText("Klicken oder Leertaste für ein neues Spiel", mitteX, mitteY + 120);
    ctx.restore();
  }
}
