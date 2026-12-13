/**
 * Wabenwerk: Minesweeper auf Bienenwaben.
 *
 * Die Regeln stecken in logik.ts und solver.ts (ohne Canvas, getestet), hier
 * geht es um Zeichnen, Maus und Touch, Uhr, Rekorde und Erfolge.
 *
 * Steuerung:
 *  - Klick / Tippen: Wabe oeffnen. Auf einer offenen Ziffer: alle Nachbarn
 *    oeffnen, wenn ringsum schon genug Fahnen stehen.
 *  - Rechtsklick / lange druecken / Fahnen-Modus: Fahne setzen.
 *  - Tasten: T = Tipp, F = Fahnen-Modus, N = neue Wabe.
 */

import { fitCanvas, type Game } from "../../shell/loop";
import { Store, submitScore } from "../../shell/save";
import { unlock } from "../../shell/achievements";
import { brettMasse, vonPixel, zuPixel } from "./hex";
import { erzeugeBrett, FAHNE, GROESSEN, OFFEN, Partie, ZU, type Groesse } from "./logik";
import type { Schluss } from "./solver";
import { seedAusText, tagesSchluessel } from "./zufall";

const SPIEL_ID = "minesweeper";

// ----------------------------------------------------------------- Farben

const HONIG = "#f2ac34";
const HONIG_DUNKEL = "#c9861e";
const HONIG_HELL = "#ffd56e";
const WACHS = "#fff4dc";
const WACHS_SCHATTEN = "#f3dca2";
const TEXT = "#3a2208";
const TEXT_BLASS = "#7a5a2a";
const ROT = "#c2452b";
const GRUEN = "#4e8f3a";
const SCHRIFT = "Inter, system-ui, 'Segoe UI', sans-serif";
const TITEL = "Fraunces, Georgia, serif";

/** Ziffernfarben: warm, aber gut unterscheidbar */
const ZIFFER_FARBE = ["", "#8a5a12", "#c2452b", "#5a6f1e", "#7a2f6a", "#1f5f7a", "#3a2208"];

// ------------------------------------------------------------- Statistik

type Modus = "tag" | Groesse;

interface Statistik {
  spiele: number;
  geloest: number;
  /** beste Zeit in ms je Groesse */
  bestzeit: Partial<Record<Groesse, number>>;
  /** Tageswabe: Datum -> beste Zeit in ms */
  tage: Record<string, number>;
}

const statistik = new Store<Statistik>({
  key: "wabenwerk.statistik",
  version: 1,
  defaults: { spiele: 0, geloest: 0, bestzeit: {}, tage: {} },
});

// -------------------------------------------------------------- Effekte

interface Biene {
  x: number;
  y: number;
  vx: number;
  phase: number;
  groesse: number;
  /** schwirrt nach einem Sieg aus einer Wabe los (verschwindet am Rand) */
  flucht: boolean;
  vy: number;
}

interface Knopf {
  x: number;
  y: number;
  w: number;
  h: number;
  aktion: () => void;
  text: string;
  aktiv?: boolean;
  primaer?: boolean;
}

interface Druck {
  id: number;
  knopf: number;
  maus: boolean;
  x: number;
  y: number;
  start: number;
  erledigt: boolean;
}

const LANG_DRUECKEN_MS = 380;
const POP_MS = 220;

function zeitText(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Sechseck um (x, y); winkel = Drehung der Ecken (0 = flach, PI/6 = spitz oben). */
function hexPfad(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, winkel = 0): void {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k + winkel;
    ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  ctx.closePath();
}

function rundesRechteck(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export default class Wabenwerk implements Game {
  private ctx!: CanvasRenderingContext2D;
  private canvas!: HTMLCanvasElement;
  private readonly aufraeumen: Array<() => void> = [];

  private modus: Modus = "tag";
  private seed = 0;
  private partie!: Partie;
  private uhr = 0; // ms Spielzeit
  private zeit = 0; // ms seit Start, fuer Animationen
  private endeSeit = 0;
  private neuerRekord = false;
  private fahnenModus = false;
  private fahnenGesetzt = 0;
  private hinweis: Schluss | null = null;
  private hinweisZeit = 0;
  private keinTipp = -1e9; // Zeitpunkt der Meldung "kein Tipp moeglich"
  private stat: Statistik = statistik.load();

  /** wann jede Wabe aufging (fuer den kleinen Pop) */
  private aufZeit = new Float64Array(0);
  private bienen: Biene[] = [];

  // Layout aus dem letzten render(), fuer Treffer-Tests
  private breite = 0;
  private hoehe = 0;
  private r = 20;
  /** Mitte des Bretts auf dem Bildschirm und in Brett-Koordinaten */
  private cx = 0;
  private cy = 0;
  private bcx = 0;
  private bcy = 0;
  /** Hochkant-Bildschirm: Brett um 90 Grad gedreht, damit die Waben groesser werden */
  private gedreht = false;
  private knoepfe: Knopf[] = [];
  private schweben = -1;
  private maus = { x: -1, y: -1 };
  private druck: Druck | null = null;

  init(ctx: CanvasRenderingContext2D): void {
    this.ctx = ctx;
    this.canvas = ctx.canvas;
    this.canvas.style.touchAction = "none";
    this.zuhoeren();
    this.neueWabe("tag");
    for (let i = 0; i < 6; i++) this.bienen.push(this.neueBiene(Math.random()));
  }

  dispose(): void {
    for (const off of this.aufraeumen) off();
    this.aufraeumen.length = 0;
  }

  // ---------------------------------------------------------------- Partie

  private neueWabe(modus: Modus, gleicherSeed = false): void {
    this.modus = modus;
    const g = GROESSEN[modus === "tag" ? "mittel" : modus];
    if (!gleicherSeed) {
      this.seed = modus === "tag"
        ? seedAusText(`wabenwerk-${tagesSchluessel()}`)
        : Math.floor(Math.random() * 1_000_000);
    }
    const brett = erzeugeBrett(g.spalten, g.reihen, g.minen, this.seed);
    this.partie = new Partie(brett);
    this.uhr = 0;
    this.neuerRekord = false;
    this.fahnenGesetzt = 0;
    this.hinweis = null;
    this.aufZeit = new Float64Array(this.partie.gesamt).fill(-1);
    // Die Startoeffnung blueht von der Mitte aus auf.
    this.markiereAuf(this.offeneWaben(), brett.start);
    this.bienen = this.bienen.filter((b) => !b.flucht);
  }

  private offeneWaben(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.partie.gesamt; i++) if (this.partie.zustand[i] === OFFEN) out.push(i);
    return out;
  }

  /** Neue Waben gehen nacheinander auf, nach Abstand zur geklickten Wabe. */
  private markiereAuf(neu: number[], von: number): void {
    const b = this.partie.brett;
    const p0 = zuPixel(von % b.spalten, Math.floor(von / b.spalten), 1);
    for (const i of neu) {
      const p = zuPixel(i % b.spalten, Math.floor(i / b.spalten), 1);
      const d = Math.hypot(p.x - p0.x, p.y - p0.y);
      this.aufZeit[i] = this.zeit + Math.min(d * 28, 600);
    }
  }

  private oeffne(i: number): void {
    const p = this.partie;
    const vorher = p.ergebnis;
    const neu = p.zustand[i] === OFFEN ? p.akkord(i) : p.oeffne(i);
    if (neu.length === 0) return;
    this.hinweis = null;
    this.markiereAuf(neu, i);
    if (vorher === "weiter" && p.ergebnis !== "weiter") this.ende();
  }

  private fahne(i: number): void {
    const p = this.partie;
    if (p.zustand[i] === OFFEN) {
      // Im Fahnen-Modus oder per Rechtsklick auf eine Ziffer: wie Akkord
      this.oeffne(i);
      return;
    }
    const vorher = p.zustand[i];
    p.fahne(i);
    if (vorher === ZU && p.zustand[i] === FAHNE) this.fahnenGesetzt++;
    if (this.hinweis?.index === i) this.hinweis = null;
    navigator.vibrate?.(12);
  }

  private tipp(): void {
    const p = this.partie;
    if (p.ergebnis !== "weiter") return;
    const s = p.tipp();
    if (!s) {
      this.keinTipp = this.zeit;
      return;
    }
    if (this.hinweis?.index !== s.index) p.tipps++;
    this.hinweis = s;
    this.hinweisZeit = this.zeit;
  }

  private ende(): void {
    const p = this.partie;
    this.endeSeit = this.zeit;
    this.hinweis = null;
    const stat = statistik.load();
    stat.spiele++;

    if (p.ergebnis === "gewonnen") {
      stat.geloest++;
      const groesse: Groesse = this.modus === "tag" ? "mittel" : this.modus;
      const alt = stat.bestzeit[groesse];
      if (alt === undefined || this.uhr < alt) {
        stat.bestzeit[groesse] = this.uhr;
        this.neuerRekord = alt !== undefined;
      }
      if (this.modus === "tag") {
        const tag = tagesSchluessel();
        const altTag = stat.tage[tag];
        if (altTag === undefined || this.uhr < altTag) stat.tage[tag] = this.uhr;
        unlock("minesweeper.daily");
      }
      submitScore(SPIEL_ID, stat.geloest);

      unlock("minesweeper.first");
      if (groesse === "gross") {
        unlock("minesweeper.gross");
        if (p.tipps === 0) unlock("minesweeper.pure");
      }
      if (groesse === "mittel" && this.uhr < 120_000) unlock("minesweeper.fast");
      if (this.fahnenGesetzt === 0) unlock("minesweeper.no-flags");

      // Aus jeder Wespenwabe fliegt eine Biene los.
      const b = p.brett;
      for (let i = 0; i < p.gesamt; i++) {
        if (!b.mine[i]) continue;
        const c = this.mitte(i);
        this.bienen.push({
          x: c.x, y: c.y, vx: (Math.random() - 0.5) * 260, vy: -80 - Math.random() * 160,
          phase: Math.random() * 6, groesse: 0.8 + Math.random() * 0.4, flucht: true,
        });
      }
    } else {
      navigator.vibrate?.([30, 40, 60]);
    }
    statistik.save(stat);
    this.stat = stat;
  }

  // --------------------------------------------------------------- Eingabe

  private zuhoeren(): void {
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, typ: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(typ, fn as EventListener);
      this.aufraeumen.push(() => el.removeEventListener(typ, fn as EventListener));
    };
    const pos = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    on(this.canvas, "contextmenu", (e) => e.preventDefault());
    on(this.canvas, "pointerdown", (e) => {
      const p = pos(e);
      this.canvas.setPointerCapture?.(e.pointerId);
      this.druck = { id: e.pointerId, knopf: e.button, maus: e.pointerType === "mouse", x: p.x, y: p.y, start: performance.now(), erledigt: false };
      e.preventDefault();
    });
    on(this.canvas, "pointermove", (e) => {
      const p = pos(e);
      this.maus = e.pointerType === "mouse" ? p : { x: -1, y: -1 };
      const d = this.druck;
      if (d && d.id === e.pointerId && Math.hypot(p.x - d.x, p.y - d.y) > 14) d.erledigt = true; // gewischt, kein Tippen
    });
    on(this.canvas, "pointerleave", () => (this.maus = { x: -1, y: -1 }));
    on(this.canvas, "pointerup", (e) => {
      const d = this.druck;
      this.druck = null;
      if (!d || d.id !== e.pointerId || d.erledigt) return;
      this.klick(d.x, d.y, d.knopf === 2);
    });
    on(this.canvas, "pointercancel", () => (this.druck = null));
    on(window, "keydown", (e) => {
      if (e.repeat) return;
      if (e.code === "KeyT" || e.code === "KeyH") this.tipp();
      else if (e.code === "KeyF") this.fahnenModus = !this.fahnenModus;
      else if (e.code === "KeyN") this.neueWabe(this.modus === "tag" ? "mittel" : this.modus);
      else if (e.code === "Space" && this.schweben >= 0) {
        e.preventDefault();
        this.fahne(this.schweben);
      }
    });
  }

  private klick(x: number, y: number, rechts: boolean): void {
    for (const k of this.knoepfe) {
      if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) {
        k.aktion();
        return;
      }
    }
    if (this.partie.ergebnis !== "weiter") return;
    const i = this.wabeBei(x, y);
    if (i < 0) return;
    if (rechts || this.fahnenModus) this.fahne(i);
    else if (this.partie.zustand[i] !== FAHNE) this.oeffne(i);
  }

  private wabeBei(x: number, y: number): number {
    const b = this.partie.brett;
    const bx = this.gedreht ? this.bcx + (y - this.cy) : this.bcx + (x - this.cx);
    const by = this.gedreht ? this.bcy - (x - this.cx) : this.bcy + (y - this.cy);
    const z = vonPixel(bx, by, this.r);
    if (z.spalte < 0 || z.reihe < 0 || z.spalte >= b.spalten || z.reihe >= b.reihen) return -1;
    return z.reihe * b.spalten + z.spalte;
  }

  private mitte(i: number): { x: number; y: number } {
    const b = this.partie.brett;
    const p = zuPixel(i % b.spalten, Math.floor(i / b.spalten), this.r);
    return this.gedreht
      ? { x: this.cx - (p.y - this.bcy), y: this.cy + (p.x - this.bcx) }
      : { x: this.cx + (p.x - this.bcx), y: this.cy + (p.y - this.bcy) };
  }

  // ----------------------------------------------------------------- Logik

  update(dt: number): void {
    this.zeit += dt * 1000;
    const p = this.partie;
    if (p.ergebnis === "weiter" && p.begonnen) this.uhr += dt * 1000;

    // Lange druecken (Touch) setzt eine Fahne, ohne loszulassen.
    const d = this.druck;
    if (d && !d.erledigt && !d.maus && performance.now() - d.start > LANG_DRUECKEN_MS) {
      d.erledigt = true;
      if (p.ergebnis === "weiter" && !this.knopfBei(d.x, d.y)) {
        const i = this.wabeBei(d.x, d.y);
        if (i >= 0 && p.zustand[i] !== OFFEN) this.fahne(i);
      }
    }

    this.schweben = this.maus.x >= 0 ? this.wabeBei(this.maus.x, this.maus.y) : -1;

    for (const b of this.bienen) {
      b.phase += dt * 9;
      b.x += b.vx * dt;
      if (b.flucht) {
        b.y += b.vy * dt;
        b.vy -= 40 * dt;
      } else {
        b.y += Math.sin(b.phase * 0.35) * 18 * dt;
      }
    }
    this.bienen = this.bienen.filter((b) => {
      if (b.flucht) return b.y > -40 && b.x > -40 && b.x < this.breite + 40;
      return true;
    });
    for (let k = 0; k < this.bienen.length; k++) {
      const b = this.bienen[k]!;
      if (!b.flucht && (b.x < -60 || b.x > this.breite + 60)) this.bienen[k] = this.neueBiene(b.vx > 0 ? 0 : 1);
    }
  }

  private get winkel(): number {
    return this.gedreht ? Math.PI / 6 : 0;
  }

  private knopfBei(x: number, y: number): boolean {
    return this.knoepfe.some((k) => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h);
  }

  private neueBiene(seite: number): Biene {
    const rechts = seite > 0.5;
    return {
      x: rechts ? (this.breite || 800) + 40 : -40,
      y: 40 + Math.random() * Math.max(100, (this.hoehe || 500) - 80),
      vx: (rechts ? -1 : 1) * (25 + Math.random() * 35),
      vy: 0,
      phase: Math.random() * 6,
      groesse: 0.7 + Math.random() * 0.5,
      flucht: false,
    };
  }

  // -------------------------------------------------------------- Zeichnen

  render(): void {
    const ctx = this.ctx;
    const { width, height } = fitCanvas(this.canvas, ctx);
    this.breite = width;
    this.hoehe = height;
    const p = this.partie;
    const b = p.brett;

    this.hintergrund(width, height);

    // Leiste oben, Hilfe unten, dazwischen das Brett
    const schmal = width < 640;
    const leiste = schmal ? 96 : 60;
    const fuss = 30;
    const rand = 14;
    const verfB = width - rand * 2;
    const verfH = height - leiste - fuss - rand * 2;
    const einheit = brettMasse(b.spalten, b.reihen, 1);
    const rQuer = Math.min(verfB / einheit.breite, verfH / einheit.hoehe);
    const rHoch = Math.min(verfB / einheit.hoehe, verfH / einheit.breite);
    this.gedreht = rHoch > rQuer * 1.1;
    this.r = Math.max(6, Math.min(this.gedreht ? rHoch : rQuer, 46));
    const masse = brettMasse(b.spalten, b.reihen, this.r);
    this.bcx = masse.breite / 2 - this.r;
    this.bcy = masse.hoehe / 2 - (Math.sqrt(3) / 2) * this.r;
    this.cx = width / 2;
    this.cy = leiste + rand + verfH / 2;

    this.brettZeichnen();
    this.hinweisZeichnen();
    this.bienenZeichnen();
    this.knoepfe = [];
    this.leisteZeichnen(width, leiste, schmal);
    this.fussZeichnen(width, height);
    if (p.ergebnis !== "weiter" && this.zeit - this.endeSeit > (p.ergebnis === "verloren" ? 900 : 700)) {
      this.endkarte(width, height);
    }
  }

  private hintergrund(w: number, h: number): void {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#f7c25a");
    g.addColorStop(1, "#e59a26");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // grosses, ganz blasses Wabenmuster dahinter
    const R = 34;
    ctx.strokeStyle = "rgba(255, 240, 200, 0.18)";
    ctx.lineWidth = 2;
    for (let s = -1; s * R * 1.5 < w + R; s++) {
      for (let r = -1; r * R * Math.sqrt(3) < h + R; r++) {
        const c = zuPixel(s, r, R);
        hexPfad(ctx, c.x, c.y, R * 0.94);
        ctx.stroke();
      }
    }
    // Licht von oben
    const v = ctx.createRadialGradient(w / 2, h * 0.35, 0, w / 2, h * 0.35, Math.max(w, h) * 0.75);
    v.addColorStop(0, "rgba(255, 246, 220, 0.35)");
    v.addColorStop(1, "rgba(120, 60, 0, 0.18)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }

  private brettZeichnen(): void {
    const ctx = this.ctx;
    const p = this.partie;
    const b = p.brett;
    const r = this.r;
    const vorbei = p.ergebnis !== "weiter";
    const verloren = p.ergebnis === "verloren";
    const zittern = verloren ? Math.max(0, 1 - (this.zeit - this.endeSeit) / 400) : 0;
    const dx = zittern * Math.sin(this.zeit * 0.09) * 5;

    ctx.save();
    ctx.translate(dx, 0);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${Math.round(r * 0.9)}px ${SCHRIFT}`;

    for (let i = 0; i < p.gesamt; i++) {
      const { x, y } = this.mitte(i);
      const z = p.zustand[i];
      const auf = this.aufZeit[i]!;
      const istMine = b.mine[i] === 1;

      // Pop beim Oeffnen: erst noch zu, dann kurz klein, dann voll
      let offen = z === OFFEN;
      let skala = 1;
      if (offen && auf >= 0) {
        const t = (this.zeit - auf) / POP_MS;
        if (t < 0) offen = false;
        else if (t < 1) skala = 0.7 + 0.3 * (1 - (1 - t) ** 3);
      }

      // Verloren: Wespen zeigen sich nacheinander
      const zeigeWespe = verloren && istMine && z !== FAHNE &&
        (i === p.getroffen || this.zeit - this.endeSeit > 120 + ((i * 37) % 23) * 30);

      if (zeigeWespe) {
        ctx.fillStyle = i === p.getroffen ? ROT : "#6b3d0c";
        hexPfad(ctx, x, y, r * 0.92, this.winkel);
        ctx.fill();
        this.wespe(x, y, r * 0.55);
        continue;
      }

      if (offen) {
        ctx.fillStyle = WACHS_SCHATTEN;
        hexPfad(ctx, x, y, r * 0.92 * skala, this.winkel);
        ctx.fill();
        ctx.fillStyle = WACHS;
        hexPfad(ctx, x, y + r * 0.04, r * 0.82 * skala, this.winkel);
        ctx.fill();
        const n = b.ziffer[i]!;
        if (n > 0) {
          ctx.fillStyle = ZIFFER_FARBE[n] ?? TEXT;
          ctx.fillText(String(n), x, y + r * 0.06);
        }
        continue;
      }

      // zu: Honigwabe mit Glanz
      const hover = i === this.schweben && !vorbei;
      ctx.fillStyle = HONIG_DUNKEL;
      hexPfad(ctx, x, y, r * 0.92, this.winkel);
      ctx.fill();
      const g = ctx.createLinearGradient(x - r * 0.5, y - r * 0.7, x + r * 0.4, y + r * 0.7);
      g.addColorStop(0, hover ? "#ffe08a" : HONIG_HELL);
      g.addColorStop(1, hover ? "#f7b844" : HONIG);
      ctx.fillStyle = g;
      hexPfad(ctx, x, y - r * 0.04, r * 0.78, this.winkel);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 250, 230, 0.55)";
      ctx.beginPath();
      ctx.ellipse(x - r * 0.28, y - r * 0.34, r * 0.22, r * 0.11, -0.5, 0, Math.PI * 2);
      ctx.fill();

      if (z === FAHNE) {
        const falsch = verloren && !istMine;
        this.fahneZeichnen(x, y, r, falsch);
      }
    }
    ctx.restore();
  }

  private fahneZeichnen(x: number, y: number, r: number, falsch: boolean): void {
    const ctx = this.ctx;
    ctx.strokeStyle = TEXT;
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - r * 0.12, y + r * 0.42);
    ctx.lineTo(x - r * 0.12, y - r * 0.42);
    ctx.stroke();
    ctx.fillStyle = ROT;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.1, y - r * 0.42);
    ctx.lineTo(x + r * 0.38, y - r * 0.22);
    ctx.lineTo(x - r * 0.1, y - r * 0.02);
    ctx.closePath();
    ctx.fill();
    if (falsch) {
      ctx.strokeStyle = ROT;
      ctx.lineWidth = Math.max(2, r * 0.12);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.45, y - r * 0.45);
      ctx.lineTo(x + r * 0.45, y + r * 0.45);
      ctx.moveTo(x + r * 0.45, y - r * 0.45);
      ctx.lineTo(x - r * 0.45, y + r * 0.45);
      ctx.stroke();
    }
  }

  /** Wespe: schmaler, spitzer und dunkler als die Bienen. */
  private wespe(x: number, y: number, s: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.beginPath();
    ctx.ellipse(-s * 0.1, -s * 0.45, s * 0.38, s * 0.2, -0.4, 0, Math.PI * 2);
    ctx.ellipse(s * 0.2, -s * 0.42, s * 0.32, s * 0.17, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4c21c";
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.75, s * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1c1206";
    for (const k of [-0.25, 0.1, 0.42]) {
      ctx.fillRect(s * k, -s * 0.32, s * 0.13, s * 0.64);
    }
    ctx.beginPath();
    ctx.arc(-s * 0.72, 0, s * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath(); // Stachel
    ctx.moveTo(s * 0.7, -s * 0.08);
    ctx.lineTo(s * 1.05, 0);
    ctx.lineTo(s * 0.7, s * 0.08);
    ctx.fill();
    ctx.restore();
  }

  private biene(b: Biene): void {
    const ctx = this.ctx;
    const s = 7 * b.groesse;
    const richtung = b.vx >= 0 ? 1 : -1;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(richtung, 1);
    const fluegel = Math.abs(Math.sin(b.phase * 3));
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    ctx.beginPath();
    ctx.ellipse(-s * 0.1, -s * 0.7, s * 0.5, s * (0.2 + 0.25 * fluegel), -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f6c13a";
    ctx.beginPath();
    ctx.ellipse(0, 0, s, s * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2a1a08";
    ctx.fillRect(-s * 0.35, -s * 0.6, s * 0.22, s * 1.2);
    ctx.fillRect(s * 0.15, -s * 0.58, s * 0.22, s * 1.16);
    ctx.beginPath();
    ctx.arc(s * 0.85, -s * 0.05, s * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private bienenZeichnen(): void {
    for (const b of this.bienen) this.biene(b);
  }

  private hinweisZeichnen(): void {
    const h = this.hinweis;
    if (!h) return;
    const ctx = this.ctx;
    const r = this.r;
    const puls = 0.5 + 0.5 * Math.sin((this.zeit - this.hinweisZeit) / 160);

    // Die Ziffern, aus denen es folgt: gestrichelt umrandet, wie im Teaser
    ctx.save();
    ctx.setLineDash([r * 0.22, r * 0.16]);
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.strokeStyle = TEXT;
    for (const q of h.aus) {
      const c = this.mitte(q);
      hexPfad(ctx, c.x, c.y, r * 0.86, this.winkel);
      ctx.stroke();
    }
    ctx.restore();

    const c = this.mitte(h.index);
    ctx.save();
    ctx.lineWidth = Math.max(2.5, r * 0.14);
    ctx.strokeStyle = h.art === "sicher" ? GRUEN : ROT;
    ctx.globalAlpha = 0.55 + 0.45 * puls;
    hexPfad(ctx, c.x, c.y, r * (0.95 + 0.06 * puls), this.winkel);
    ctx.stroke();
    ctx.restore();
  }

  private knopf(k: Knopf): void {
    const ctx = this.ctx;
    this.knoepfe.push(k);
    rundesRechteck(ctx, k.x, k.y, k.w, k.h, k.h / 2);
    ctx.fillStyle = k.primaer ? TEXT : k.aktiv ? WACHS : "rgba(255, 244, 220, 0.38)";
    ctx.fill();
    if (k.aktiv && !k.primaer) {
      ctx.strokeStyle = TEXT;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = k.primaer ? WACHS : TEXT;
    ctx.font = `600 ${Math.round(k.h * 0.42)}px ${SCHRIFT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(k.text, k.x + k.w / 2, k.y + k.h / 2 + 1);
  }

  private leisteZeichnen(w: number, hoehe: number, schmal: boolean): void {
    const ctx = this.ctx;
    const p = this.partie;
    const h = 32;
    const pad = 14;

    // Modi
    const modi: Array<[Modus, string]> = [["tag", "Tageswabe"], ["klein", "Klein"], ["mittel", "Mittel"], ["gross", "Groß"]];
    ctx.font = `600 ${Math.round(h * 0.42)}px ${SCHRIFT}`;
    let x = pad;
    const y1 = 12;
    for (const [m, text] of modi) {
      const bw = ctx.measureText(text).width + 26;
      this.knopf({ x, y: y1, w: bw, h, text, aktiv: this.modus === m, aktion: () => this.neueWabe(m) });
      x += bw + 6;
    }

    // Rechts (oder in der zweiten Zeile): Wespen, Uhr, Tipp, Fahne
    const y2 = schmal ? y1 + h + 10 : y1;
    let rx = w - pad;
    const fahneB = 92;
    rx -= fahneB;
    this.knopf({ x: rx, y: y2, w: fahneB, h, text: this.fahnenModus ? "⚑ Fahne an" : "⚑ Fahne", aktiv: this.fahnenModus, aktion: () => (this.fahnenModus = !this.fahnenModus) });
    rx -= 70 + 6;
    this.knopf({ x: rx, y: y2, w: 70, h, text: "Tipp", aktion: () => this.tipp() });

    // Uhr, davor die Wespen, die noch ohne Fahne sind
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.fillStyle = TEXT;
    ctx.font = `700 18px ${SCHRIFT}`;
    const mitteY = y2 + h / 2 + 1;
    rx -= 14;
    ctx.fillText(zeitText(this.uhr), rx, mitteY);
    rx -= Math.max(ctx.measureText("00:00").width, ctx.measureText(zeitText(this.uhr)).width) + 20;
    const uebrig = String(p.brett.minenZahl - p.fahnen);
    ctx.fillText(uebrig, rx, mitteY);
    rx -= ctx.measureText(uebrig).width + 16;
    this.wespe(rx, mitteY, 9);

    // Tipp gab es keinen? Kurz sagen.
    if (this.zeit - this.keinTipp < 1800) {
      ctx.textAlign = "center";
      ctx.fillStyle = TEXT;
      ctx.font = `600 13px ${SCHRIFT}`;
      ctx.fillText("Hier hilft nur noch die Wespenzahl – schau aufs Ganze.", w / 2, hoehe + 6);
    }
  }

  private fussZeichnen(w: number, h: number): void {
    const ctx = this.ctx;
    const p = this.partie;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `500 12px ${SCHRIFT}`;
    ctx.fillStyle = TEXT_BLASS;
    const groesse = this.modus === "tag" ? "mittel" : this.modus;
    const best = this.stat.bestzeit[groesse];
    const links = this.modus === "tag"
      ? `Tageswabe ${tagesSchluessel()}`
      : `${GROESSEN[groesse].name} · Wabe #${this.seed}`;
    const rekord = best !== undefined ? ` · Bestzeit ${zeitText(best)}` : "";
    const tipps = p.tipps > 0 ? ` · ${p.tipps} ${p.tipps === 1 ? "Tipp" : "Tipps"}` : "";
    const hilfe = w > 760 ? "   ·   Klick öffnet, Rechtsklick setzt eine Fahne" : "";
    ctx.fillText(`Beta · ${links}${rekord}${tipps}${hilfe}`, w / 2, h - 16);
  }

  private endkarte(w: number, h: number): void {
    const ctx = this.ctx;
    const p = this.partie;
    const gewonnen = p.ergebnis === "gewonnen";
    const t = Math.min(1, (this.zeit - this.endeSeit - 700) / 250);

    ctx.fillStyle = `rgba(58, 34, 8, ${0.28 * t})`;
    ctx.fillRect(0, 0, w, h);

    const kw = Math.min(360, w - 32);
    const kh = 184;
    const kx = (w - kw) / 2;
    const ky = (h - kh) / 2 + (1 - t) * 20;
    ctx.globalAlpha = t;
    rundesRechteck(ctx, kx, ky, kw, kh, 18);
    ctx.fillStyle = WACHS;
    ctx.shadowColor = "rgba(58, 34, 8, 0.35)";
    ctx.shadowBlur = 24;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = TEXT;
    ctx.font = `700 30px ${TITEL}`;
    ctx.fillText(gewonnen ? "Wabe gelöst!" : "Gestochen!", w / 2, ky + 46);

    ctx.font = `500 14px ${SCHRIFT}`;
    ctx.fillStyle = TEXT_BLASS;
    const groesse = this.modus === "tag" ? "mittel" : this.modus;
    const best = this.stat.bestzeit[groesse];
    let zeile = gewonnen
      ? `in ${zeitText(this.uhr)}${this.neuerRekord ? " – neue Bestzeit!" : best !== undefined ? ` · Bestzeit ${zeitText(best)}` : ""}`
      : "Diese Wabe war eine Wespe. Raten war nicht nötig.";
    if (gewonnen && p.tipps === 0) zeile += " · ohne Tipp";
    ctx.fillText(zeile, w / 2, ky + 84);

    const bw = (kw - 48 - 10) / 2;
    const by = ky + kh - 66;
    const naechster: Modus = this.modus === "tag" ? "mittel" : this.modus;
    if (gewonnen) {
      this.knopf({ x: kx + 24, y: by, w: bw, h: 40, text: "Andere Größe", aktion: () => this.neueWabe(this.modus === "gross" ? "klein" : this.modus === "klein" ? "mittel" : "gross") });
      this.knopf({ x: kx + 24 + bw + 10, y: by, w: bw, h: 40, text: "Neue Wabe", primaer: true, aktion: () => this.neueWabe(naechster) });
    } else {
      this.knopf({ x: kx + 24, y: by, w: bw, h: 40, text: "Nochmal", aktion: () => this.neueWabe(this.modus, true) });
      this.knopf({ x: kx + 24 + bw + 10, y: by, w: bw, h: 40, text: "Neue Wabe", primaer: true, aktion: () => this.neueWabe(naechster) });
    }
    ctx.globalAlpha = 1;
  }
}
