/**
 * Breakout auf der Game-Shell.
 *
 * Die Shell ruft update() exakt 120-mal pro Sekunde auf und render() so oft der
 * Bildschirm kann. Deshalb rechnet hier alles in Pixel pro SEKUNDE (mal dt),
 * nicht mehr in Pixel pro Bild - das Spiel ist auf jedem Monitor gleich schnell.
 *
 * Intern hat alles feste Koordinaten: Anzeige oben, darunter das Spielfeld
 * (800 x 600) in einem Arcade-Rahmen mit Leuchtrand. render() skaliert das
 * Ganze passend in den Canvas, egal wie gross der gerade ist.
 */

import { fitCanvas, type Game } from "../../shell/loop";
import { Input } from "../../shell/input";
import { getScore, submitScore } from "../../shell/save";
import { unlock } from "../../shell/achievements";
import { HerzEffekt } from "./herzEffekt";
import { LebenEffekt } from "./lebenEffekt";
import { Partikelsystem } from "./partikel";
import { abprallVomSchlaeger, pruefeKollision } from "./kollision";

const SPIEL_ID = "breakout";

// ------------------------------------------------------------- Abmessungen

// Spielfeld (alle Spielobjekte rechnen in diesen Koordinaten)
const BREITE = 800;
const FELD_HOEHE = 600;

// Drumherum: Anzeige oben, Platz fuer den Leuchtschein
const HUD_HOEHE = 64;
const GLOW_RAND = 40; // Platz neben und unter dem Feld, damit der Glow nicht abgeschnitten wird
const FELD_X = GLOW_RAND; // linke obere Ecke des Spielfelds im Gesamtbild
const FELD_Y = HUD_HOEHE + 12;
const FELD_RADIUS = 22; // runde Ecken des Spielfelds
const GESAMT_BREITE = BREITE + 2 * FELD_X;
const GESAMT_HOEHE = FELD_Y + FELD_HOEHE + GLOW_RAND;

// ------------------------------------------------------------- Spielwerte

const BALL_TEMPO = 340; // Pixel pro Sekunde
const BALL_RADIUS = 10;
const SCHLAEGER_TEMPO = 540; // Pixel pro Sekunde (Tastatur)
const MAX_LEBEN = 3;
const PUNKTE_PRO_ZIEGEL = 10;

const BALL_START_X = BREITE / 2;
const BALL_START_Y = FELD_HOEHE - 80;

const ABSTAND = 10;
const ZIEGEL_HOEHE = 28;
const RAND_OBEN = 60;
// Eine Farbe pro Reihe (von oben nach unten)
const ZIEGEL_FARBEN = ["#e5484d", "#e8772e", "#f5c04a", "#2da08c"];

// ----------------------------------------------------------------- Farben

const FARBE_FELD = "#090c12";
const FARBE_TEXT = "#ffffff";
const FARBE_TEXT_BLASS = "#8b9ab3";
const FARBE_HERZ = "#e5484d";
const SCHRIFT = "Inter, system-ui, 'Segoe UI', sans-serif";

// Position der Herzen in der Anzeige
const HERZ_Y = 44;
const HERZ_GROESSE = 19;
function herzX(index: number): number {
  return FELD_X + BREITE - 10 - (MAX_LEBEN - 1 - index) * 24;
}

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

type Rgb = [number, number, number];

/** "#e5484d" -> [229, 72, 77] */
function hexZuRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba([r, g, b]: Rgb, a: number): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

// ---------------------------------------------------------------- Klassen

class Ziegel {
  sichtbar = true;

  constructor(
    public x: number,
    public y: number,
    public breite: number,
    public hoehe: number,
    public farbe: string,
  ) {}

  /** Retro-Stein: flache Farbe, feine waagrechte Scanlines, dunkle Kante, weicher Schatten */
  zeichnen(ctx: CanvasRenderingContext2D): void {
    if (!this.sichtbar) return;
    zeichneRetroBlock(ctx, this.x, this.y, this.breite, this.hoehe, this.farbe);
  }
}

/** Gemeinsamer Look fuer Ziegel und Schlaeger, wie ein Bild auf einem alten Roehrenmonitor */
function zeichneRetroBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  farbe: string,
): void {
  ctx.save();

  // weicher dunkler Schatten rundherum, hebt den Stein vom Hintergrund ab
  ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
  ctx.shadowBlur = 6;
  ctx.fillStyle = farbe;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Scanlines: alle 3 Pixel eine duenne dunkle Linie
  ctx.clip();
  ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
  for (let ly = y + 2; ly < y + h; ly += 3) {
    ctx.fillRect(x, ly, w, 1);
  }

  // dunkle Kante innen
  ctx.strokeStyle = "rgba(0, 0, 0, 0.3)";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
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
  ) {}

  /** Glatte, abgerundete Leiste mit weichem Leuchten - bewusst anders als die Ziegel */
  zeichnen(ctx: CanvasRenderingContext2D): void {
    const { x, y, breite: w, hoehe: h } = this;
    ctx.save();
    ctx.shadowColor = "rgba(246, 239, 230, 0.45)";
    ctx.shadowBlur = 14;
    const verlauf = ctx.createLinearGradient(0, y, 0, y + h);
    verlauf.addColorStop(0, "#ffffff");
    verlauf.addColorStop(1, "#d9d1c4");
    ctx.fillStyle = verlauf;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    ctx.restore();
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
      const farbe = ZIEGEL_FARBEN[reihe % ZIEGEL_FARBEN.length] ?? "#e8772e";
      liste.push(new Ziegel(x, y, breite, ZIEGEL_HOEHE, farbe));
    }
  }
  return liste;
}

/**
 * Herz fuer die Anzeige. (x, y) = Mitte, groesse = Breite in Pixel.
 * sx/sy verformen es (Squash & Stretch), weiss laesst es aufgluehen.
 */
function zeichneHerz(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  groesse: number,
  gefuellt: boolean,
  sx = 1,
  sy = 1,
  weiss = 0,
): void {
  const s = groesse / 32;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    const px = 16 * Math.pow(Math.sin(t), 3);
    const py = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    if (i === 0) ctx.moveTo(px * s, -py * s);
    else ctx.lineTo(px * s, -py * s);
  }
  ctx.closePath();
  if (gefuellt) {
    ctx.fillStyle = FARBE_HERZ;
    if (weiss > 0) {
      ctx.shadowColor = FARBE_HERZ;
      ctx.shadowBlur = 14 * weiss;
    }
    ctx.fill();
    if (weiss > 0) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(255, 255, 255, ${weiss})`;
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = "rgba(229, 72, 77, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

// "spielen"     -> normales Spiel
// "herzEffekt"  -> ein Leben ging verloren, der Effekt laeuft (Spiel pausiert)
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
  private levelNummer = 0;
  private lebenVerlorenImLevel = false;

  private rekord = 0;
  private rekordBeiSpielstart = 0;

  private ziegel: Ziegel[] = [];
  private readonly ball = new Ball(BALL_START_X, BALL_START_Y, BALL_RADIUS);
  private readonly paddle = new Paddle(BREITE / 2 - 70, FELD_HOEHE - 30, 140, 14);
  // Beim Lebensverlust laufen zwei Effekte gleichzeitig:
  // das grosse Herz in der Mitte des Feldes und das kleine Herz in der Anzeige
  private readonly herzEffekt = new HerzEffekt(BREITE / 2, FELD_HOEHE / 2, 6, BREITE, FELD_HOEHE);
  private readonly effekt = new LebenEffekt();
  private readonly partikel = new Partikelsystem();

  /** Aktuelle Farbe des Leuchtrands - gleitet weich zur Zielfarbe */
  private glow: Rgb = hexZuRgb(ZIEGEL_FARBEN[0] ?? "#e5484d");

  // Wie das Gesamtbild gerade im Canvas liegt (fuer die Umrechnung der Maus)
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
    this.aktualisiereGlow(dt);

    if (this.istSpielVorbei()) {
      // Leertaste, Enter, Klick oder Tippen startet neu
      if (this.input.wasPressed("a") || this.input.pointer.pressed) this.neuesSpiel();
    } else {
      this.bewegeSchlaeger(dt);
    }

    if (this.zustand === "spielen") {
      this.spielSchritt(dt);
    } else if (
      this.zustand === "herzEffekt" &&
      this.effekt.fertig(this.zeit) &&
      this.herzEffekt.fertig(this.zeit)
    ) {
      if (this.leben > 0) {
        this.ball.zuruecksetzen(BALL_START_X, BALL_START_Y);
        this.zustand = "spielen";
      } else {
        this.zustand = "gameOver";
      }
    }

    // "neu gedrueckt" gilt genau einen Logik-Schritt lang
    this.input.endOfStep();
  }

  /**
   * Der Leuchtrand nimmt die Farbe der obersten Reihe an, in der noch Ziegel stehen.
   * Beim Lebensverlust leuchtet er kurz rot.
   */
  private aktualisiereGlow(dt: number): void {
    let ziel = this.glow;
    if (this.zustand === "herzEffekt" && this.effekt.imTreffer(this.zeit)) {
      ziel = hexZuRgb(FARBE_HERZ);
    } else {
      let oberster: Ziegel | undefined;
      for (const z of this.ziegel) {
        if (z.sichtbar && (!oberster || z.y < oberster.y)) oberster = z;
      }
      if (oberster) ziel = hexZuRgb(oberster.farbe);
    }
    // weich hinueber gleiten statt springen
    const anteil = Math.min(1, dt * 5);
    for (let i = 0; i < 3; i++) {
      this.glow[i] = (this.glow[i] ?? 0) + ((ziel[i] ?? 0) - (this.glow[i] ?? 0)) * anteil;
    }
  }

  private bewegeSchlaeger(dt: number): void {
    // Maus/Touch: nur folgen, wenn sich der Zeiger wirklich bewegt hat -
    // sonst wuerde die ruhende Maus die Tastatur blockieren
    const zeigerX = this.input.pointer.x;
    if (zeigerX !== this.letzterZeigerX) {
      if (!Number.isNaN(this.letzterZeigerX) || this.input.pointer.down) {
        // Bildschirm-Pixel -> Spielfeld-Koordinaten
        this.paddle.folgen((zeigerX - this.versatzX) / this.skala - FELD_X);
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

    // Ball unten raus: Leben weg, das betroffene Herz in der Anzeige zerbricht
    if (ball.y + ball.radius >= FELD_HOEHE) {
      this.leben--;
      this.lebenVerlorenImLevel = true;
      this.herzEffekt.starten(this.zeit);
      this.effekt.starten(this.zeit, herzX(this.leben), HERZ_Y);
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
      // Die Bruchstuecke fliegen leicht in Ballrichtung mit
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

  /** Rechnet aus, wie das Gesamtbild in den Canvas passt (zentriert, Seitenverhaeltnis bleibt) */
  private layout(): { versatzY: number } {
    const groesse = fitCanvas(this.ctx.canvas, this.ctx);
    this.skala = Math.min(groesse.width / GESAMT_BREITE, groesse.height / GESAMT_HOEHE);
    this.versatzX = (groesse.width - GESAMT_BREITE * this.skala) / 2;
    return { versatzY: (groesse.height - GESAMT_HOEHE * this.skala) / 2 };
  }

  render(alpha: number): void {
    const ctx = this.ctx;
    const { versatzY } = this.layout();
    const imEffekt = this.zustand === "herzEffekt";

    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    ctx.save();
    ctx.translate(this.versatzX, versatzY);
    ctx.scale(this.skala, this.skala);

    this.zeichneHud(ctx);

    // Rahmen und Spielfeld wackeln zusammen
    const wackeln = imEffekt ? this.effekt.verwacklung(this.zeit) : { x: 0, y: 0 };
    const blitz = imEffekt ? this.effekt.randBlitz(this.zeit) : 0;

    ctx.save();
    ctx.translate(wackeln.x, wackeln.y);
    this.zeichneGlow(ctx, blitz);
    this.zeichneSpielfeld(ctx, alpha, blitz);
    ctx.restore();

    // Fragmente des zerbrochenen Herzens fliegen ueber alles hinweg
    if (imEffekt) this.effekt.zeichnen(ctx, this.zeit);

    ctx.restore();
  }

  /**
   * Ambient-Glow: ein weicher Lichtschein in der Farbe der obersten Ziegelreihe,
   * gleichmaessig auf allen Seiten des Feldes. Kein harter Rand, nur diffuses Licht.
   * Beim Lebensverlust wird er kurz kraeftiger.
   */
  private zeichneGlow(ctx: CanvasRenderingContext2D, blitz: number): void {
    const atmen = 0.5 + 0.5 * Math.sin(this.zeit / 1400);
    ctx.save();
    ctx.shadowColor = rgba(this.glow, 0.22 + 0.04 * atmen + 0.35 * blitz);
    ctx.shadowBlur = 42;
    ctx.fillStyle = FARBE_FELD;
    ctx.beginPath();
    ctx.roundRect(FELD_X, FELD_Y, BREITE, FELD_HOEHE, FELD_RADIUS);
    ctx.fill();
    ctx.restore();
  }

  private zeichneSpielfeld(ctx: CanvasRenderingContext2D, alpha: number, blitz: number): void {
    ctx.save();
    ctx.translate(FELD_X, FELD_Y);

    // Nichts ragt aus dem Feld
    ctx.beginPath();
    ctx.roundRect(0, 0, BREITE, FELD_HOEHE, FELD_RADIUS);
    ctx.save();
    ctx.clip();

    // fast schwarz, oben ein Hauch heller
    const grund = ctx.createLinearGradient(0, 0, 0, FELD_HOEHE);
    grund.addColorStop(0, "#0c1018");
    grund.addColorStop(1, FARBE_FELD);
    ctx.fillStyle = grund;
    ctx.fillRect(0, 0, BREITE, FELD_HOEHE);

    for (const z of this.ziegel) z.zeichnen(ctx);
    this.partikel.zeichnen(ctx);

    // Waehrend des Hitfreeze bleibt der Ball noch kurz stehen, danach ist er weg
    const ballSichtbar =
      this.zustand === "spielen" ||
      (this.zustand === "herzEffekt" && this.effekt.eingefroren(this.zeit));
    if (ballSichtbar) this.ball.zeichnen(ctx, this.zustand === "spielen" ? alpha : 1);
    this.paddle.zeichnen(ctx);

    // Treffer: Rand des Spielfelds blitzt rot/weiss
    if (blitz > 0) {
      const rand = ctx.createRadialGradient(
        BREITE / 2, FELD_HOEHE / 2, FELD_HOEHE * 0.35,
        BREITE / 2, FELD_HOEHE / 2, BREITE * 0.65,
      );
      rand.addColorStop(0, "rgba(255, 60, 70, 0)");
      rand.addColorStop(1, `rgba(255, 60, 70, ${0.6 * blitz})`);
      ctx.fillStyle = rand;
      ctx.fillRect(0, 0, BREITE, FELD_HOEHE);

      ctx.strokeStyle = `rgba(255, 235, 235, ${0.8 * blitz})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(0, 0, BREITE, FELD_HOEHE);
    }

    // grosses Herz in der Mitte: Flash, Funken, Squash & Stretch, Explosion, Schockwelle
    if (this.zustand === "herzEffekt") this.herzEffekt.zeichnen(ctx, this.zeit);

    if (this.zustand === "gameOver") {
      this.zeichneEndbildschirm(ctx, "Game Over", "#e5484d");
    } else if (this.zustand === "gewonnen") {
      this.zeichneEndbildschirm(ctx, "Gewonnen!", "#2da08c");
    }
    ctx.restore(); // Ende des Clippings

    // haarfeine Kante, leicht in der Glow-Farbe getoent
    ctx.strokeStyle = rgba(this.glow, 0.22 + 0.5 * blitz);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(0.5, 0.5, BREITE - 1, FELD_HOEHE - 1, FELD_RADIUS);
    ctx.stroke();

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
      const x = FELD_X + i * 240;
      ctx.fillStyle = FARBE_TEXT_BLASS;
      ctx.font = `600 12px ${SCHRIFT}`;
      ctx.fillText(titel, x, 22);
      ctx.fillStyle = FARBE_TEXT;
      ctx.font = `700 26px ${SCHRIFT}`;
      ctx.fillText(wert, x, 52);
    });

    ctx.textAlign = "right";
    ctx.fillStyle = FARBE_TEXT_BLASS;
    ctx.font = `600 12px ${SCHRIFT}`;
    ctx.fillText("LEBEN", FELD_X + BREITE, 22);
    ctx.restore();

    const imEffekt = this.zustand === "herzEffekt";
    const flackern = imEffekt && this.effekt.flackern(this.zeit);

    for (let i = 0; i < MAX_LEBEN; i++) {
      const x = herzX(i);
      if (imEffekt && i === this.leben) {
        // das Herz, das gerade verloren geht: verformt sich und platzt
        const h = this.effekt.herz(this.zeit);
        if (h.sichtbar) zeichneHerz(ctx, x, HERZ_Y, HERZ_GROESSE, true, h.sx, h.sy, h.weiss);
        else zeichneHerz(ctx, x, HERZ_Y, HERZ_GROESSE, false);
      } else if (i < this.leben) {
        // verbleibende Herzen flackern einmal kurz auf
        const s = flackern ? 1.15 : 1;
        zeichneHerz(ctx, x, HERZ_Y, HERZ_GROESSE, true, s, s, flackern ? 0.6 : 0);
      } else {
        zeichneHerz(ctx, x, HERZ_Y, HERZ_GROESSE, false);
      }
    }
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
