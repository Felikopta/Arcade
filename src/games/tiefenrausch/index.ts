/**
 * Tiefenrausch: ein Raycaster in der Tiefsee, Licht ist die Ressource.
 *
 * Testlevel (Vertical Slice). Die Regeln stehen in simulation.ts, das Bild in
 * bild.ts - hier geht es um Eingabe, Anzeigen und den Ablauf eines Tauchgangs.
 */

import { fitCanvas, type Game } from "../../shell/loop";
import { Input, type Action } from "../../shell/input";
import { Bild, SPALTEN } from "./bild";
import { KORALLENLABYRINTH, ZONEN, istWand, zoneVon } from "./karte";
import { Tauchgang, type Eingabe, type Ereignis } from "./simulation";
import { stickWerte } from "./steuerung";
import { Ton } from "./ton";

const TUERKIS = "#29e0c8";
const LIMETTE = "#b6ff6e";
const PINK = "#ff5fa2";
const NACHT = "#06243a";
const TEXT = "#e6fbf7";
const BLASS = "#8fbcc4";
const SCHRIFT = "Inter, system-ui, 'Segoe UI', sans-serif";
const TITEL = "Fraunces, Georgia, serif";

const TASTEN: Record<string, Action> = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  KeyQ: "b", // seitwaerts links
  KeyE: "c", // seitwaerts rechts
  Space: "a", // Kegel umschalten
  Enter: "a",
  Escape: "pause",
  KeyP: "pause",
};

const STICK_RADIUS = 52;
const BISS_S = 1.9;

type Zustand = "start" | "tauchen" | "pause" | "erwischt" | "geschafft";

interface Rechteck {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Finger {
  rolle: "stick" | "blick";
  startX: number;
  startY: number;
  x: number;
  y: number;
  bewegt: boolean;
}

export default class Tiefenrausch implements Game {
  private ctx!: CanvasRenderingContext2D;
  private input!: Input;
  private readonly ton = new Ton();
  private readonly karte = KORALLENLABYRINTH;
  private bild!: Bild;
  private tauchgang = new Tauchgang(this.karte);

  private zustand: Zustand = "start";
  private zeit = 0;
  /** Zeit seit dem letzten Zustandswechsel */
  private seit = 0;
  private bobPhase = 0;
  private bobStaerke = 0;
  private gefahr = 0;
  private gefahrSeite = 0;
  private zone = -1;
  private meldung = { text: "", farbe: TEXT, bis: 0 };
  private readonly gesagt = new Set<string>();

  private breite = 0;
  private hoehe = 0;
  private sicht: Rechteck = { x: 0, y: 0, w: 1, h: 1 };
  private touch = false;
  private readonly finger = new Map<number, Finger>();
  /** Drehung aus Wischen oder Maus, wird im naechsten Schritt verbraucht */
  private wischen = 0;
  private kegelGedrueckt = false;
  private readonly weg: Array<() => void> = [];
  private wenigBewegung = false;

  init(ctx: CanvasRenderingContext2D): void {
    this.ctx = ctx;
    this.input = new Input(ctx.canvas, TASTEN);
    this.bild = new Bild(this.karte);
    this.wenigBewegung = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    ctx.canvas.style.touchAction = "none";
    this.layout();

    const an = (ziel: EventTarget, typ: string, f: (e: Event) => void) => {
      ziel.addEventListener(typ, f);
      this.weg.push(() => ziel.removeEventListener(typ, f));
    };
    an(ctx.canvas, "pointerdown", (e) => this.zeigerAb(e as PointerEvent));
    an(ctx.canvas, "pointermove", (e) => this.zeigerZug(e as PointerEvent));
    an(ctx.canvas, "pointerup", (e) => this.zeigerAuf(e as PointerEvent));
    an(ctx.canvas, "pointercancel", (e) => this.finger.delete((e as PointerEvent).pointerId));
    an(window, "blur", () => {
      this.finger.clear();
      if (this.zustand === "tauchen") this.wechsle("pause");
    });
    an(window, "keydown", (e) => {
      const k = e as KeyboardEvent;
      this.ton.wecken();
      if (k.repeat) return;
      if (k.code === "KeyM") this.ton.schalteStumm();
      if (k.code === "KeyR" && this.zustand !== "start") this.neu();
    });
    // Nur beim Entwickeln: damit Tests im Browser den Bot ans Steuer lassen koennen.
    if (import.meta.env.DEV) (window as unknown as { tiefenrausch: unknown }).tiefenrausch = this;
  }

  dispose(): void {
    for (const f of this.weg) f();
    this.input.dispose();
    this.ton.dispose();
  }

  // --------------------------------------------------------------- Ablauf

  private wechsle(z: Zustand): void {
    this.zustand = z;
    this.seit = 0;
  }

  private neu(): void {
    this.tauchgang = new Tauchgang(this.karte);
    this.zone = -1;
    this.gefahr = 0;
    this.meldung.bis = 0;
    this.finger.clear();
    this.wechsle("tauchen");
  }

  update(dt: number): void {
    this.zeit += dt;
    this.seit += dt;
    const los = this.input.wasPressed("a");

    if (this.input.wasPressed("pause")) {
      if (this.zustand === "tauchen") this.wechsle("pause");
      else if (this.zustand === "pause") this.wechsle("tauchen");
    }

    if (this.zustand === "tauchen") {
      this.verarbeite(this.tauchgang.schritt(dt, this.leseEingabe(dt, los)));
    } else if (this.zustand === "erwischt") {
      if (this.seit > BISS_S) this.neu();
    } else if (los) {
      this.weiter();
    }
    this.kegelGedrueckt = false;
    this.wischen = 0;
    this.input.endOfStep();
  }

  /** Leertaste oder Tippen auf einem der Zwischenbilder. */
  private weiter(): void {
    if (this.zustand === "start") this.neu();
    else if (this.zustand === "pause") this.wechsle("tauchen");
    else if (this.zustand === "geschafft" && this.seit > 0.8) this.neu();
  }

  private leseEingabe(dt: number, los: boolean): Eingabe {
    const achse = this.input.axis();
    const e: Eingabe = {
      vor: -achse.y,
      seit: (this.input.isDown("c") ? 1 : 0) - (this.input.isDown("b") ? 1 : 0),
      dreh: achse.x,
      kegelWechsel: los || this.kegelGedrueckt,
    };
    for (const f of this.finger.values()) {
      if (f.rolle !== "stick") continue;
      const s = stickWerte(f.x - f.startX, f.y - f.startY, STICK_RADIUS);
      e.vor -= s.y;
      // Quadratisch: kleine Korrekturen bleiben fein, voller Ausschlag dreht schnell.
      e.dreh += s.x * Math.abs(s.x);
    }
    // Wischen dreht direkt, ohne Traegheit
    this.tauchgang.winkel += this.wischen;
    e.vor = Math.max(-1, Math.min(1, e.vor));
    e.dreh = Math.max(-1, Math.min(1, e.dreh));

    const t = this.tauchgang;
    const tempo = Math.hypot(t.vx, t.vy) / 2;
    this.bobPhase += dt * (1.1 + tempo * 3.4);
    this.bobStaerke += (0.35 + tempo * 0.65 - this.bobStaerke) * Math.min(1, dt * 3);
    const g = t.gefahr();
    this.gefahr += (g.staerke - this.gefahr) * Math.min(1, dt * 3);
    this.gefahrSeite += (g.seite - this.gefahrSeite) * Math.min(1, dt * 5);
    this.ton.stimmung(g, tempo * 2);
    return e;
  }

  private verarbeite(ereignisse: Ereignis[]): void {
    const t = this.tauchgang;
    this.ton.spiele(ereignisse);
    for (const e of ereignisse) {
      if (e === "schatz") this.sage(`Perle ${t.schaetzeGefunden} von ${this.karte.schaetze.length}`, TUERKIS, 2);
      else if (e === "akku") this.sage("Akku geladen", LIMETTE, 2);
      else if (e === "leer") this.sage("Akku leer. Folge den Quallen und dem Plankton!", PINK, 5);
      else if (e === "witterung") this.sageEinmal("witterung", "Etwas hat dich gewittert. Leuchte es an, dann kommt es nicht näher.", PINK, 6);
      else if (e === "geblendet") this.sageEinmal("geblendet", "Geblendet! Es flieht für ein paar Sekunden.", LIMETTE, 4);
      else if (e === "erwischt") this.wechsle("erwischt");
      else if (e === "geschafft") this.wechsle("geschafft");
    }
    if (t.akku > 0 && t.akku < 0.25 && t.breit) {
      this.sageEinmal("sparen", `Akku knapp: Der schmale Kegel spart Strom (${this.touch ? "Lampen-Knopf" : "Leertaste"}).`, LIMETTE, 5);
    }
    const zone = zoneVon(this.karte, t.x);
    if (zone !== this.zone) {
      // Eine Warnung nicht mit dem Zonennamen ueberschreiben
      if (this.zeit > this.meldung.bis) this.sage(ZONEN[zone]!, TEXT, 2.5);
      this.zone = zone;
    }
  }

  private sage(text: string, farbe: string, sekunden: number): void {
    this.meldung = { text, farbe, bis: this.zeit + sekunden };
  }

  private sageEinmal(id: string, text: string, farbe: string, sekunden: number): void {
    if (this.gesagt.has(id)) return;
    this.gesagt.add(id);
    this.sage(text, farbe, sekunden);
  }

  // --------------------------------------------------------- Finger, Maus

  private zeigerAb(e: PointerEvent): void {
    this.touch = e.pointerType !== "mouse";
    this.ton.wecken();
    const { x, y } = this.ort(e);
    if (trifft(this.tonKnopf(), x, y)) return this.ton.schalteStumm();
    if (this.zustand !== "tauchen") return this.weiter();
    if (trifft(this.pauseKnopf(), x, y)) return this.wechsle("pause");
    if (this.touch && trifft(this.lampenKnopf(), x, y)) {
      this.kegelGedrueckt = true;
      return;
    }
    const rolle = this.touch && x < this.breite / 2 ? "stick" : "blick";
    this.finger.set(e.pointerId, { rolle, startX: x, startY: y, x, y, bewegt: false });
  }

  private zeigerZug(e: PointerEvent): void {
    const f = this.finger.get(e.pointerId);
    if (!f) return;
    const { x, y } = this.ort(e);
    if (Math.hypot(x - f.startX, y - f.startY) > 6) f.bewegt = true;
    if (f.rolle === "blick" && f.bewegt) this.wischen += (x - f.x) * 0.0065;
    f.x = x;
    f.y = y;
  }

  private zeigerAuf(e: PointerEvent): void {
    const f = this.finger.get(e.pointerId);
    this.finger.delete(e.pointerId);
    // Ein Klick ohne Ziehen schaltet den Kegel um.
    if (f?.rolle === "blick" && !f.bewegt && this.zustand === "tauchen") this.kegelGedrueckt = true;
  }

  private ort(e: PointerEvent) {
    const r = this.ctx.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  // -------------------------------------------------------------- Layout

  private layout(): void {
    const g = fitCanvas(this.ctx.canvas, this.ctx);
    this.breite = g.width;
    this.hoehe = g.height;
    // Hochkant bleibt unten Platz fuer die Daumen, sonst fuellt das Bild alles.
    const hochkant = g.height > g.width * 1.15;
    this.sicht = { x: 0, y: 0, w: g.width, h: hochkant ? Math.min(g.height - 190, g.width * 1.25) : g.height };
    this.bild.groesse(Math.max(120, Math.min(400, Math.round((SPALTEN * this.sicht.h) / this.sicht.w))));
  }

  private pauseKnopf(): Rechteck {
    return { x: 12, y: 12, w: 40, h: 40 };
  }

  private tonKnopf(): Rechteck {
    return { x: 60, y: 12, w: 40, h: 40 };
  }

  private lampenKnopf(): Rechteck {
    const r = 88;
    return { x: this.breite - r - 22, y: this.hoehe - r - 34, w: r, h: r };
  }

  // ------------------------------------------------------------- Zeichnen

  render(): void {
    this.layout();
    const c = this.ctx;
    const t = this.tauchgang;
    c.fillStyle = "#041826";
    c.fillRect(0, 0, this.breite, this.hoehe);

    this.zeichneSicht(c, t);
    if (this.zustand === "tauchen" || this.zustand === "pause" || this.zustand === "erwischt") {
      this.zeichneGefahr(c);
      this.zeichneAnzeigen(c, t);
      this.zeichneKarte(c, t);
      this.zeichneMeldung(c);
    }
    if (this.touch && this.zustand === "tauchen") this.zeichneTouch(c);
    this.zeichneKnoepfe(c);

    if (this.zustand === "start") this.zeichneStart(c);
    else if (this.zustand === "pause") this.zeichnePause(c);
    else if (this.zustand === "geschafft") this.zeichneEnde(c, t);
  }

  private zeichneSicht(c: CanvasRenderingContext2D, t: Tauchgang): void {
    const s = this.sicht;
    const ruhig = this.wenigBewegung ? 0 : 1;
    const bob = Math.sin(this.bobPhase) * this.bobStaerke * this.bild.zeilen * 0.022 * ruhig;
    this.bild.zeichne(t, this.zeit, bob);

    c.save();
    c.beginPath();
    c.rect(s.x, s.y, s.w, s.h);
    c.clip();
    c.translate(s.x + s.w / 2, s.y + s.h / 2);
    // Das Boot legt sich leicht in die Kurve.
    c.rotate((t.drehung * 0.014 + Math.sin(this.bobPhase * 0.5) * 0.006) * ruhig);
    if (this.zustand === "erwischt") {
      const ruck = Math.max(0, 1 - this.seit * 2) * 14 * ruhig;
      c.translate(Math.sin(this.zeit * 70) * ruck, Math.cos(this.zeit * 57) * ruck);
    }
    const f = 1.06;
    const w = s.w * f;
    const h = s.h * f;
    c.imageSmoothingEnabled = false;
    c.drawImage(this.bild.canvas, -w / 2, -h / 2, w, h);
    // Bloom: dasselbe Bild winzig verkleinert und weich darueber addiert.
    const klein = this.bloom();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.38;
    c.drawImage(klein, -w / 2, -h / 2, w, h);
    c.restore();

    if (this.zustand === "erwischt") this.zeichneBiss(c);
    // Bullauge: die Ecken laufen dunkel zu.
    const v = c.createRadialGradient(s.x + s.w / 2, s.y + s.h / 2, Math.min(s.w, s.h) * 0.45, s.x + s.w / 2, s.y + s.h / 2, Math.hypot(s.w, s.h) * 0.56);
    v.addColorStop(0, "rgba(2,12,20,0)");
    v.addColorStop(1, "rgba(2,12,20,.8)");
    c.fillStyle = v;
    c.fillRect(s.x, s.y, s.w, s.h);
  }

  private readonly bloomCanvas = document.createElement("canvas");

  private bloom(): HTMLCanvasElement {
    const k = this.bloomCanvas;
    const h = Math.max(1, Math.round(this.bild.zeilen / 8));
    if (k.width !== SPALTEN / 8 || k.height !== h) {
      k.width = SPALTEN / 8;
      k.height = h;
    }
    const kc = k.getContext("2d")!;
    kc.imageSmoothingEnabled = true;
    kc.imageSmoothingQuality = "high";
    kc.drawImage(this.bild.canvas, 0, 0, k.width, k.height);
    return k;
  }

  /** Zwei Zahnreihen schnappen zu, dann wird es dunkel. */
  private zeichneBiss(c: CanvasRenderingContext2D): void {
    const s = this.sicht;
    const zu = Math.min(1, this.seit / 0.28);
    const weit = s.h * 0.47 * zu * zu;
    const n = 9;
    c.save();
    c.beginPath();
    c.rect(s.x, s.y, s.w, s.h);
    c.clip();
    for (const oben of [true, false]) {
      const kante = oben ? s.y + weit - s.h * 0.1 : s.y + s.h - weit + s.h * 0.1;
      const ri = oben ? 1 : -1;
      c.fillStyle = "#14060d";
      c.fillRect(s.x, oben ? s.y : kante, s.w, oben ? Math.max(0, kante - s.y) : s.h);
      c.fillStyle = "#dfe9d8";
      for (let i = 0; i < n; i++) {
        const b = s.w / n;
        const x = s.x + (i + (oben ? 0 : 0.5)) * b - (oben ? 0 : b / 2) * 0.5;
        const lang = s.h * (0.14 + ((i * 7) % 4) * 0.025);
        c.beginPath();
        c.moveTo(x + b * 0.12, kante - ri);
        c.lineTo(x + b * 0.88, kante - ri);
        c.lineTo(x + b * 0.5, kante + ri * lang);
        c.fill();
      }
    }
    const dunkel = Math.max(0, Math.min(1, (this.seit - 0.35) / 0.4));
    c.fillStyle = `rgba(4,18,30,${dunkel * 0.97})`;
    c.fillRect(s.x, s.y, s.w, s.h);
    if (dunkel > 0) {
      c.globalAlpha = dunkel;
      text(c, "Erwischt!", s.x + s.w / 2, s.y + s.h / 2 - 8, `600 ${Math.min(46, s.w / 9)}px ${TITEL}`, PINK, "center");
      text(c, "Du tauchst noch einmal von vorne.", s.x + s.w / 2, s.y + s.h / 2 + 26, `500 15px ${SCHRIFT}`, TEXT, "center");
    }
    c.restore();
  }

  /** Pinker Schimmer auf der Seite, von der ein Fisch kommt - auch ohne Ton lesbar. */
  private zeichneGefahr(c: CanvasRenderingContext2D): void {
    const s = this.sicht;
    if (this.gefahr < 0.12) return;
    const schlag = 0.65 + 0.35 * Math.sin(this.zeit * (3 + this.gefahr * 7));
    const a = this.gefahr * 0.42 * schlag;
    const breit = s.w * 0.16;
    for (const seite of [-1, 1]) {
      const staerke = a * Math.max(0.15, Math.min(1, 0.5 + seite * this.gefahrSeite * 0.8));
      const rand = seite < 0 ? s.x : s.x + s.w;
      const g = c.createLinearGradient(rand, 0, rand - seite * breit, 0);
      g.addColorStop(0, `rgba(255,95,162,${staerke})`);
      g.addColorStop(1, "rgba(255,95,162,0)");
      c.fillStyle = g;
      c.fillRect(seite < 0 ? s.x : s.x + s.w - breit, s.y, breit, s.h);
    }
  }

  /** Unten: Akku und Kegel, Perlen, Zeit. */
  private zeichneAnzeigen(c: CanvasRenderingContext2D, t: Tauchgang): void {
    const s = this.sicht;
    const w = Math.min(s.w - 24, 430);
    const h = 54;
    const x = s.x + (s.w - w) / 2;
    const y = s.y + s.h - h - 12;
    kasten(c, x, y, w, h);

    const knapp = t.akku < 0.25;
    const farbe = knapp ? PINK : LIMETTE;
    const teile = 14;
    const balken = w * 0.5;
    const tb = balken / teile;
    for (let i = 0; i < teile; i++) {
      const voll = t.akku * teile > i;
      const blinkt = knapp && Math.sin(this.zeit * 8) < -0.2;
      c.fillStyle = voll && !blinkt ? farbe : "rgba(143,188,196,.18)";
      c.fillRect(x + 14 + i * tb, y + 12, tb - 2.5, 13);
    }
    text(c, `${Math.ceil(t.akku * 100)} %`, x + 14, y + 43, `600 13px ${SCHRIFT}`, knapp ? PINK : TEXT, "left");
    const kegel = t.akku === 0 ? "Licht aus" : t.breit ? "breiter Kegel" : "schmaler Kegel";
    text(c, kegel, x + 14 + balken - 3, y + 43, `500 12px ${SCHRIFT}`, BLASS, "right");

    const rx = x + balken + 34;
    const n = this.karte.schaetze.length;
    const platz = (x + w - 14 - rx) / n;
    for (let i = 0; i < n; i++) {
      c.beginPath();
      c.arc(rx + platz * (i + 0.5), y + 18.5, Math.min(6.5, platz * 0.36), 0, Math.PI * 2);
      c.fillStyle = i < t.schaetzeGefunden ? "#dffff8" : "rgba(143,188,196,.18)";
      c.fill();
    }
    text(c, "Perlen", rx, y + 43, `500 12px ${SCHRIFT}`, BLASS, "left");
    text(c, uhr(t.zeit), x + w - 14, y + 43, `600 13px ${SCHRIFT}`, TEXT, "right");
  }

  private zeichneKarte(c: CanvasRenderingContext2D, t: Tauchgang): void {
    const k = this.karte;
    const z = Math.max(4, Math.min(7, Math.floor(this.sicht.w / 110)));
    const w = k.breite * z;
    const h = k.hoehe * z;
    const x = this.sicht.x + this.sicht.w - w - 20;
    const y = this.sicht.y + 20;
    kasten(c, x - 8, y - 8, w + 16, h + 16);

    for (let cy = 0; cy < k.hoehe; cy++) {
      for (let cx = 0; cx < k.breite; cx++) {
        if (!t.gesehen(cx, cy)) continue;
        c.fillStyle = istWand(k, cx, cy) ? "#2c8d97" : "rgba(11,77,107,.75)";
        c.fillRect(x + cx * z, y + cy * z, z, z);
      }
    }
    const punkt = (p: { x: number; y: number }, r: number, farbe: string) => {
      if (!t.gesehen(Math.floor(p.x), Math.floor(p.y))) return;
      c.fillStyle = farbe;
      c.beginPath();
      c.arc(x + p.x * z, y + p.y * z, r, 0, Math.PI * 2);
      c.fill();
    };
    for (const q of k.quallen) punkt(q, z * 0.3, TUERKIS);
    for (const l of k.landmarks) {
      if (!t.gesehen(Math.floor(l.x), Math.floor(l.y))) continue;
      c.fillStyle = TEXT;
      c.save();
      c.translate(x + l.x * z, y + l.y * z);
      c.rotate(Math.PI / 4);
      c.fillRect(-z * 0.45, -z * 0.45, z * 0.9, z * 0.9);
      c.restore();
    }
    for (const f of t.funde) if (f.da) punkt(f, z * 0.38, f.art === "akku" ? LIMETTE : "#dffff8");
    if (k.ausgang && t.gesehen(Math.floor(k.ausgang.x), Math.floor(k.ausgang.y))) {
      c.fillStyle = LIMETTE;
      c.fillRect(x + (k.ausgang.x - 0.5) * z, y + (k.ausgang.y - 0.5) * z, z, z);
    }

    // Boot mit Lichtkegel
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.translate(x + t.x * z, y + t.y * z);
    c.rotate(t.winkel);
    if (t.akku > 0) {
      const { halb } = t.kegel;
      c.fillStyle = "rgba(41,224,200,.28)";
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, z * (t.breit ? 3 : 4.5), -halb, halb);
      c.fill();
    }
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.moveTo(z * 0.95, 0);
    c.lineTo(-z * 0.65, z * 0.65);
    c.lineTo(-z * 0.65, -z * 0.65);
    c.fill();
    c.restore();
  }

  private zeichneMeldung(c: CanvasRenderingContext2D): void {
    const rest = this.meldung.bis - this.zeit;
    if (rest <= 0 || this.zustand === "erwischt") return;
    const s = this.sicht;
    c.save();
    c.globalAlpha = Math.min(1, rest * 2);
    c.font = `600 15px ${SCHRIFT}`;
    const zeilen = umbruch(c, this.meldung.text, Math.min(s.w - 72, 440));
    const w = Math.max(...zeilen.map((z) => c.measureText(z).width)) + 32;
    const h = zeilen.length * 21 + 15;
    const y = s.y + s.h - 80 - h;
    kasten(c, s.x + (s.w - w) / 2, y, w, h);
    zeilen.forEach((z, i) => text(c, z, s.x + s.w / 2, y + 23 + i * 21, `600 15px ${SCHRIFT}`, this.meldung.farbe, "center"));
    c.restore();
  }

  private zeichneKnoepfe(c: CanvasRenderingContext2D): void {
    if (this.zustand === "tauchen") {
      const p = this.pauseKnopf();
      kasten(c, p.x, p.y, p.w, p.h);
      c.fillStyle = TEXT;
      c.fillRect(p.x + 14, p.y + 13, 4, 14);
      c.fillRect(p.x + 22, p.y + 13, 4, 14);
    }
    const t = this.tonKnopf();
    kasten(c, t.x, t.y, t.w, t.h);
    c.fillStyle = TEXT;
    c.beginPath();
    c.moveTo(t.x + 11, t.y + 16);
    c.lineTo(t.x + 15, t.y + 16);
    c.lineTo(t.x + 21, t.y + 11);
    c.lineTo(t.x + 21, t.y + 29);
    c.lineTo(t.x + 15, t.y + 24);
    c.lineTo(t.x + 11, t.y + 24);
    c.fill();
    c.strokeStyle = this.ton.stumm ? PINK : TEXT;
    c.lineWidth = 2;
    c.beginPath();
    if (this.ton.stumm) {
      c.moveTo(t.x + 25, t.y + 16);
      c.lineTo(t.x + 32, t.y + 24);
      c.moveTo(t.x + 32, t.y + 16);
      c.lineTo(t.x + 25, t.y + 24);
    } else {
      c.arc(t.x + 21, t.y + 20, 6, -0.8, 0.8);
      c.moveTo(t.x + 21 + 10 * Math.cos(0.8), t.y + 20 - 10 * Math.sin(0.8));
      c.arc(t.x + 21, t.y + 20, 10, -0.8, 0.8);
    }
    c.stroke();
  }

  private zeichneTouch(c: CanvasRenderingContext2D): void {
    const stick = [...this.finger.values()].find((f) => f.rolle === "stick");
    const x = stick?.startX ?? 92;
    const y = stick?.startY ?? this.hoehe - 92;
    c.save();
    c.globalAlpha = stick ? 0.9 : 0.5;
    c.strokeStyle = TUERKIS;
    c.lineWidth = 2;
    c.fillStyle = "rgba(6,36,58,.5)";
    c.beginPath();
    c.arc(x, y, STICK_RADIUS, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    const dx = stick ? stick.x - x : 0;
    const dy = stick ? stick.y - y : 0;
    const k = Math.min(1, STICK_RADIUS / Math.max(1, Math.hypot(dx, dy)));
    c.fillStyle = TUERKIS;
    c.beginPath();
    c.arc(x + dx * k, y + dy * k, 21, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // Lampen-Knopf: zeigt den Kegel, den man gerade hat
    const l = this.lampenKnopf();
    const mx = l.x + l.w / 2;
    const my = l.y + l.h / 2;
    const breit = this.tauchgang.breit;
    c.fillStyle = "rgba(6,36,58,.7)";
    c.strokeStyle = LIMETTE;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(mx, my, l.w / 2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(182,255,110,.85)";
    c.beginPath();
    c.moveTo(mx, my + 17);
    c.arc(mx, my + 17, 42, -Math.PI / 2 - (breit ? 0.62 : 0.2), -Math.PI / 2 + (breit ? 0.62 : 0.2));
    c.fill();
    text(c, breit ? "breit" : "schmal", mx, my + 33, `600 12px ${SCHRIFT}`, TEXT, "center");
  }

  // ------------------------------------------------------- Zwischenbilder

  /** Karte in der Mitte: Titel, Zeilen, Aufforderung. Skaliert auf kleine Fenster. */
  private zeichneTafel(c: CanvasRenderingContext2D, titel: string, farbe: string, zeilen: string[], los: string): void {
    c.fillStyle = "rgba(3,16,27,.55)";
    c.fillRect(0, 0, this.breite, this.hoehe);
    const w = 460;
    c.font = `500 16px ${SCHRIFT}`;
    const umbrochen = zeilen.flatMap((z) => (z ? umbruch(c, z, w - 64) : [""]));
    const h = 168 + umbrochen.length * 25;
    const k = Math.min(1, (this.breite - 24) / w, (this.hoehe - 24) / h);
    c.save();
    c.translate(this.breite / 2, this.hoehe / 2);
    c.scale(k, k);
    kasten(c, -w / 2, -h / 2, w, h, 0.9);
    text(c, titel, 0, -h / 2 + 62, `600 42px ${TITEL}`, farbe, "center");
    umbrochen.forEach((z, i) => text(c, z, 0, -h / 2 + 102 + i * 25, `500 16px ${SCHRIFT}`, TEXT, "center"));
    c.fillStyle = LIMETTE;
    c.beginPath();
    c.roundRect(-125, h / 2 - 66, 250, 44, 22);
    c.fill();
    text(c, los, 0, h / 2 - 38, `700 16px ${SCHRIFT}`, NACHT, "center");
    c.restore();
  }

  private steuerungsText(): string[] {
    return this.touch
      ? ["Linker Daumen: fahren und drehen", "Rechts wischen: umsehen", "Lampen-Knopf: Kegel breit oder schmal"]
      : ["W A S D oder Pfeile: fahren und drehen", "Q und E: seitwärts · Maus ziehen: umsehen", "Leertaste: Kegel breit oder schmal", "P: Pause · M: Ton · R: neu starten"];
  }

  private zeichneStart(c: CanvasRenderingContext2D): void {
    this.zeichneTafel(
      c,
      "Tiefenrausch",
      TUERKIS,
      [
        "Finde das grün leuchtende Tor und sammle unterwegs Perlen. Dein Licht kostet Akku: Breit siehst du mehr, schmal hält es länger.",
        "",
        "Anglerfische kommen nur näher, solange dein Licht nicht auf sie fällt.",
        "",
        ...this.steuerungsText(),
      ],
      "Abtauchen",
    );
  }

  private zeichnePause(c: CanvasRenderingContext2D): void {
    this.zeichneTafel(c, "Pause", TUERKIS, this.steuerungsText(), "Weiter");
  }

  private zeichneEnde(c: CanvasRenderingContext2D, t: Tauchgang): void {
    const n = this.karte.schaetze.length;
    this.zeichneTafel(
      c,
      "Aufgetaucht!",
      LIMETTE,
      [
        `Zeit: ${uhr(t.zeit)}`,
        `Akku übrig: ${Math.ceil(t.akku * 100)} %`,
        `Perlen: ${t.schaetzeGefunden} von ${n}`,
        "",
        t.schaetzeGefunden === n ? "Alle Perlen gefunden!" : "Da unten liegen noch Perlen.",
      ],
      "Noch einmal",
    );
  }
}

// ------------------------------------------------------------ Zeichenhilfen

function trifft(r: Rechteck, x: number, y: number): boolean {
  return x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
}

function uhr(s: number): string {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

function text(c: CanvasRenderingContext2D, t: string, x: number, y: number, schrift: string, farbe: string, wo: CanvasTextAlign): void {
  c.font = schrift;
  c.fillStyle = farbe;
  c.textAlign = wo;
  c.textBaseline = "alphabetic";
  c.fillText(t, x, y);
}

function kasten(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a = 0.72): void {
  c.fillStyle = `rgba(6,36,58,${a})`;
  c.strokeStyle = "rgba(41,224,200,.32)";
  c.lineWidth = 1;
  c.beginPath();
  c.roundRect(x, y, w, h, 12);
  c.fill();
  c.stroke();
}

function umbruch(c: CanvasRenderingContext2D, t: string, breite: number): string[] {
  const zeilen: string[] = [];
  let zeile = "";
  for (const wort of t.split(" ")) {
    const neu = zeile ? `${zeile} ${wort}` : wort;
    if (zeile && c.measureText(neu).width > breite) {
      zeilen.push(zeile);
      zeile = wort;
    } else zeile = neu;
  }
  zeilen.push(zeile);
  return zeilen;
}
