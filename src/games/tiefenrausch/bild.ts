/**
 * Der Renderer: ein Strahl pro Spalte, alles direkt in einen Pixelpuffer.
 *
 * Ablauf pro Bild: Waende (fuellt nebenbei den Z-Buffer), Boden und Decke,
 * dann die Sprites von hinten nach vorne, zuletzt die Schwebeteilchen.
 * Licht pro Pixel = Scheinwerfer (lightAt) + Schein der Quallen + ein Rest.
 */

import { istWand, zoneVon, type Karte, type Punkt } from "./karte";
import { lightAt } from "./licht";
import { HALB_FOV, type Tauchgang } from "./simulation";
import { baueSprites, type Sprite, type Sprites } from "./sprites";
import { castRay, siehtMan } from "./strahl";
import { T, baueTexturen, type Texturen } from "./texturen";

export const SPALTEN = 320;
const TAN = Math.tan(HALB_FOV);
/** Abstand der Bildebene in Pixeln */
const PROJ = SPALTEN / 2 / TAN;

/** Schein der Leuchtwesen: so viele Messpunkte pro Zelle und Achse */
const SCHEIN = 8;
/** Der Winkel zur Lampenmitte wird in so feinen Stufen nachgeschlagen */
const WINKEL_STUFEN = 256;
const MAX_WINKEL = 1.2;
const DIST_STUFEN = 512;
const MAX_DIST = 32;

const LAMPE = [1.4, 1.46, 1.36] as const;
const REST = [0.05, 0.1, 0.12] as const;
/** Fog: tiefes Blau, im Lichtkegel tuerkis aufgehellt */
const TIEFE = [3, 20, 33] as const;
const DUNST = [14, 104, 112] as const;
const FOG = 0.17;

/** Weiche Obergrenze: Viel Licht ueberstrahlt die Farben nicht, es saettigt nur langsam. */
function mild(l: number): number {
  return l < 0.6 ? l : 0.6 + (l - 0.6) / (1 + (l - 0.6) * 1.5);
}

const TEILCHEN = 150;
const WUERFEL = 5;

interface Ding extends Punkt {
  sprite: Sprite;
  /** Hoehe in Zellen */
  gross: number;
  /** Mitte ueber (+) oder unter (-) Augenhoehe, in Zellen */
  hoch: number;
  spiegeln?: boolean;
  glut?: number;
}

export class Bild {
  readonly canvas = document.createElement("canvas");
  zeilen = 0;

  private readonly c = this.canvas.getContext("2d")!;
  private bild!: ImageData;
  private px!: Uint8ClampedArray;
  /** Winkel jedes Pixels zur Lampenmitte, als Index in winkelLicht */
  private winkelIndex!: Uint8Array;

  private readonly tex: Texturen = baueTexturen();
  private readonly sprites: Sprites = baueSprites();
  private readonly tiefe = new Float32Array(SPALTEN);
  private readonly wandOben = new Int16Array(SPALTEN);
  private readonly wandUnten = new Int16Array(SPALTEN);
  private readonly winkelLicht = new Float32Array(WINKEL_STUFEN);
  private readonly distLicht = new Float32Array(DIST_STUFEN);
  private readonly fog = new Float32Array(DIST_STUFEN);
  private readonly karte: Karte;
  private readonly schein: Float32Array;
  private readonly teilchen: Float32Array;

  constructor(karte: Karte) {
    this.karte = karte;
    this.schein = berechneSchein(karte);
    for (let i = 0; i < DIST_STUFEN; i++) this.fog[i] = Math.exp(-(i / DIST_STUFEN) * MAX_DIST * FOG);
    this.teilchen = Float32Array.from({ length: TEILCHEN * 3 }, () => Math.random() * WUERFEL);
  }

  groesse(zeilen: number): void {
    if (zeilen === this.zeilen) return;
    this.zeilen = zeilen;
    this.canvas.width = SPALTEN;
    this.canvas.height = zeilen;
    this.bild = this.c.createImageData(SPALTEN, zeilen);
    this.px = this.bild.data;
    for (let i = 3; i < this.px.length; i += 4) this.px[i] = 255;
    this.winkelIndex = new Uint8Array(SPALTEN * zeilen);
    for (let y = 0; y < zeilen; y++) {
      for (let x = 0; x < SPALTEN; x++) {
        const w = Math.atan(Math.hypot(x + 0.5 - SPALTEN / 2, y + 0.5 - zeilen / 2) / PROJ);
        this.winkelIndex[y * SPALTEN + x] = Math.min(WINKEL_STUFEN - 1, (w / MAX_WINKEL) * WINKEL_STUFEN);
      }
    }
  }

  /** `bob`: Head Bob in Zeilen */
  zeichne(t: Tauchgang, zeit: number, bob: number): void {
    // lightAt ist ein Produkt aus Akku, Abstand und Winkel - also zwei kleine
    // Tabellen pro Bild statt eines Aufrufs pro Pixel.
    const kegel = t.kegel;
    for (let i = 0; i < WINKEL_STUFEN; i++) {
      this.winkelLicht[i] = lightAt(0, (i / WINKEL_STUFEN) * MAX_WINKEL, t.akku, kegel);
    }
    for (let i = 0; i < DIST_STUFEN; i++) this.distLicht[i] = lightAt((i / DIST_STUFEN) * MAX_DIST, 0, 1, kegel);

    const cos = Math.cos(t.winkel);
    const sin = Math.sin(t.winkel);
    const horizont = this.zeilen / 2 + bob;
    const puls = 0.85 + Math.sin(zeit * 1.7) * 0.15;

    this.waende(t, cos, sin, horizont, puls, zeit);
    this.bodenUndDecke(t, cos, sin, horizont, puls, zeit);
    for (const d of this.dinge(t, zeit, cos, sin)) this.sprite(d, t, cos, sin, horizont, puls);
    this.schwebeteilchen(t, cos, sin, horizont, zeit);
    this.c.putImageData(this.bild, 0, 0);
  }

  // ---------------------------------------------------------------- Waende

  private waende(t: Tauchgang, cos: number, sin: number, horizont: number, puls: number, zeit: number): void {
    const { px, zeilen } = this;
    const dir = { x: 0, y: 0 };
    for (let x = 0; x < SPALTEN; x++) {
      const k = ((2 * (x + 0.5)) / SPALTEN - 1) * TAN;
      dir.x = cos - sin * k;
      dir.y = sin + cos * k;
      const treffer = castRay(this.karte, t, dir);
      const abstand = Math.max(0.05, treffer.abstand);
      this.tiefe[x] = abstand;

      const hoch = PROJ / abstand;
      const oben = horizont - hoch / 2;
      const von = Math.max(0, Math.ceil(oben));
      const bis = Math.min(zeilen, Math.ceil(oben + hoch));
      this.wandOben[x] = von;
      this.wandUnten[x] = bis;

      const a = this.karte.ausgang;
      const istAusgang = a !== null && Math.floor(a.x) === treffer.zelleX && Math.floor(a.y) === treffer.zelleY;
      const tex = istAusgang ? this.tex.ausgang : this.tex.waende[zoneVon(this.karte, treffer.zelleX)]!;
      const glut = tex.glut;
      const u = Math.min(T - 1, Math.floor(treffer.wandU * T));

      const echt = abstand * Math.hypot(1, k);
      const di = Math.min(DIST_STUFEN - 1, (echt / MAX_DIST) * DIST_STUFEN) | 0;
      const klar = this.fog[di]!;
      const lampe = this.distLicht[di]! * (treffer.seite === "x" ? 1 : 0.78);
      // Schein der Quallen knapp vor der Wand ablesen
      const s = this.scheinIndex(t.x + dir.x * (abstand - 0.07), t.y + dir.y * (abstand - 0.07));
      const sr = REST[0] + this.schein[s]! * puls;
      const sg = REST[1] + this.schein[s + 1]! * puls;
      const sb = REST[2] + this.schein[s + 2]! * puls;
      const vProZeile = T / hoch;

      for (let y = von; y < bis; y++) {
        const v = Math.min(T - 1, ((y - oben) * vProZeile) | 0);
        const ti = (v * T + u) * 3;
        const wl = this.winkelLicht[this.winkelIndex[y * SPALTEN + x]!]!;
        const l = lampe * wl;
        const p = (y * SPALTEN + x) * 4;
        const trueb = (1 - klar) * wl * 0.55;
        const kl = klar;
        const dr = TIEFE[0] * (1 - kl) + DUNST[0] * trueb;
        const dg = TIEFE[1] * (1 - kl) + DUNST[1] * trueb;
        const db = TIEFE[2] * (1 - kl) + DUNST[2] * trueb;
        let eigen = 0;
        // Helle Wellen steigen im Tor nach oben
        if (glut) eigen = (glut[v * T + u]! / 255) * (0.72 + 0.22 * Math.sin(v * 0.4 + zeit * 4));
        px[p] = tex.rgb[ti]! * (mild(sr + LAMPE[0] * l) * kl + eigen * 0.9) + dr;
        px[p + 1] = tex.rgb[ti + 1]! * (mild(sg + LAMPE[1] * l) * kl + eigen * 0.9) + dg;
        px[p + 2] = tex.rgb[ti + 2]! * (mild(sb + LAMPE[2] * l) * kl + eigen * 0.9) + db;
      }
    }
  }

  // ------------------------------------------------------- Boden und Decke

  private bodenUndDecke(t: Tauchgang, cos: number, sin: number, horizont: number, puls: number, zeit: number): void {
    const { px, zeilen, wandOben, wandUnten, schein } = this;
    const sand = this.tex.sand.rgb;
    const decke = this.tex.decke.rgb;
    const netz = this.tex.kaustik;
    const drift = zeit * 5;

    for (let y = 0; y < zeilen; y++) {
      const unten = y + 0.5 > horizont;
      const tiefe = (0.5 * PROJ) / Math.max(0.5, Math.abs(y + 0.5 - horizont));
      if (tiefe > MAX_DIST) continue;
      const tex = unten ? sand : decke;
      for (let x = 0; x < SPALTEN; x++) {
        if (unten ? y < wandUnten[x]! : y >= wandOben[x]!) continue;
        const k = ((2 * (x + 0.5)) / SPALTEN - 1) * TAN;
        const wx = t.x + (cos - sin * k) * tiefe;
        const wy = t.y + (sin + cos * k) * tiefe;
        const di = Math.min(DIST_STUFEN - 1, ((tiefe * Math.sqrt(1 + k * k)) / MAX_DIST) * DIST_STUFEN) | 0;
        const kl = this.fog[di]!;
        const wl = this.winkelLicht[this.winkelIndex[y * SPALTEN + x]!]!;
        const l = this.distLicht[di]! * wl;

        const tu = (wx * T) & (T - 1);
        const tv = (wy * T) & (T - 1);
        const ti = (tv * T + tu) * 3;
        const s = this.scheinIndex(wx, wy);
        let netzLicht = 1;
        if (unten) {
          const n = netz[(((wy * 40 + drift) & (T - 1)) * T) + ((wx * 40 + drift * 0.6) & (T - 1))]!;
          netzLicht = 0.85 + n * 0.55;
        }
        const trueb = (1 - kl) * wl * 0.55;
        const p = (y * SPALTEN + x) * 4;
        px[p] = tex[ti]! * mild(REST[0] + schein[s]! * puls + LAMPE[0] * l) * netzLicht * kl + TIEFE[0] * (1 - kl) + DUNST[0] * trueb;
        px[p + 1] = tex[ti + 1]! * mild(REST[1] + schein[s + 1]! * puls + LAMPE[1] * l) * netzLicht * kl + TIEFE[1] * (1 - kl) + DUNST[1] * trueb;
        px[p + 2] = tex[ti + 2]! * mild(REST[2] + schein[s + 2]! * puls + LAMPE[2] * l) * netzLicht * kl + TIEFE[2] * (1 - kl) + DUNST[2] * trueb;
      }
    }
  }

  // --------------------------------------------------------------- Sprites

  private dinge(t: Tauchgang, zeit: number, cos: number, sin: number): Ding[] {
    const s = this.sprites;
    const k = this.karte;
    const liste: Ding[] = [];
    k.quallen.forEach((q, i) => {
      const takt = zeit * 1.1 + i * 1.9;
      liste.push({
        x: q.x + Math.sin(zeit * 0.3 + i) * 0.12,
        y: q.y + Math.cos(zeit * 0.24 + i * 2) * 0.12,
        sprite: s.qualle[Math.sin(takt) > 0.2 ? 1 : 0],
        gross: 0.58,
        hoch: 0.12 + Math.sin(takt) * 0.05,
      });
    });
    k.plankton.forEach((p, i) => {
      liste.push({ ...p, sprite: s.plankton, gross: 0.8, hoch: Math.sin(zeit * 0.5 + i) * 0.05, glut: 0.75 + Math.sin(zeit * 2 + i * 3) * 0.25 });
    });
    for (const l of k.landmarks) liste.push({ ...l, sprite: s.landmarks[l.zone]!, gross: 0.98, hoch: -0.01 });
    t.funde.forEach((f, i) => {
      if (!f.da) return;
      liste.push({
        x: f.x,
        y: f.y,
        sprite: s[f.art],
        gross: 0.36,
        hoch: -0.24 + Math.sin(zeit * 1.6 + i) * 0.03,
        glut: 0.8 + Math.sin(zeit * 3 + i) * 0.2,
      });
    });
    for (const f of t.fische) {
      const weit = Math.hypot(f.x - t.x, f.y - t.y);
      const schnappt = f.jagt && !f.beleuchtet && weit < 2.5 ? 5 : 1.6;
      const flieht = f.geblendet > 0;
      liste.push({
        x: f.x,
        y: f.y,
        sprite: flieht ? s.flucht : s.angler[Math.sin(zeit * schnappt * 2) > 0 ? 1 : 0],
        gross: 0.78,
        hoch: Math.sin(zeit * 1.3 + f.heimat.x) * 0.04,
        // Auf der Flucht nach links oder rechts schauen, je nach Ziel
        spiegeln: flieht && -(f.ziel.x - f.x) * sin + (f.ziel.y - f.y) * cos > 0,
      });
    }
    const vorn = (d: Punkt) => (d.x - t.x) * cos + (d.y - t.y) * sin;
    return liste.filter((d) => vorn(d) > 0.12).sort((a, b) => vorn(b) - vorn(a));
  }

  private sprite(d: Ding, t: Tauchgang, cos: number, sin: number, horizont: number, puls: number): void {
    const { px, zeilen, tiefe } = this;
    const dx = d.x - t.x;
    const dy = d.y - t.y;
    const weit = dx * cos + dy * sin;
    const quer = -dx * sin + dy * cos;
    const h = (PROJ / weit) * d.gross;
    const b = (h * d.sprite.b) / d.sprite.h;
    const links = SPALTEN / 2 + (quer / weit) * PROJ - b / 2;
    const oben = horizont - (d.hoch * PROJ) / weit - h / 2;
    const x0 = Math.max(0, Math.ceil(links));
    const x1 = Math.min(SPALTEN, Math.ceil(links + b));
    const y0 = Math.max(0, Math.ceil(oben));
    const y1 = Math.min(zeilen, Math.ceil(oben + h));
    if (x0 >= x1 || y0 >= y1) return;

    const di = Math.min(DIST_STUFEN - 1, (Math.hypot(dx, dy) / MAX_DIST) * DIST_STUFEN) | 0;
    const kl = this.fog[di]!;
    // Eigenes Licht dringt weiter durchs Wasser als reflektiertes.
    // Leuchtwesen direkt vor der Scheibe blenden aus, sonst fuellen sie das ganze Bild.
    const nah = Math.max(0, Math.min(1, (weit - 0.25) / 0.45));
    const glutKlar = Math.sqrt(kl) * (d.glut ?? 1) * nah;
    const lampe = this.distLicht[di]!;
    const s = this.scheinIndex(d.x, d.y);
    const sr = REST[0] + this.schein[s]! * puls;
    const sg = REST[1] + this.schein[s + 1]! * puls;
    const sb = REST[2] + this.schein[s + 2]! * puls;
    const { farbe, glut, b: tb, h: th } = d.sprite;

    for (let x = x0; x < x1; x++) {
      if (weit >= tiefe[x]!) continue;
      let u = Math.min(tb - 1, (((x - links) / b) * tb) | 0);
      if (d.spiegeln) u = tb - 1 - u;
      for (let y = y0; y < y1; y++) {
        const v = Math.min(th - 1, (((y - oben) / h) * th) | 0);
        const i = (v * tb + u) * 4;
        const af = farbe[i + 3]! / 255;
        const ag = (glut[i + 3]! / 255) * glutKlar;
        if (af === 0 && ag === 0) continue;
        const p = (y * SPALTEN + x) * 4;
        if (af > 0) {
          const wl = this.winkelLicht[this.winkelIndex[y * SPALTEN + x]!]!;
          const l = lampe * wl;
          const trueb = (1 - kl) * wl * 0.55;
          px[p] = px[p]! * (1 - af) + af * (farbe[i]! * mild(sr + LAMPE[0] * l) * kl + TIEFE[0] * (1 - kl) + DUNST[0] * trueb);
          px[p + 1] = px[p + 1]! * (1 - af) + af * (farbe[i + 1]! * mild(sg + LAMPE[1] * l) * kl + TIEFE[1] * (1 - kl) + DUNST[1] * trueb);
          px[p + 2] = px[p + 2]! * (1 - af) + af * (farbe[i + 2]! * mild(sb + LAMPE[2] * l) * kl + TIEFE[2] * (1 - kl) + DUNST[2] * trueb);
        }
        if (ag > 0) {
          px[p] = px[p]! + glut[i]! * ag;
          px[p + 1] = px[p + 1]! + glut[i + 1]! * ag;
          px[p + 2] = px[p + 2]! + glut[i + 2]! * ag;
        }
      }
    }
  }

  // ------------------------------------------------------- Schwebeteilchen

  /** Ein Wuerfel voller Teilchen, der sich mit dem Boot mitbewegt und nahtlos wiederholt. */
  private schwebeteilchen(t: Tauchgang, cos: number, sin: number, horizont: number, zeit: number): void {
    const { px, zeilen, teilchen } = this;
    const umlauf = (v: number) => (((v % WUERFEL) + WUERFEL) % WUERFEL) - WUERFEL / 2;
    for (let i = 0; i < TEILCHEN; i++) {
      const dx = umlauf(teilchen[i * 3]! + Math.sin(zeit * 0.3 + i) * 0.1 - t.x);
      const dy = umlauf(teilchen[i * 3 + 1]! + Math.cos(zeit * 0.26 + i) * 0.1 - t.y);
      const z = ((teilchen[i * 3 + 2]! + zeit * 0.02 * (1 + (i % 3))) % 1) - 0.5;
      const weit = dx * cos + dy * sin;
      if (weit < 0.2) continue;
      const x = (SPALTEN / 2 + ((-dx * sin + dy * cos) / weit) * PROJ) | 0;
      const y = (horizont - (z / weit) * PROJ) | 0;
      if (x < 0 || y < 0 || x >= SPALTEN - 1 || y >= zeilen - 1 || weit >= this.tiefe[x]!) continue;
      const di = Math.min(DIST_STUFEN - 1, (weit / MAX_DIST) * DIST_STUFEN) | 0;
      const l = this.distLicht[di]! * this.winkelLicht[this.winkelIndex[y * SPALTEN + x]!]!;
      // Jedes fuenfte ist Plankton und glimmt auch im Dunkeln.
      const eigen = i % 5 === 0 ? 0.45 + Math.sin(zeit * 2 + i) * 0.25 : 0.03;
      const hell = (l * 0.6 + eigen) * 150;
      const gross = weit < 0.8 ? 2 : 1;
      for (let oy = 0; oy < gross; oy++) {
        for (let ox = 0; ox < gross; ox++) {
          const p = ((y + oy) * SPALTEN + x + ox) * 4;
          px[p] = px[p]! + hell * 0.55;
          px[p + 1] = px[p + 1]! + hell;
          px[p + 2] = px[p + 2]! + hell * 0.92;
        }
      }
    }
  }

  private scheinIndex(x: number, y: number): number {
    const b = this.karte.breite * SCHEIN;
    const sx = Math.max(0, Math.min(b - 1, (x * SCHEIN) | 0));
    const sy = Math.max(0, Math.min(this.karte.hoehe * SCHEIN - 1, (y * SCHEIN) | 0));
    return (sy * b + sx) * 3;
  }
}

/** Wie weit der Schein von Quallen, Plankton, Landmarks und Ausgang reicht - einmal pro Level. */
function berechneSchein(karte: Karte): Float32Array {
  const b = karte.breite * SCHEIN;
  const h = karte.hoehe * SCHEIN;
  const feld = new Float32Array(b * h * 3);
  const quellen: { p: Punkt; rgb: readonly [number, number, number]; weit: number }[] = [
    ...karte.quallen.map((p) => ({ p, rgb: [0.1, 0.75, 0.68] as const, weit: 2.8 })),
    ...karte.plankton.map((p) => ({ p, rgb: [0.1, 0.4, 0.3] as const, weit: 1.7 })),
    ...karte.landmarks.map((p) => ({ p, rgb: [0.2, 0.55, 0.42] as const, weit: 4 })),
  ];
  const a = karte.ausgang;
  if (a) {
    // Der Ausgang sitzt in der Wand: die Quelle gehoert ins Wasser davor.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (!istWand(karte, Math.floor(a.x + dx), Math.floor(a.y + dy))) {
        quellen.push({ p: { x: a.x + dx * 0.6, y: a.y + dy * 0.6 }, rgb: [0.45, 0.75, 0.25], weit: 4 });
      }
    }
  }
  for (const { p, rgb, weit } of quellen) {
    for (let sy = Math.max(0, Math.floor((p.y - weit) * SCHEIN)); sy < Math.min(h, (p.y + weit) * SCHEIN); sy++) {
      for (let sx = Math.max(0, Math.floor((p.x - weit) * SCHEIN)); sx < Math.min(b, (p.x + weit) * SCHEIN); sx++) {
        const hier = { x: (sx + 0.5) / SCHEIN, y: (sy + 0.5) / SCHEIN };
        const d = Math.hypot(hier.x - p.x, hier.y - p.y) / weit;
        if (d >= 1 || istWand(karte, Math.floor(hier.x), Math.floor(hier.y)) || !siehtMan(karte, p, hier)) continue;
        const s = (1 - d) ** 2;
        const i = (sy * b + sx) * 3;
        feld[i] = feld[i]! + rgb[0] * s;
        feld[i + 1] = feld[i + 1]! + rgb[1] * s;
        feld[i + 2] = feld[i + 2]! + rgb[2] * s;
      }
    }
  }
  return feld;
}
