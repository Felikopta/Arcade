/**
 * Der Tauchgang ohne Bild und Ton: Tauchboot, Akku, Anglerfische, Fundstuecke.
 * Laeuft im festen Zeitschritt der Shell und ist komplett testbar.
 */

import { istFrei, wegfeld, type Karte, type Punkt } from "./karte";
import { lightAt, mischeKegel, type Kegel } from "./licht";
import { castRay, siehtMan } from "./strahl";

export interface Eingabe {
  /** -1 (zurueck) bis 1 (vor) */
  vor: number;
  /** -1 (links) bis 1 (rechts) */
  seit: number;
  /** Drehung: -1 (links) bis 1 (rechts) */
  dreh: number;
  kegelWechsel: boolean;
}

export type Ereignis = "schatz" | "akku" | "kegel" | "leer" | "geblendet" | "witterung" | "erwischt" | "geschafft";

export interface Fisch extends Punkt {
  heimat: Punkt;
  /** Schritte zur Heimatzelle, fuer den Rueckweg */
  heimweg: Int16Array;
  jagt: boolean;
  beleuchtet: boolean;
  /** wie lange er schon im Licht steht, in Sekunden */
  imLicht: number;
  /** so lange flieht er noch und beisst nicht */
  geblendet: number;
  /** Mitte der Zelle, zu der er gerade schwimmt */
  ziel: Punkt;
}

export interface Fund extends Punkt {
  art: "schatz" | "akku";
  da: boolean;
}

/** halber Blickwinkel: FOV 70 Grad */
export const HALB_FOV = (35 * Math.PI) / 180;

const TEMPO = 2;
const TEMPO_ZURUECK = 1.4;
const DREHTEMPO = 2.3;
/** Wasserwiderstand: so schnell folgt das Boot der Eingabe */
const TRAEGHEIT = 4;
const RADIUS = 0.24;

const FISCH_TEMPO = 1.3;
const FISCH_FLUCHT = 2.6;
const FISCH_RADIUS = 0.2;
const WITTERT_AB = 9;
const VERLIERT_AB = 14;
const BLENDEN_NACH = 1.1;
const BLENDEN_DAUER = 5;
const BISS = 0.5;
/** ab dieser Helligkeit traut sich ein Fisch nicht weiter */
export const LICHT_SCHWELLE = 0.06;

/** so weit haelt das Licht des Tors die Fische ab */
const TORLICHT = 2.6;

const AKKUZELLE = 0.35;
const GREIFEN = 0.5;

export class Tauchgang {
  readonly karte: Karte;
  x: number;
  y: number;
  winkel: number;
  vx = 0;
  vy = 0;
  drehung = 0;

  akku = 1;
  breit = true;
  /** 0 = schmal, 1 = breit; laeuft dem Schalter weich nach */
  oeffnung = 1;
  zeit = 0;
  zustand: "tauchen" | "erwischt" | "geschafft" = "tauchen";
  schaetzeGefunden = 0;

  readonly fische: Fisch[];
  readonly funde: Fund[];
  /** der Fisch, der zugebissen hat */
  taeter: Fisch | null = null;

  private readonly weg: Int16Array;
  private wegZelle = -1;
  private readonly entdeckt: Uint8Array;
  private seitSicht = Infinity;

  constructor(karte: Karte) {
    this.karte = karte;
    this.x = karte.start.x;
    this.y = karte.start.y;
    this.winkel = freieRichtung(karte);
    this.weg = new Int16Array(karte.breite * karte.hoehe);
    this.entdeckt = new Uint8Array(karte.breite * karte.hoehe);
    this.fische = karte.fische.map((f) => ({
      x: f.x,
      y: f.y,
      heimat: f,
      heimweg: wegfeld(karte, Math.floor(f.x), Math.floor(f.y)),
      jagt: false,
      beleuchtet: false,
      imLicht: 0,
      geblendet: 0,
      ziel: { ...f },
    }));
    this.funde = [
      ...karte.schaetze.map((p) => ({ ...p, art: "schatz" as const, da: true })),
      ...karte.akkus.map((p) => ({ ...p, art: "akku" as const, da: true })),
    ];
    this.aktualisiereWeg();
  }

  get kegel(): Kegel {
    return mischeKegel(this.oeffnung);
  }

  schritt(dt: number, e: Eingabe): Ereignis[] {
    if (this.zustand !== "tauchen") return [];
    const ereignisse: Ereignis[] = [];
    this.zeit += dt;

    if (e.kegelWechsel) {
      this.breit = !this.breit;
      ereignisse.push("kegel");
    }
    this.oeffnung += ((this.breit ? 1 : 0) - this.oeffnung) * Math.min(1, dt * 9);

    if (this.akku > 0) {
      this.akku = Math.max(0, this.akku - this.kegel.verbrauch * dt);
      if (this.akku === 0) ereignisse.push("leer");
    }

    this.bewege(dt, e);
    this.aktualisiereWeg();
    this.sammle(ereignisse);
    for (const f of this.fische) this.bewegeFisch(f, dt, ereignisse);

    this.seitSicht += dt;
    if (this.seitSicht > 0.1) {
      this.seitSicht = 0;
      this.schaueUm();
    }
    return ereignisse;
  }

  /** Helligkeit des Scheinwerfers an einem Punkt, Waende inbegriffen. */
  lichtAuf(p: Punkt, radius = 0): number {
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const weit = Math.hypot(dx, dy);
    // Ein Ding mit Radius ist schon beleuchtet, wenn das Licht seinen Rand streift.
    const winkel = Math.max(0, Math.abs(normWinkel(Math.atan2(dy, dx) - this.winkel)) - Math.atan2(radius, weit));
    const hell = lightAt(weit, winkel, this.akku, this.kegel);
    return hell > 0 && siehtMan(this.karte, this, p) ? hell : 0;
  }

  /** Wie nah ist der naechste jagende Fisch (0..1), und von welcher Seite (-1..1)? */
  gefahr(): { staerke: number; seite: number } {
    let staerke = 0;
    let seite = 0;
    for (const f of this.fische) {
      if (!f.jagt || f.geblendet > 0) continue;
      const schritte = this.schritteZu(f);
      if (schritte < 0) continue;
      const s = Math.max(0, 1 - schritte / (WITTERT_AB + 2));
      if (s <= staerke) continue;
      staerke = s;
      seite = Math.sin(normWinkel(Math.atan2(f.y - this.y, f.x - this.x) - this.winkel));
    }
    return { staerke, seite };
  }

  gesehen(x: number, y: number): boolean {
    return this.entdeckt[y * this.karte.breite + x] === 1;
  }

  // ------------------------------------------------------------- Tauchboot

  private bewege(dt: number, e: Eingabe): void {
    this.drehung += (e.dreh * DREHTEMPO - this.drehung) * Math.min(1, dt * 10);
    this.winkel = normWinkel(this.winkel + this.drehung * dt);

    const laenge = Math.max(1, Math.hypot(e.vor, e.seit));
    const vor = (e.vor / laenge) * (e.vor < 0 ? TEMPO_ZURUECK : TEMPO);
    const seit = (e.seit / laenge) * TEMPO_ZURUECK;
    const c = Math.cos(this.winkel);
    const s = Math.sin(this.winkel);
    const zieh = Math.min(1, dt * TRAEGHEIT);
    this.vx += (c * vor - s * seit - this.vx) * zieh;
    this.vy += (s * vor + c * seit - this.vy) * zieh;

    const vorherX = this.x;
    const vorherY = this.y;
    gleite(this.karte, this, this.vx * dt, this.vy * dt, RADIUS);
    // An der Wand ist der Schwung weg, sonst klebt man beim Losfahren.
    if (this.x === vorherX) this.vx = 0;
    if (this.y === vorherY) this.vy = 0;
  }

  private sammle(ereignisse: Ereignis[]): void {
    for (const f of this.funde) {
      if (!f.da || Math.hypot(f.x - this.x, f.y - this.y) > GREIFEN) continue;
      f.da = false;
      ereignisse.push(f.art);
      if (f.art === "akku") this.akku = Math.min(1, this.akku + AKKUZELLE);
      else this.schaetzeGefunden++;
    }
    const a = this.karte.ausgang;
    // Der Ausgang sitzt in der Wand: ihn beruehren genuegt.
    if (a && Math.max(Math.abs(a.x - this.x), Math.abs(a.y - this.y)) < 0.5 + RADIUS + 0.06 && this.vorDemTor(a)) {
      this.zustand = "geschafft";
      ereignisse.push("geschafft");
    }
  }

  /** Auf einer Achse genau davor, nicht ueber Eck. */
  private vorDemTor(a: Punkt): boolean {
    return Math.floor(a.x) === Math.floor(this.x) || Math.floor(a.y) === Math.floor(this.y);
  }

  // ----------------------------------------------------------- Anglerfische

  private bewegeFisch(f: Fisch, dt: number, ereignisse: Ereignis[]): void {
    if (this.zustand !== "tauchen") return;
    const schritte = this.schritteZu(f);
    if (!f.jagt && schritte >= 0 && schritte <= WITTERT_AB) {
      f.jagt = true;
      ereignisse.push("witterung");
    } else if (f.jagt && (schritte < 0 || schritte > VERLIERT_AB)) {
      f.jagt = false;
    }

    f.beleuchtet = this.lichtAuf(f, FISCH_RADIUS) > LICHT_SCHWELLE || this.imTorlicht(f);
    if (f.geblendet > 0) {
      f.geblendet = Math.max(0, f.geblendet - dt);
      this.schwimmeNach(f, this.weg, 1, FISCH_FLUCHT * dt);
      return;
    }
    if (f.beleuchtet) {
      f.imLicht += dt;
      if (f.imLicht > BLENDEN_NACH) {
        f.imLicht = 0;
        f.geblendet = BLENDEN_DAUER;
        ereignisse.push("geblendet");
      }
      return;
    }
    f.imLicht = Math.max(0, f.imLicht - dt);

    if (!f.jagt) {
      this.schwimmeNach(f, f.heimweg, -1, FISCH_TEMPO * 0.6 * dt);
      return;
    }
    const weit = Math.hypot(this.x - f.x, this.y - f.y);
    if (weit < BISS) {
      this.zustand = "erwischt";
      this.taeter = f;
      ereignisse.push("erwischt");
      return;
    }
    if (weit < 3 && siehtMan(this.karte, f, this)) {
      const s = (FISCH_TEMPO * dt) / weit;
      gleite(this.karte, f, (this.x - f.x) * s, (this.y - f.y) * s, FISCH_RADIUS);
      f.ziel = mitte(f);
    } else {
      this.schwimmeNach(f, this.weg, -1, FISCH_TEMPO * dt);
    }
  }

  /** Auch das Tor ist Licht: Niemand wird auf den letzten Metern vor dem Ausgang gebissen. */
  private imTorlicht(f: Fisch): boolean {
    const a = this.karte.ausgang;
    if (!a || Math.hypot(a.x - f.x, a.y - f.y) > TORLICHT) return false;
    const t = castRay(this.karte, f, { x: a.x - f.x, y: a.y - f.y });
    return t.zelleX === Math.floor(a.x) && t.zelleY === Math.floor(a.y);
  }

  /** Von Zellmitte zu Zellmitte, bergab (-1) oder bergauf (+1) im Wegfeld. */
  private schwimmeNach(f: Fisch, feld: Int16Array, richtung: 1 | -1, strecke: number): void {
    if (Math.hypot(f.ziel.x - f.x, f.ziel.y - f.y) < 0.02) {
      const cx = Math.floor(f.x);
      const cy = Math.floor(f.y);
      let bester = feld[cy * this.karte.breite + cx]!;
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as const) {
        if (!istFrei(this.karte, nx, ny)) continue;
        const wert = feld[ny * this.karte.breite + nx]!;
        if ((wert - bester) * richtung > 0) {
          bester = wert;
          f.ziel = { x: nx + 0.5, y: ny + 0.5 };
        }
      }
    }
    const dx = f.ziel.x - f.x;
    const dy = f.ziel.y - f.y;
    const weit = Math.hypot(dx, dy);
    if (weit === 0) return;
    const s = Math.min(1, strecke / weit);
    f.x += dx * s;
    f.y += dy * s;
  }

  private schritteZu(p: Punkt): number {
    return this.weg[Math.floor(p.y) * this.karte.breite + Math.floor(p.x)]!;
  }

  private aktualisiereWeg(): void {
    const zelle = Math.floor(this.y) * this.karte.breite + Math.floor(this.x);
    if (zelle === this.wegZelle) return;
    this.wegZelle = zelle;
    wegfeld(this.karte, Math.floor(this.x), Math.floor(this.y), this.weg);
  }

  // ------------------------------------------------------------ Fog of War

  private schaueUm(): void {
    const STRAHLEN = 24;
    for (let i = 0; i <= STRAHLEN; i++) {
      const w = this.winkel - HALB_FOV + (2 * HALB_FOV * i) / STRAHLEN;
      const dir = { x: Math.cos(w), y: Math.sin(w) };
      const t = castRay(this.karte, this, dir);
      // Ohne Licht sieht man nur, was direkt vor der Scheibe ist.
      const sicht = Math.max(1.6, lightAt(0, w - this.winkel, this.akku, this.kegel) * this.kegel.reichweite * 0.8);
      for (let d = 0; d < Math.min(sicht, t.abstand); d += 0.4) this.merke(this.x + dir.x * d, this.y + dir.y * d);
      if (t.abstand <= sicht) this.merke(t.zelleX, t.zelleY);
    }
  }

  private merke(x: number, y: number): void {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    if (cx < 0 || cy < 0 || cx >= this.karte.breite || cy >= this.karte.hoehe) return;
    this.entdeckt[cy * this.karte.breite + cx] = 1;
  }
}

/** Auf -PI..PI bringen. */
export function normWinkel(w: number): number {
  return Math.atan2(Math.sin(w), Math.cos(w));
}

function mitte(p: Punkt): Punkt {
  return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
}

/** Beim Start in einen offenen Gang schauen, nicht gegen die Wand. */
function freieRichtung(karte: Karte): number {
  let bester = 0;
  let weiteste = -1;
  for (let i = 0; i < 4; i++) {
    const w = (i * Math.PI) / 2;
    const weit = castRay(karte, karte.start, { x: Math.round(Math.cos(w)), y: Math.round(Math.sin(w)) }).abstand;
    if (weit > weiteste) {
      weiteste = weit;
      bester = w;
    }
  }
  return bester;
}

/** Bewegt achsenweise, damit man an Waenden entlanggleitet statt haengenzubleiben. */
function gleite(karte: Karte, p: Punkt, dx: number, dy: number, r: number): void {
  if (frei(karte, p.x + dx, p.y, r)) p.x += dx;
  if (frei(karte, p.x, p.y + dy, r)) p.y += dy;
}

function frei(karte: Karte, x: number, y: number, r: number): boolean {
  for (const ex of [x - r, x + r]) {
    for (const ey of [y - r, y + r]) if (!istFrei(karte, Math.floor(ex), Math.floor(ey))) return false;
  }
  return true;
}

