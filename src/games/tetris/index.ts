/**
 * Tetris auf der Game-Shell.
 *
 * Die Regeln stecken in logik.ts (ohne Canvas, getestet), hier geht es nur um
 * Eingabe, Zeichnen, Effekte, Rekord und Erfolge. Aufbau wie bei Breakout:
 * feste interne Koordinaten, render() skaliert das Gesamtbild in den Canvas.
 */

import { fitCanvas, type Game } from "../../shell/loop";
import { Input, type Action } from "../../shell/input";
import { Store, getScore, submitScore } from "../../shell/save";
import { unlock } from "../../shell/achievements";
import { REIHEN, SPALTEN, TetrisLogik, VERSTECKT, zellenAufFeld, type Ereignis, type Stein } from "./logik";
import { zellenVon, type Art } from "./steine";
import { Seitwaerts } from "./steuerung";

const SPIEL_ID = "tetris";

// ------------------------------------------------------------- Abmessungen

const ZELLE = 30;
const SICHTBAR = REIHEN - VERSTECKT;
const FELD_BREITE = SPALTEN * ZELLE; // 300
const FELD_HOEHE = SICHTBAR * ZELLE; // 600

const GLOW_RAND = 40;
const SEITE = 150; // Breite der Seitenleisten
const LUECKE = 28;
const FELD_X = GLOW_RAND + SEITE + LUECKE;
const FELD_Y = GLOW_RAND;
const LINKS_X = GLOW_RAND;
const RECHTS_X = FELD_X + FELD_BREITE + LUECKE;
const GESAMT_BREITE = RECHTS_X + SEITE + GLOW_RAND;
const GESAMT_HOEHE = FELD_Y + FELD_HOEHE + GLOW_RAND;

/** Kasten "Halten" links oben - auch Tippziel auf dem Handy */
const HALTEN_BOX = { x: LINKS_X, y: FELD_Y + 24, w: SEITE, h: 96 };

// ----------------------------------------------------------------- Farben

const FARBE_FELD = "#090c12";
const FARBE_TEXT = "#ffffff";
const FARBE_TEXT_BLASS = "#8b9ab3";
const SCHRIFT = "Inter, system-ui, 'Segoe UI', sans-serif";

/** Annahme: Farben nach Tetris-Konvention, abgetoent auf die Palette der Arcade */
const FARBEN: Record<Art, string> = {
  I: "#4fc3d9",
  O: "#f5c04a",
  T: "#9b6ad6",
  S: "#5fb36b",
  Z: "#e5484d",
  J: "#4a7fb5",
  L: "#e8772e",
};

type Rgb = [number, number, number];

function hexZuRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba([r, g, b]: Rgb, a: number): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

// ---------------------------------------------------------------- Tasten

const TASTEN: Record<string, Action> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowDown: "down",
  KeyS: "down",
  ArrowUp: "up", // drehen im Uhrzeigersinn
  KeyW: "up",
  KeyX: "up",
  KeyZ: "b", // drehen gegen den Uhrzeigersinn (Z und Y, egal ob QWERTZ oder QWERTY)
  KeyY: "b",
  ControlLeft: "b",
  ControlRight: "b",
  Space: "a", // fallen lassen
  KeyC: "c", // halten
  ShiftLeft: "c",
  ShiftRight: "c",
  Escape: "pause",
  KeyP: "pause",
};

// -------------------------------------------------------------- Statistik

/** Was ueber ein einzelnes Spiel hinaus im Browser bleibt. */
interface Statistik {
  spiele: number;
  reihen: number;
  besteReihen: number;
  bestesLevel: number;
}

const statistik = new Store<Statistik>({
  key: "tetris.statistik",
  version: 1,
  defaults: { spiele: 0, reihen: 0, besteReihen: 0, bestesLevel: 1 },
});

// ---------------------------------------------------------------- Effekte

interface Blitz {
  /** sichtbare Reihe 0..19 */
  reihe: number;
  start: number;
}

interface Meldung {
  text: string;
  unter?: string;
  farbe: string;
  start: number;
}

interface Funke {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alter: number;
  farbe: string;
}

const BLITZ_MS = 320;
const MELDUNG_MS = 1300;
const FUNKE_S = 0.7;

const NAMEN_REIHEN = ["", "Single", "Double", "Triple", "Tetris"];

/** Geste auf dem Touchscreen, von Fingerauflegen bis Loslassen */
interface Geste {
  startX: number;
  startY: number;
  start: number;
  schritte: number;
  bewegt: boolean;
  softDrop: boolean;
  letzteX: number;
  letzteY: number;
}

type Zustand = "start" | "spielen" | "pause" | "vorbei";

export default class Tetris implements Game {
  private ctx!: CanvasRenderingContext2D;
  private input!: Input;

  private zustand: Zustand = "start";
  private zeit = 0; // ms
  private logik = new TetrisLogik();
  private readonly seitwaerts = new Seitwaerts();

  private rekord = 0;
  private rekordBeiSpielstart = 0;
  private stat: Statistik = statistik.load();

  private blitze: Blitz[] = [];
  private meldungen: Meldung[] = [];
  private funken: Funke[] = [];
  /** kurzes Nachfedern nach einem Hard Drop */
  private stossStart = -1000;
  private glow: Rgb = hexZuRgb(FARBEN.T);

  private skala = 1;
  private versatzX = 0;
  private versatzY = 0;
  private geste: Geste | null = null;
  private zeigerWarUnten = false;
  private vorbeiSeit = 0;

  init(ctx: CanvasRenderingContext2D): void {
    this.ctx = ctx;
    this.input = new Input(ctx.canvas, TASTEN);
    this.rekord = getScore(SPIEL_ID);
    this.layout();
  }

  dispose(): void {
    this.input.dispose();
  }

  private neuesSpiel(): void {
    this.logik = new TetrisLogik();
    this.seitwaerts.zuruecksetzen();
    this.rekord = getScore(SPIEL_ID);
    this.rekordBeiSpielstart = this.rekord;
    this.blitze = [];
    this.meldungen = [];
    this.funken = [];
    this.geste = null;
    this.zustand = "spielen";
  }

  // ------------------------------------------------------------------ Logik

  update(dt: number): void {
    const ms = dt * 1000;
    this.zeit += ms;
    this.aktualisiereEffekte(dt);

    const tippen = this.leseZeiger();

    switch (this.zustand) {
      case "start":
        if (this.input.wasPressed("a") || tippen) this.neuesSpiel();
        break;
      case "vorbei":
        // kurze Sperre, damit ein letzter hektischer Hard Drop nicht gleich neu startet
        if (this.zeit - this.vorbeiSeit > 700 && (this.input.wasPressed("a") || tippen)) this.neuesSpiel();
        break;
      case "pause":
        if (this.input.wasPressed("pause") || this.input.wasPressed("a") || tippen) this.zustand = "spielen";
        break;
      case "spielen":
        if (this.input.wasPressed("pause")) {
          this.zustand = "pause";
          break;
        }
        this.spielSchritt(ms, tippen);
        break;
    }

    this.input.endOfStep();
  }

  private spielSchritt(ms: number, tippen: { x: number; y: number } | null): void {
    const logik = this.logik;
    const input = this.input;

    if (input.wasPressed("c")) logik.halte();
    if (input.wasPressed("up")) logik.drehen(1);
    if (input.wasPressed("b")) logik.drehen(-1);

    if (tippen) {
      const b = HALTEN_BOX;
      const aufHalten = tippen.x >= b.x && tippen.x <= b.x + b.w && tippen.y >= b.y && tippen.y <= b.y + b.h;
      if (aufHalten) logik.halte();
      else logik.drehen(1);
    }

    const felder = this.seitwaerts.schritt(ms, input.isDown("left"), input.isDown("right"));
    for (let i = 0; i < Math.abs(felder); i++) {
      if (!logik.schieben(Math.sign(felder))) break;
    }
    this.wischen();

    if (input.wasPressed("a")) logik.fallenlassen();

    logik.schritt(ms, input.isDown("down") || (this.geste?.softDrop ?? false));
    this.verarbeiteEreignisse();

    if (logik.punkte > this.rekord) {
      this.rekord = logik.punkte;
      submitScore(SPIEL_ID, logik.punkte);
    }
  }

  // -------------------------------------------------------------- Touch

  private zuSpiel(px: number, py: number): { x: number; y: number } {
    return { x: (px - this.versatzX) / this.skala, y: (py - this.versatzY) / this.skala };
  }

  /**
   * Verfolgt Finger und Maus. Gibt beim Loslassen nach kurzem, ruhigem
   * Antippen die Stelle zurueck (Spielkoordinaten), sonst null.
   */
  private leseZeiger(): { x: number; y: number } | null {
    const p = this.input.pointer;
    const hier = this.zuSpiel(p.x, p.y);
    let tippen: { x: number; y: number } | null = null;

    if (p.pressed) {
      this.geste = {
        startX: hier.x, startY: hier.y, start: this.zeit,
        schritte: 0, bewegt: false, softDrop: false,
        letzteX: hier.x, letzteY: hier.y,
      };
    }

    const g = this.geste;
    if (g && p.down) {
      g.letzteX = hier.x;
      g.letzteY = hier.y;
    }

    // Ein sehr kurzes Tippen kann innerhalb eines Logik-Schritts schon wieder vorbei sein
    if (g && !p.down && (this.zeigerWarUnten || p.pressed)) {
      const dauer = this.zeit - g.start;
      const dy = (g.letzteY - g.startY) / ZELLE;
      const dx = (g.letzteX - g.startX) / ZELLE;
      if (!g.bewegt && Math.abs(dx) < 0.6 && Math.abs(dy) < 0.6 && dauer < 350) {
        tippen = { x: g.startX, y: g.startY };
      } else if (this.zustand === "spielen" && dy > 2.5 && dauer < 350 && dy > Math.abs(dx)) {
        // schneller Wisch nach unten: fallen lassen
        this.logik.fallenlassen();
      }
      this.geste = null;
    }

    this.zeigerWarUnten = p.down;
    return tippen;
  }

  /** Waehrend der Finger liegt: seitlich wischen schiebt Feld fuer Feld, nach unten = Soft Drop */
  private wischen(): void {
    const g = this.geste;
    if (!g || !this.input.pointer.down) return;

    const dx = (g.letzteX - g.startX) / ZELLE;
    const ziel = Math.trunc(dx);
    while (g.schritte !== ziel) {
      const r = Math.sign(ziel - g.schritte);
      g.schritte += r;
      g.bewegt = true;
      if (!this.logik.schieben(r)) {
        // an der Wand: Startpunkt mitziehen, damit der Rueckweg sofort wirkt
        g.startX += r * ZELLE;
        g.schritte -= r;
        break;
      }
    }

    const dy = (g.letzteY - g.startY) / ZELLE;
    g.softDrop = dy > 1.5 && this.zeit - g.start > 120;
    if (g.softDrop) g.bewegt = true;
  }

  // ----------------------------------------------------------- Ereignisse

  private verarbeiteEreignisse(): void {
    const logik = this.logik;
    for (const e of logik.ereignisse) this.ereignis(e);
    logik.ereignisse.length = 0;
  }

  private ereignis(e: Ereignis): void {
    switch (e.art) {
      case "eingerastet":
        if (e.hardDrop > 0) this.stossStart = this.zeit;
        break;

      case "reihen": {
        const anzahl = e.reihen.length;
        for (const r of e.reihen) {
          const reihe = r - VERSTECKT;
          if (reihe < 0) continue;
          this.blitze.push({ reihe, start: this.zeit });
          for (let i = 0; i < 14; i++) {
            this.funken.push({
              x: Math.random() * FELD_BREITE,
              y: (reihe + 0.5) * ZELLE,
              vx: (Math.random() - 0.5) * 320,
              vy: -60 - Math.random() * 220,
              alter: 0,
              farbe: anzahl === 4 ? FARBEN.I : "#ffffff",
            });
          }
        }

        let text = NAMEN_REIHEN[anzahl] ?? `${anzahl} Reihen`;
        if (e.tspin === "voll") text = `T-Spin ${text}`;
        if (e.tspin === "mini") text = `T-Spin Mini ${text}`;
        const zusatz: string[] = [];
        if (e.backToBack) zusatz.push("Back-to-Back");
        if (e.combo > 0) zusatz.push(`Combo ${e.combo}`);
        zusatz.push(`+${e.punkte.toLocaleString("de-AT")}`);
        const besonders = anzahl === 4 || e.tspin !== "keiner";
        this.meldungen.push({
          text: e.perfekt ? "Perfect Clear!" : text,
          unter: zusatz.join(" · "),
          farbe: e.perfekt ? "#f5c04a" : besonders ? FARBEN.I : FARBE_TEXT,
          start: this.zeit,
        });

        if (anzahl === 4) unlock("tetris.tetris");
        if (e.tspin !== "keiner") unlock("tetris.t-spin");
        if (e.perfekt) unlock("tetris.perfect-clear");
        break;
      }

      case "tspin":
        this.meldungen.push({
          text: e.tspin === "voll" ? "T-Spin" : "T-Spin Mini",
          unter: `+${e.punkte}`,
          farbe: FARBEN.T,
          start: this.zeit,
        });
        break;

      case "level":
        this.meldungen.push({ text: `Level ${e.level}`, farbe: "#f5c04a", start: this.zeit + 400 });
        if (e.level >= 10) unlock("tetris.level-10");
        break;

      case "gameOver":
        this.spielVorbei();
        break;
    }
  }

  private spielVorbei(): void {
    this.zustand = "vorbei";
    this.vorbeiSeit = this.zeit;
    const l = this.logik;
    submitScore(SPIEL_ID, l.punkte);
    this.stat = statistik.update((s) => ({
      spiele: s.spiele + 1,
      reihen: s.reihen + l.reihen,
      besteReihen: Math.max(s.besteReihen, l.reihen),
      bestesLevel: Math.max(s.bestesLevel, l.level),
    }));
  }

  private aktualisiereEffekte(dt: number): void {
    this.blitze = this.blitze.filter((b) => this.zeit - b.start < BLITZ_MS);
    this.meldungen = this.meldungen.filter((m) => this.zeit - m.start < MELDUNG_MS);
    for (const f of this.funken) {
      f.alter += dt;
      f.vy += 700 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
    }
    this.funken = this.funken.filter((f) => f.alter < FUNKE_S);

    // Leuchtrand gleitet zur Farbe des fallenden Steins
    const ziel = hexZuRgb(FARBEN[this.logik.stein.art]);
    const anteil = Math.min(1, dt * 4);
    for (let i = 0; i < 3; i++) {
      this.glow[i] = this.glow[i]! + (ziel[i]! - this.glow[i]!) * anteil;
    }
  }

  // --------------------------------------------------------------- Zeichnen

  private layout(): void {
    const groesse = fitCanvas(this.ctx.canvas, this.ctx);
    this.skala = Math.min(groesse.width / GESAMT_BREITE, groesse.height / GESAMT_HOEHE);
    this.versatzX = (groesse.width - GESAMT_BREITE * this.skala) / 2;
    this.versatzY = (groesse.height - GESAMT_HOEHE * this.skala) / 2;
  }

  render(): void {
    const ctx = this.ctx;
    this.layout();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    ctx.save();
    ctx.translate(this.versatzX, this.versatzY);
    ctx.scale(this.skala, this.skala);

    this.zeichneLinks(ctx);
    this.zeichneRechts(ctx);

    const stoss = Math.max(0, 1 - (this.zeit - this.stossStart) / 140);
    ctx.save();
    ctx.translate(0, 5 * stoss * stoss);
    this.zeichneGlow(ctx);
    this.zeichneFeld(ctx);
    ctx.restore();

    ctx.restore();
  }

  private zeichneGlow(ctx: CanvasRenderingContext2D): void {
    const atmen = 0.5 + 0.5 * Math.sin(this.zeit / 1400);
    ctx.save();
    ctx.shadowColor = rgba(this.glow, 0.24 + 0.05 * atmen);
    ctx.shadowBlur = 42;
    ctx.fillStyle = FARBE_FELD;
    ctx.beginPath();
    ctx.roundRect(FELD_X - 6, FELD_Y - 6, FELD_BREITE + 12, FELD_HOEHE + 12, 14);
    ctx.fill();
    ctx.restore();
  }

  private zeichneFeld(ctx: CanvasRenderingContext2D): void {
    const logik = this.logik;
    ctx.save();
    ctx.translate(FELD_X, FELD_Y);
    ctx.beginPath();
    ctx.rect(0, 0, FELD_BREITE, FELD_HOEHE);
    ctx.save();
    ctx.clip();

    const grund = ctx.createLinearGradient(0, 0, 0, FELD_HOEHE);
    grund.addColorStop(0, "#0c1018");
    grund.addColorStop(1, FARBE_FELD);
    ctx.fillStyle = grund;
    ctx.fillRect(0, 0, FELD_BREITE, FELD_HOEHE);

    // feines Raster
    ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < SPALTEN; x++) {
      ctx.moveTo(x * ZELLE + 0.5, 0);
      ctx.lineTo(x * ZELLE + 0.5, FELD_HOEHE);
    }
    for (let y = 1; y < SICHTBAR; y++) {
      ctx.moveTo(0, y * ZELLE + 0.5);
      ctx.lineTo(FELD_BREITE, y * ZELLE + 0.5);
    }
    ctx.stroke();

    // eingerastete Steine
    for (let y = VERSTECKT; y < REIHEN; y++) {
      const reihe = logik.feld[y]!;
      for (let x = 0; x < SPALTEN; x++) {
        const art = reihe[x];
        if (art) zeichneBlock(ctx, x * ZELLE, (y - VERSTECKT) * ZELLE, ZELLE, FARBEN[art]);
      }
    }

    if (this.zustand !== "start") {
      if (!logik.vorbei) {
        this.zeichneGeist(ctx, logik.geist);
        this.zeichneStein(ctx, logik.stein, logik.lockAnteil);
      }
    }

    // Reihen-Blitze: weisser Balken, der von der Mitte aus breiter wird und verblasst
    for (const b of this.blitze) {
      const t = (this.zeit - b.start) / BLITZ_MS;
      const breite = FELD_BREITE * Math.min(1, t * 2.5);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.85 * (1 - t)})`;
      ctx.fillRect((FELD_BREITE - breite) / 2, b.reihe * ZELLE, breite, ZELLE);
    }
    for (const f of this.funken) {
      ctx.globalAlpha = Math.max(0, 1 - f.alter / FUNKE_S);
      ctx.fillStyle = f.farbe;
      ctx.fillRect(f.x - 2, f.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    this.zeichneMeldungen(ctx);

    if (this.zustand === "start") this.zeichneStart(ctx);
    else if (this.zustand === "pause") this.zeichneUeberlagerung(ctx, "Pause", FARBE_TEXT, ["Leertaste, P oder Tippen: weiter"]);
    else if (this.zustand === "vorbei") this.zeichneEnde(ctx);

    ctx.restore(); // Clip

    ctx.strokeStyle = rgba(this.glow, 0.3);
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, FELD_BREITE - 1, FELD_HOEHE - 1);
    ctx.restore();
  }

  private zeichneStein(ctx: CanvasRenderingContext2D, stein: Stein, lock: number): void {
    const farbe = FARBEN[stein.art];
    for (const [x, y] of zellenAufFeld(stein)) {
      if (y < VERSTECKT) continue;
      const px = x * ZELLE;
      const py = (y - VERSTECKT) * ZELLE;
      zeichneBlock(ctx, px, py, ZELLE, farbe);
      // Lock-Delay sichtbar machen: der Stein wird heller, je naeher das Einrasten
      if (lock > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.35 * lock})`;
        ctx.fillRect(px + 1, py + 1, ZELLE - 2, ZELLE - 2);
      }
    }
  }

  private zeichneGeist(ctx: CanvasRenderingContext2D, geist: Stein): void {
    const farbe = hexZuRgb(FARBEN[geist.art]);
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(farbe, 0.5);
    ctx.fillStyle = rgba(farbe, 0.1);
    for (const [x, y] of zellenAufFeld(geist)) {
      if (y < VERSTECKT) continue;
      const px = x * ZELLE;
      const py = (y - VERSTECKT) * ZELLE;
      ctx.fillRect(px + 2, py + 2, ZELLE - 4, ZELLE - 4);
      ctx.strokeRect(px + 3, py + 3, ZELLE - 6, ZELLE - 6);
    }
    ctx.restore();
  }

  private zeichneMeldungen(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Juengste Meldung oben, aeltere rutschen darunter
    let versatz = 0;
    for (let i = this.meldungen.length - 1; i >= 0; i--) {
      const m = this.meldungen[i]!;
      const t = (this.zeit - m.start) / MELDUNG_MS;
      if (t < 0) continue;
      const y = FELD_HOEHE * 0.36 + versatz - t * 40;
      const alpha = t < 0.1 ? t / 0.1 : t > 0.7 ? (1 - t) / 0.3 : 1;
      const groesse = 1 + 0.25 * Math.max(0, 1 - t * 6);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = m.farbe;
      ctx.shadowColor = m.farbe;
      ctx.shadowBlur = 16;
      ctx.font = `800 ${Math.round(30 * groesse)}px ${SCHRIFT}`;
      ctx.fillText(m.text, FELD_BREITE / 2, y);
      ctx.shadowBlur = 0;
      if (m.unter) {
        ctx.fillStyle = FARBE_TEXT;
        ctx.font = `600 15px ${SCHRIFT}`;
        ctx.fillText(m.unter, FELD_BREITE / 2, y + 28);
      }
      versatz += m.unter ? 64 : 44;
    }
    ctx.restore();
  }

  /** Linke Leiste: Halten, darunter die Zahlen */
  private zeichneLinks(ctx: CanvasRenderingContext2D): void {
    const b = HALTEN_BOX;
    zeichneTitel(ctx, "HALTEN", b.x, b.y - 10);
    zeichneKasten(ctx, b.x, b.y, b.w, b.h);
    const halten = this.logik.halten;
    if (halten && this.zustand !== "start") {
      ctx.save();
      if (this.logik.haltenGesperrt) ctx.globalAlpha = 0.35;
      zeichneMini(ctx, halten, b.x + b.w / 2, b.y + b.h / 2, 24);
      ctx.restore();
    }

    const werte: Array<[string, string]> = [
      ["PUNKTE", this.logik.punkte.toLocaleString("de-AT")],
      ["REKORD", this.rekord.toLocaleString("de-AT")],
      ["LEVEL", String(this.logik.level)],
      ["REIHEN", String(this.logik.reihen)],
    ];
    werte.forEach(([titel, wert], i) => {
      const y = b.y + b.h + 56 + i * 66;
      zeichneTitel(ctx, titel, LINKS_X, y);
      ctx.save();
      ctx.fillStyle = FARBE_TEXT;
      ctx.font = `700 26px ${SCHRIFT}`;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(wert, LINKS_X, y + 32);
      ctx.restore();
    });

    // Tastenhilfe ganz unten
    ctx.save();
    ctx.fillStyle = FARBE_TEXT_BLASS;
    ctx.globalAlpha = 0.7;
    ctx.font = `500 11px ${SCHRIFT}`;
    const hilfe = ["← →  bewegen", "↑ X  drehen · Z  zurück", "↓  schneller · Leertaste  fallen", "C  halten · P  Pause"];
    hilfe.forEach((zeile, i) => ctx.fillText(zeile, LINKS_X, FELD_Y + FELD_HOEHE - 54 + i * 17));
    ctx.restore();
  }

  /** Rechte Leiste: die naechsten fuenf Steine */
  private zeichneRechts(ctx: CanvasRenderingContext2D): void {
    zeichneTitel(ctx, "NÄCHSTE", RECHTS_X, HALTEN_BOX.y - 10);
    const hoehe = 96 + 4 * 72;
    zeichneKasten(ctx, RECHTS_X, HALTEN_BOX.y, SEITE, hoehe);
    if (this.zustand === "start") return;

    this.logik.naechste.forEach((art, i) => {
      const mitteY = i === 0 ? HALTEN_BOX.y + 48 : HALTEN_BOX.y + 96 + (i - 1) * 72 + 36;
      ctx.save();
      if (i > 0) ctx.globalAlpha = 0.85 - i * 0.1;
      zeichneMini(ctx, art, RECHTS_X + SEITE / 2, mitteY, i === 0 ? 24 : 18);
      ctx.restore();
    });
  }

  private zeichneUeberlagerung(ctx: CanvasRenderingContext2D, titel: string, farbe: string, zeilen: string[]): void {
    ctx.save();
    ctx.fillStyle = "rgba(9, 16, 28, 0.86)";
    ctx.fillRect(0, 0, FELD_BREITE, FELD_HOEHE);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = farbe;
    ctx.shadowColor = farbe;
    ctx.shadowBlur = 24;
    ctx.font = `800 46px ${SCHRIFT}`;
    ctx.fillText(titel, FELD_BREITE / 2, FELD_HOEHE * 0.3);
    ctx.shadowBlur = 0;
    ctx.font = `16px ${SCHRIFT}`;
    zeilen.forEach((z, i) => {
      ctx.fillStyle = i === zeilen.length - 1 ? FARBE_TEXT : FARBE_TEXT_BLASS;
      if (i === zeilen.length - 1) ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.zeit / 300);
      ctx.fillText(z, FELD_BREITE / 2, FELD_HOEHE * 0.42 + i * 30);
    });
    ctx.restore();
  }

  private zeichneStart(ctx: CanvasRenderingContext2D): void {
    this.zeichneUeberlagerung(ctx, "Tetris", FARBEN.I, [
      "Tastatur: siehe links unten",
      "Handy: wischen bewegt,",
      "tippen dreht, schnell nach",
      "unten wischen lässt fallen",
      "",
      "Leertaste oder Tippen: los",
    ]);
  }

  private zeichneEnde(ctx: CanvasRenderingContext2D): void {
    const l = this.logik;
    const zeilen = [
      `Punkte: ${l.punkte.toLocaleString("de-AT")}`,
      `${l.reihen} Reihen · Level ${l.level}`,
      l.punkte > this.rekordBeiSpielstart ? "★ Neuer Rekord! ★" : `Rekord: ${this.rekord.toLocaleString("de-AT")}`,
      `${this.stat.spiele} ${this.stat.spiele === 1 ? "Spiel" : "Spiele"}, ${this.stat.reihen} Reihen insgesamt`,
      "",
      "Leertaste oder Tippen: neues Spiel",
    ];
    this.zeichneUeberlagerung(ctx, "Game Over", "#e5484d", zeilen);
  }
}

// ------------------------------------------------------------ Zeichenhilfen

/** Retro-Stein wie bei Breakout: flache Farbe, Scanlines, Lichtkante oben, dunkle Kante unten */
function zeichneBlock(ctx: CanvasRenderingContext2D, x: number, y: number, g: number, farbe: string): void {
  ctx.fillStyle = farbe;
  ctx.fillRect(x + 1, y + 1, g - 2, g - 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
  for (let ly = y + 3; ly < y + g - 1; ly += 3) ctx.fillRect(x + 1, ly, g - 2, 1);
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(x + 1, y + 1, g - 2, 3);
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.fillRect(x + 1, y + g - 4, g - 2, 3);
}

/** Stein in Startlage, mittig um (mx, my) */
function zeichneMini(ctx: CanvasRenderingContext2D, art: Art, mx: number, my: number, g: number): void {
  const zellen = zellenVon(art, 0);
  const xs = zellen.map(([x]) => x);
  const ys = zellen.map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = (Math.max(...xs) - minX + 1) * g;
  const h = (Math.max(...ys) - minY + 1) * g;
  for (const [x, y] of zellen) {
    zeichneBlock(ctx, mx - w / 2 + (x - minX) * g, my - h / 2 + (y - minY) * g, g, FARBEN[art]);
  }
}

function zeichneTitel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.save();
  ctx.fillStyle = FARBE_TEXT_BLASS;
  ctx.font = `600 12px ${SCHRIFT}`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function zeichneKasten(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.fillStyle = "rgba(9, 12, 18, 0.72)";
  ctx.strokeStyle = "rgba(139, 154, 179, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 10);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
