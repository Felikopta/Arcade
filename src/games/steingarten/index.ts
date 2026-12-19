/**
 * Steingarten: ein Sudoku pro Tag, und jeder gelöste Tag lässt einen Zen-Garten wachsen.
 *
 * Die Regeln stecken in raster/loeser/erzeuger/partie, Serie und Harken in
 * serie.ts, der Garten in garten.ts und bild.ts (alles ohne Oberfläche, getestet).
 * Hier geht es um Zeichnen, Eingabe, Speicher und den Sieg-Moment.
 *
 * Steuerung:
 *  - Klick / Tippen: Feld wählen, dann eine Zahl aus der Leiste oder per Tastatur.
 *  - Tasten: 1-9 setzen, Pfeile bewegen, N = Notizen, Entf / Rücktaste / 0 = radieren,
 *    G = Garten, Esc = zurück.
 */

import { fitCanvas, type Game } from "../../shell/loop";
import { Store, submitScore } from "../../shell/save";
import { unlock } from "../../shell/achievements";
import { fenster, ORT, zeichneGarten, type Ausschnitt } from "./bild";
import { langesDatum, tagesSchluessel, WOCHENTAGE_KURZ, WOCHENTAGE_LANG, wochenTage, wochentag } from "./datum";
import { freiesRaetsel, FREIE_STUFEN, tagesRaetsel, type Raetsel } from "./erzeuger";
import { FARBEN, mische } from "./farben";
import { element, ELEMENTE, naechstesZiel, zielText, type ElementId } from "./garten";
import { Partie } from "./partie";
import { block, EINHEITEN, spalte, zeile } from "./raster";
import {
  anzeigeSerie, HARKE_ALLE, HARKEN_MAX, heuteGeloest, istFortschritt, loeseFrei, loeseTag,
  STANDARD_FORTSCHRITT, type Ergebnis, type Fortschritt,
} from "./serie";
import {
  breite, fuelleRunde, runde, symbol, text, umbruch, zeitText, type Symbol, type TextStil,
} from "./zeichnen";

const SPIEL_ID = "sudoku";

// ----------------------------------------------------------------- Speicher

interface LaufStand {
  werte: number[];
  notizen: number[];
  fehler: number;
  /** gespielte Zeit in ms */
  ms: number;
  fertig: boolean;
}

interface Laeufe {
  /** das Tagesrätsel von heute (ältere Tage werden überschrieben) */
  tag: (LaufStand & { schluessel: string }) | null;
  /** das angefangene freie Rätsel */
  frei: (LaufStand & { seed: number; stufe: number }) | null;
  letzteStufe: number;
}

const fortschrittSpeicher = new Store<Fortschritt>({
  key: "steingarten.fortschritt",
  version: 1,
  defaults: STANDARD_FORTSCHRITT,
  validate: istFortschritt,
});

const laufSpeicher = new Store<Laeufe>({
  key: "steingarten.laeufe",
  version: 1,
  defaults: { tag: null, frei: null, letzteStufe: 1 },
});

// ------------------------------------------------------------------ Typen

type Modus = "tag" | "frei";
type Ansicht = "spiel" | "garten";

interface Feld {
  x: number;
  y: number;
  w: number;
  h: number;
  aktion: () => void;
}

interface Knopf {
  text: string;
  aktion: () => void;
  symbol?: Symbol;
  aktiv?: boolean;
  primaer?: boolean;
}

interface Abbildung {
  ox: number;
  oy: number;
  s: number;
}

interface Sieg {
  /** Zeitpunkt (this.zeit), ab dem die Karte erscheint */
  seit: number;
  ergebnis: Ergebnis;
  modus: Modus;
  stufe: string;
  tagLabel: string;
  ms: number;
  fehler: number;
  /** das Rätsel war schon gelöst, die Karte zeigt nur den Stand */
  wiederholung: boolean;
  /** das Element, das vor den Augen entsteht */
  hero: ElementId | null;
  zu: boolean;
}

interface Welle {
  zellen: number[];
  von: number;
  t0: number;
}

const RILLE = 8;
const SETZ_MS = 240;

/** Je Element: wohin die Kamera im Sieg-Overlay schaut und wie nah. */
const KAMERA: Record<ElementId, { dy: number; zoom: number }> = {
  stein: { dy: -14, zoom: 3 },
  moos: { dy: -12, zoom: 3 },
  steingruppe: { dy: -22, zoom: 2.6 },
  laterne: { dy: -28, zoom: 2.7 },
  ahorn: { dy: -38, zoom: 2 },
  bambusbrunnen: { dy: -24, zoom: 2.7 },
  bruecke: { dy: -10, zoom: 2.5 },
  teepavillon: { dy: -28, zoom: 2.5 },
};

/** Wie lange der Aufbau dauert (ms), bevor das Licht angeht. */
const AUFBAU_MS: Record<ElementId, number> = {
  stein: 1300,
  moos: 1400,
  steingruppe: 1800,
  laterne: 2400,
  ahorn: 2200,
  bambusbrunnen: 2200,
  bruecke: 2100,
  teepavillon: 2400,
};

function zufallsSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}

function tageWort(n: number): string {
  return n === 1 ? "Tag" : "Tage";
}

function modusText(m: Modus): string {
  return m === "tag" ? "Tagesrätsel" : "Freies Spiel";
}

/** Höhe der Garten-Ansicht bei gegebener Breite, damit Maßstab und Mitte stimmen. */
function gartenHoehe(W: number): number {
  if (W >= 600) return 22 + 74 + Math.round((W - 48) * 0.5) + 12 + 92 + 12 + 124 + 12 + 76 + 22;
  return 14 + 62 + Math.round((W - 24) * 0.62) + 12 + 2 * 92 + 8 + 12 + 112 + 12 + 112 + 14;
}

export default class Steingarten implements Game {
  private ctx!: CanvasRenderingContext2D;
  private canvas!: HTMLCanvasElement;
  private readonly aufraeumen: Array<() => void> = [];

  // Spielstand
  private fortschritt: Fortschritt = fortschrittSpeicher.load();
  private modus: Modus = "tag";
  private freiStufe = 1;
  private tag = tagesSchluessel();
  private raetsel!: Raetsel;
  private partie!: Partie;
  private uhr = 0;
  private fertig = false;
  private fertigMs = 0;
  private sel = 0;
  private notizModus = false;
  private ansicht: Ansicht = "spiel";
  private sieg: Sieg | null = null;
  private ungesichert = 0;

  // Zeit und Bewegung
  private zeit = 0;
  private readonly ruhig = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly hlBereich = new Float32Array(81);
  private readonly hlGleich = new Float32Array(81);
  private readonly hlAuswahl = new Float32Array(81);
  private readonly setzSeit = new Float64Array(81).fill(-1e9);
  private readonly welle = new Float32Array(81);
  private wellen: Welle[] = [];
  private ringe: Array<{ i: number; t0: number }> = [];

  // Eingabe und Layout
  private felder: Feld[] = [];
  private zeiger = { x: -1e6, y: -1e6, da: false };
  private spielAbb: Abbildung = { ox: 0, oy: 0, s: 1 };
  private gartenAbb: Abbildung = { ox: 0, oy: 0, s: 1 };
  private karteAbb: Abbildung = { ox: 0, oy: 0, s: 1 };

  init(ctx: CanvasRenderingContext2D): void {
    this.ctx = ctx;
    this.canvas = ctx.canvas;
    this.canvas.style.touchAction = "none";
    this.freiStufe = laufSpeicher.load().letzteStufe;
    this.zuhoeren();
    this.starte("tag");
  }

  dispose(): void {
    this.sichere();
    for (const off of this.aufraeumen) off();
    this.aufraeumen.length = 0;
  }

  private get karteOffen(): boolean {
    return this.sieg !== null && !this.sieg.zu;
  }

  // ---------------------------------------------------------------- Partie

  /** Holt das Rätsel (heute oder frei) und stellt einen angefangenen Stand wieder her. */
  private starte(modus: Modus, neuFrei = false): void {
    if (this.partie) this.sichere();
    this.modus = modus;
    this.sieg = null;
    this.ansicht = "spiel";
    this.fortschritt = fortschrittSpeicher.load();
    const gespeichert = laufSpeicher.load();
    let stand: LaufStand | null = null;

    if (modus === "tag") {
      this.tag = tagesSchluessel();
      this.raetsel = tagesRaetsel(this.tag);
      if (gespeichert.tag?.schluessel === this.tag) stand = gespeichert.tag;
    } else {
      const frei = gespeichert.frei;
      if (!neuFrei && frei && !frei.fertig) {
        this.freiStufe = frei.stufe;
        this.raetsel = freiesRaetsel(frei.seed, frei.stufe);
        stand = frei;
      } else {
        this.raetsel = freiesRaetsel(zufallsSeed(), this.freiStufe);
      }
    }

    this.partie = new Partie(this.raetsel.raetsel, this.raetsel.loesung);
    this.uhr = 0;
    this.fertig = false;
    this.fertigMs = 0;
    if (stand) {
      this.partie.uebernimm(stand.werte, stand.notizen, stand.fehler);
      this.uhr = Number.isFinite(stand.ms) ? stand.ms : 0;
    }

    this.setzSeit.fill(-1e9);
    this.wellen = [];
    this.ringe = [];
    this.hlBereich.fill(0);
    this.hlGleich.fill(0);
    this.hlAuswahl.fill(0);
    this.sel = Math.max(0, this.partie.werte.findIndex((n, i) => n === 0 && !this.partie.vorgabe[i]));

    // Heute schon gelöst? Dann steht das fertige Brett da, mit der Karte vom Sieg.
    if (modus === "tag" && heuteGeloest(this.fortschritt, this.tag)) {
      this.partie.werte.splice(0, 81, ...this.raetsel.loesung);
      this.fertig = true;
      this.fertigMs = stand?.ms ?? 0;
      this.uhr = this.fertigMs;
      const ergebnis: Ergebnis = {
        fortschritt: this.fortschritt, serieVorher: this.fortschritt.serie, serieNachher: this.fortschritt.serie,
        harkenVerbraucht: 0, harkeNeu: false, serieGerissen: false, neu: [], schonGezaehlt: true,
      };
      this.sieg = this.neuerSieg(ergebnis, true);
    }
  }

  private sichere(): void {
    if (!this.partie) return;
    const stand: LaufStand = {
      werte: [...this.partie.werte],
      notizen: [...this.partie.notizen],
      fehler: this.partie.fehler,
      ms: Math.round(this.fertig ? this.fertigMs || this.uhr : this.uhr),
      fertig: this.fertig,
    };
    laufSpeicher.update((alt) => {
      const neu: Laeufe = { ...alt, letzteStufe: this.freiStufe };
      if (this.modus === "tag") neu.tag = { ...stand, schluessel: this.tag };
      else neu.frei = { ...stand, seed: this.raetsel.seed, stufe: this.freiStufe };
      return neu;
    });
    this.ungesichert = 0;
  }

  private setze(n: number): void {
    if (this.fertig) return;
    const i = this.sel;
    const ergebnis = this.partie.setze(i, n, this.notizModus);
    if (ergebnis === "nichts") return;
    if (ergebnis === "notiz") {
      this.sichere();
      return;
    }
    this.setzSeit[i] = this.zeit;
    if (ergebnis === "richtig") {
      this.ringe.push({ i, t0: this.zeit });
      for (const einheit of EINHEITEN) {
        if (einheit.includes(i) && einheit.every((k) => this.partie.richtig(k))) {
          this.wellen.push({ zellen: einheit, von: i, t0: this.zeit });
        }
      }
    } else {
      navigator.vibrate?.(18);
    }
    this.sichere();
    if (this.partie.geloest()) this.gewonnen();
  }

  private radiere(): void {
    if (this.fertig) return;
    if (this.partie.loesche(this.sel)) this.sichere();
  }

  private gewonnen(): void {
    this.fertig = true;
    this.fertigMs = this.uhr;
    const alt = fortschrittSpeicher.load();
    const ergebnis = this.modus === "tag" ? loeseTag(alt, this.tag) : loeseFrei(alt, tagesSchluessel());
    fortschrittSpeicher.save(ergebnis.fortschritt);
    this.fortschritt = ergebnis.fortschritt;
    submitScore(SPIEL_ID, ergebnis.fortschritt.gesamt);
    this.sichere();
    this.meldeErfolge(ergebnis);
    this.sieg = this.neuerSieg(ergebnis, false);
    navigator.vibrate?.([20, 60, 20]);
  }

  private neuerSieg(ergebnis: Ergebnis, wiederholung: boolean): Sieg {
    return {
      // Die letzte Zahl setzt sich noch, dann kommt die Karte.
      seit: this.zeit + (wiederholung ? 0 : 900),
      ergebnis,
      modus: this.modus,
      stufe: this.raetsel.stufe.name,
      tagLabel: this.modus === "tag" ? (WOCHENTAGE_LANG[wochentag(this.tag)] ?? "Heute") : "Freies Spiel",
      ms: this.fertigMs,
      fehler: this.partie.fehler,
      wiederholung,
      hero: wiederholung ? null : (ergebnis.neu[0] ?? null),
      zu: false,
    };
  }

  private meldeErfolge(e: Ergebnis): void {
    const f = e.fortschritt;
    unlock("sudoku.first");
    if (this.partie.fehler === 0) unlock("sudoku.flawless");
    if (this.raetsel.stufe.name === "Knifflig") unlock("sudoku.hard");
    if (this.modus === "tag") {
      if (f.serie >= 7) unlock("sudoku.week");
      if (f.serie >= 14) unlock("sudoku.lantern");
      if (f.serie >= 30) unlock("sudoku.maple");
      if (e.harkenVerbraucht > 0) unlock("sudoku.rake");
    }
    if (ELEMENTE.every((el) => f.garten.includes(el.id))) unlock("sudoku.garden");
  }

  // --------------------------------------------------------------- Eingabe

  private zuhoeren(): void {
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, typ: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(typ, fn as EventListener);
      this.aufraeumen.push(() => el.removeEventListener(typ, fn as EventListener));
    };
    const pos = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      const { ox, oy, s } = this.aktuelleAbbildung();
      return { x: (e.clientX - rect.left - ox) / s, y: (e.clientY - rect.top - oy) / s };
    };

    on(this.canvas, "contextmenu", (e) => e.preventDefault());
    on(this.canvas, "pointerdown", (e) => {
      e.preventDefault();
      const p = pos(e);
      this.zeiger = { x: p.x, y: p.y, da: e.pointerType === "mouse" };
      this.klick(p.x, p.y);
    });
    on(this.canvas, "pointermove", (e) => {
      const p = pos(e);
      this.zeiger = { x: p.x, y: p.y, da: e.pointerType === "mouse" };
    });
    on(this.canvas, "pointerleave", () => (this.zeiger = { x: -1e6, y: -1e6, da: false }));
    on(window, "keydown", (e) => this.taste(e));
  }

  private aktuelleAbbildung(): Abbildung {
    if (this.karteOffen) return this.karteAbb;
    return this.ansicht === "garten" ? this.gartenAbb : this.spielAbb;
  }

  private klick(x: number, y: number): void {
    for (let k = this.felder.length - 1; k >= 0; k--) {
      const f = this.felder[k]!;
      if (x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h) {
        f.aktion();
        return;
      }
    }
  }

  private taste(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.karteOffen) {
      if (e.key === "Escape") {
        this.sieg!.zu = true;
        e.preventDefault();
      }
      return;
    }
    if (e.key === "Escape") {
      if (this.ansicht === "garten") {
        this.ansicht = "spiel";
        e.preventDefault();
      }
      return;
    }
    if (e.code === "KeyG") {
      this.ansicht = this.ansicht === "garten" ? "spiel" : "garten";
      return;
    }
    if (this.ansicht !== "spiel") return;

    const nummer = e.code.startsWith("Numpad") ? e.code.slice(6) : "";
    const ziffer = /^[1-9]$/.test(e.key) ? Number(e.key) : /^[1-9]$/.test(nummer) ? Number(nummer) : 0;
    if (ziffer) {
      this.setze(ziffer);
      e.preventDefault();
    } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
      this.radiere();
      e.preventDefault();
    } else if (e.code === "KeyN") {
      this.notizModus = !this.notizModus;
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const dz = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      const ds = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      this.sel = ((zeile(this.sel) + dz + 9) % 9) * 9 + ((spalte(this.sel) + ds + 9) % 9);
    }
  }

  private wechsleModus(): void {
    this.starte(this.modus === "tag" ? "frei" : "tag");
  }

  private naechsteStufe(): void {
    this.freiStufe = (this.freiStufe + 1) % FREIE_STUFEN.length;
    this.starte("frei", true);
  }

  // ----------------------------------------------------------------- Logik

  update(dt: number): void {
    const ms = dt * 1000;
    this.zeit += ms;
    if (!this.fertig && this.ansicht === "spiel" && !this.karteOffen) {
      this.uhr += ms;
      this.ungesichert += ms;
      if (this.ungesichert > 8000) this.sichere();
    }

    // Hervorhebungen gleiten, statt zu springen
    const k = Math.min(1, dt * 14);
    const selWert = this.partie.werte[this.sel] ?? 0;
    for (let i = 0; i < 81; i++) {
      const bereich = i !== this.sel && (zeile(i) === zeile(this.sel) || spalte(i) === spalte(this.sel) || block(i) === block(this.sel));
      const gleich = selWert !== 0 && this.partie.werte[i] === selWert && i !== this.sel;
      this.hlBereich[i]! += ((bereich ? 1 : 0) - this.hlBereich[i]!) * k;
      this.hlGleich[i]! += ((gleich ? 1 : 0) - this.hlGleich[i]!) * k;
      this.hlAuswahl[i]! += ((i === this.sel ? 1 : 0) - this.hlAuswahl[i]!) * k;
    }

    // Wellen über fertige Zeilen, Spalten und Blöcke
    this.welle.fill(0);
    this.wellen = this.wellen.filter((w) => this.zeit - w.t0 < 1500);
    for (const w of this.wellen) {
      for (const i of w.zellen) {
        const abstand = Math.hypot(zeile(i) - zeile(w.von), spalte(i) - spalte(w.von));
        const u = (this.zeit - w.t0 - abstand * 55) / 650;
        if (u > 0 && u < 1) this.welle[i] = Math.max(this.welle[i]!, Math.sin(u * Math.PI));
      }
    }
    this.ringe = this.ringe.filter((r) => this.zeit - r.t0 < 1100);
  }

  // -------------------------------------------------------------- Zeichnen

  render(): void {
    const ctx = this.ctx;
    const { width, height } = fitCanvas(this.canvas, ctx);
    this.felder = [];

    // Kies mit geharkten Rillen, über die ganze Fläche
    ctx.fillStyle = FARBEN.kies;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = FARBEN.rille;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = RILLE; y < height; y += RILLE) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();

    if (this.ansicht === "garten" && !this.karteOffen) this.zeichneGartenAnsicht(width, height);
    else this.zeichneSpiel(width, height);

    if (this.karteOffen) this.zeichneSieg(width, height);
    this.canvas.style.cursor = this.ueberFeld() ? "pointer" : "default";
  }

  private ueberFeld(): boolean {
    if (!this.zeiger.da) return false;
    const { x, y } = this.zeiger;
    return this.felder.some((f) => f.w < 1e4 && x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h);
  }

  private hover(x: number, y: number, w: number, h: number): boolean {
    return this.zeiger.da && this.zeiger.x >= x && this.zeiger.x <= x + w && this.zeiger.y >= y && this.zeiger.y <= y + h;
  }

  /** Zeichenfläche mit festem Maß, mittig und so groß wie es passt. */
  private flaeche(breitW: number, hoeheW: number, w: number, h: number): Abbildung {
    const s = Math.min(w / breitW, h / hoeheW, 1.6);
    return { s, ox: (w - breitW * s) / 2, oy: (h - hoeheW * s) / 2 };
  }

  private zeichneSpiel(w: number, h: number): void {
    const ctx = this.ctx;
    // Querformat: Brett links, Karten rechts. Hochformat: alles untereinander.
    const breit = w / h > 0.9;
    const LW = breit ? 640 : 420;
    const LH = breit ? 652 : 650;
    const abb = this.flaeche(LW, LH, w, h);
    this.spielAbb = abb;

    ctx.save();
    ctx.translate(abb.ox, abb.oy);
    ctx.scale(abb.s, abb.s);

    const stufe = this.raetsel.stufe;

    // Kopf
    const rechts = breit ? 616 : 408;
    const kx = breit ? 24 : 12;
    text(ctx, "Steingarten", kx, breit ? 24 : 12, { groesse: breit ? 32 : 26, gewicht: 700, titel: true, grundlinie: "top" });
    const datum = this.modus === "tag" ? langesDatum(this.tag) : `Rätsel Nr. ${this.raetsel.seed}`;
    text(ctx, datum, kx + 1, breit ? 62 : 42, { groesse: breit ? 13 : 12, farbe: FARBEN.notiz, grundlinie: "top" });

    // Rechts: Uhr, Modus, Stufe
    const uhrText = zeitText(this.fertig ? this.fertigMs : this.uhr);
    const uhrStil: TextStil = { groesse: breit ? 14 : 16, gewicht: 600, grundlinie: "middle", ausrichtung: "right" };
    if (breit) {
      text(ctx, uhrText, rechts, 42, uhrStil);
      let x = rechts - breite(ctx, "00:00", uhrStil) - 14;
      x = this.pille(modusText(this.modus), x, 42, () => this.wechsleModus(), false);
      this.pille(`Stufe: ${stufe.name}`, x - 8, 42, this.modus === "frei" ? () => this.naechsteStufe() : null, true);
    } else {
      text(ctx, uhrText, rechts, 22, uhrStil);
      const x = this.pille(modusText(this.modus), rechts, 48, () => this.wechsleModus(), false);
      this.pille(`Stufe: ${stufe.name}`, x - 6, 48, this.modus === "frei" ? () => this.naechsteStufe() : null, true);
    }

    // Brett und Zahlenleiste
    const by = breit ? 86 : 64;
    const bs = breit ? 450 : 396;
    this.zeichneBrett(kx, by, bs);
    const py = by + bs + (breit ? 14 : 12);
    const ph = breit ? 52 : 46;
    this.zeichneLeiste(kx, py, bs, ph);

    // Seite (breit) oder Streifen und Knöpfe (schmal)
    const knoepfe = this.knoepfe();
    const serie = anzeigeSerie(this.fortschritt, this.tag);
    if (breit) {
      const sx = kx + bs + 20;
      const sb = 122;
      this.zeichneSerieKarte(sx, by, sb, serie);
      this.zeichneGesamtKarte(sx, by + 180, sb);
      this.zeichneHarkeKarte(sx, by + 180 + 108, sb);
      let ky = by + 180 + 108 + 62 + 8;
      for (const k of knoepfe) {
        this.zeichneKnopf(k, sx, ky, sb, 44);
        ky += 50;
      }
    } else {
      const iy = py + ph + 10;
      const bw = (bs - 16) / 3;
      this.zeichneInfoZelle(kx, iy, bw, 54, "Serie", String(serie), tageWort(serie));
      this.zeichneInfoZelle(kx + bw + 8, iy, bw, 54, "Gesamt", String(this.fortschritt.gesamt), "gelöst");
      this.zeichneInfoZelle(kx + (bw + 8) * 2, iy, bw, 54, "Harken", String(this.fortschritt.harken), `von ${HARKEN_MAX}`);
      const ky = iy + 54 + 10;
      const kb = (bs - 6 * (knoepfe.length - 1)) / knoepfe.length;
      knoepfe.forEach((k, n) => this.zeichneKnopf(k, kx + n * (kb + 6), ky, kb, 44));
    }

    ctx.restore();
  }

  /** Eine Pille mit Text; gibt die linke Kante zurück. */
  private pille(t: string, rechts: number, mitteY: number, aktion: (() => void) | null, umrandet: boolean): number {
    const ctx = this.ctx;
    const stil: TextStil = { groesse: 12, gewicht: 600, grundlinie: "middle", ausrichtung: "center" };
    const pw = breite(ctx, t, stil) + 22;
    const ph = 26;
    const x = rechts - pw;
    const y = mitteY - ph / 2;
    const hell = aktion !== null && this.hover(x, y, pw, ph);
    runde(ctx, x, y, pw, ph, 13);
    if (umrandet) {
      ctx.strokeStyle = FARBEN.tusche;
      ctx.lineWidth = 1.2;
      if (hell) {
        ctx.fillStyle = FARBEN.zelle;
        ctx.fill();
      }
      ctx.stroke();
      text(ctx, t, x + pw / 2, mitteY + 0.5, stil);
    } else {
      ctx.fillStyle = hell ? FARBEN.notiz : FARBEN.tusche;
      ctx.fill();
      text(ctx, t, x + pw / 2, mitteY + 0.5, { ...stil, farbe: FARBEN.kies });
    }
    if (aktion) this.felder.push({ x, y, w: pw, h: ph, aktion });
    return x;
  }

  private zeichneBrett(x0: number, y0: number, groesse: number): void {
    const ctx = this.ctx;
    const p = this.partie;
    const rand = 3;
    const spalt = 3;
    const blockB = (groesse - 2 * rand - 2 * spalt) / 3;
    const zelle = (blockB - 2) / 3;

    runde(ctx, x0, y0, groesse, groesse, 4);
    ctx.fillStyle = FARBEN.tusche;
    ctx.fill();

    const ecke = (i: number) => ({
      x: x0 + rand + Math.floor(spalte(i) / 3) * (blockB + spalt) + (spalte(i) % 3) * (zelle + 1),
      y: y0 + rand + Math.floor(zeile(i) / 3) * (blockB + spalt) + (zeile(i) % 3) * (zelle + 1),
    });

    // Blockhintergrund: die 1-px-Lücken zwischen den Zellen ergeben die dünnen Linien
    for (let b = 0; b < 9; b++) {
      ctx.fillStyle = FARBEN.linieDuenn;
      ctx.fillRect(x0 + rand + (b % 3) * (blockB + spalt), y0 + rand + Math.floor(b / 3) * (blockB + spalt), blockB, blockB);
    }

    const selWert = p.werte[this.sel] ?? 0;
    for (let i = 0; i < 81; i++) {
      const { x, y } = ecke(i);
      const falsch = p.falsch(i);
      let bg: string = mische(FARBEN.zelle, FARBEN.bereich, this.hlBereich[i]!);
      bg = mische(bg, FARBEN.gleicheZahl, this.hlGleich[i]!);
      if (falsch) bg = mische(bg, i === this.sel ? FARBEN.fehlerAuswahl : FARBEN.fehlerGrund, Math.min(1, (this.zeit - this.setzSeit[i]!) / 160));
      else bg = mische(bg, FARBEN.auswahl, this.hlAuswahl[i]!);
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, zelle, zelle);

      const staerke = this.welle[i]!;
      if (staerke > 0) {
        ctx.fillStyle = `rgba(122,139,90,${0.34 * staerke})`;
        ctx.fillRect(x, y, zelle, zelle);
      }

      const wert = p.werte[i]!;
      if (wert) {
        const vorgabe = p.vorgabe[i]!;
        const u = this.ruhig ? 1 : Math.min(1, (this.zeit - this.setzSeit[i]!) / SETZ_MS);
        ctx.save();
        ctx.translate(x + zelle / 2, y + zelle / 2 + 1);
        if (u < 1) {
          const sk = 0.78 + 0.22 * (1 - (1 - u) ** 3) + Math.sin(u * Math.PI) * 0.06;
          ctx.scale(sk, sk);
          ctx.globalAlpha = Math.min(1, u * 3);
        }
        text(ctx, String(wert), 0, 0, {
          groesse: Math.round(zelle * 0.54), gewicht: vorgabe ? 700 : 500, titel: vorgabe, grundlinie: "middle", ausrichtung: "center",
          farbe: vorgabe ? FARBEN.vorgabe : falsch ? FARBEN.fehlerZahl : FARBEN.eigene,
        });
        ctx.restore();
      } else if (p.notizen[i]) {
        const nz = Math.max(8, Math.round(zelle * 0.21));
        for (let n = 1; n <= 9; n++) {
          if (!p.hatNotiz(i, n)) continue;
          text(ctx, String(n), x + 3 + (((n - 1) % 3) + 0.5) * ((zelle - 6) / 3), y + 3 + (Math.floor((n - 1) / 3) + 0.5) * ((zelle - 6) / 3), {
            groesse: nz, gewicht: 500, farbe: n === selWert ? FARBEN.tusche : FARBEN.notiz, grundlinie: "middle", ausrichtung: "center",
          });
        }
      }

      this.felder.push({ x, y, w: zelle, h: zelle, aktion: () => (this.sel = i) });
    }

    // Wie ein Stein im Sand: ein Ring breitet sich vom richtig gesetzten Feld aus
    if (this.ruhig) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, groesse, groesse);
    ctx.clip();
    for (const ring of this.ringe) {
      const u = (this.zeit - ring.t0) / 1000;
      if (u < 0 || u > 1) continue;
      const m = ecke(ring.i);
      for (const [versatz, staerke] of [[0, 1], [0.18, 0.6]] as const) {
        const v = u - versatz;
        if (v <= 0) continue;
        ctx.strokeStyle = `rgba(122,139,90,${0.55 * staerke * (1 - v)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(m.x + zelle / 2, m.y + zelle / 2, zelle * (0.35 + 2.4 * (1 - (1 - v) ** 2)), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private zeichneLeiste(x0: number, y0: number, gesamtB: number, hoehe: number): void {
    const ctx = this.ctx;
    const p = this.partie;
    const luecke = 4;
    const bw = (gesamtB - 8 * luecke) / 9;
    const selWert = p.werte[this.sel] ?? 0;
    for (let d = 1; d <= 9; d++) {
      const x = x0 + (d - 1) * (bw + luecke);
      const rest = 9 - p.anzahlRichtig(d);
      const aktiv = selWert === d;
      const hell = this.hover(x, y0, bw, hoehe);
      const bg = aktiv ? FARBEN.moos : rest === 0 ? FARBEN.erledigt : hell ? "#FFFBF0" : FARBEN.zelle;
      const fg = aktiv ? FARBEN.zelle : rest === 0 ? FARBEN.erledigtText : FARBEN.tusche;
      fuelleRunde(ctx, x, y0, bw, hoehe, 6, bg);
      ctx.fillStyle = "rgba(43,42,40,0.25)";
      ctx.fillRect(x + 4, y0 + hoehe, bw - 8, 1);
      text(ctx, String(d), x + bw / 2, y0 + hoehe * 0.42, { groesse: hoehe * 0.42, gewicht: 700, titel: true, farbe: fg, grundlinie: "middle", ausrichtung: "center" });
      text(ctx, rest === 0 ? "fertig" : `noch ${rest}`, x + bw / 2, y0 + hoehe * 0.8, { groesse: Math.max(9, hoehe * 0.2), farbe: fg, alpha: 0.85, grundlinie: "middle", ausrichtung: "center" });
      this.felder.push({ x, y: y0, w: bw, h: hoehe, aktion: () => this.setze(d) });
    }
  }

  private knoepfe(): Knopf[] {
    const liste: Knopf[] = [];
    if (this.fertig) {
      liste.push({ text: "Ergebnis", symbol: "haken", primaer: true, aktion: () => { if (this.sieg) this.sieg.zu = false; } });
    } else {
      liste.push({ text: this.notizModus ? "Notizen an" : "Notizen aus", symbol: "stift", aktiv: this.notizModus, aktion: () => (this.notizModus = !this.notizModus) });
      liste.push({ text: "Radieren", symbol: "radierer", aktion: () => this.radiere() });
    }
    liste.push({ text: "Garten", symbol: "blatt", aktion: () => (this.ansicht = "garten") });
    if (this.modus === "frei") liste.push({ text: "Neues Rätsel", symbol: "wiederholen", aktion: () => this.starte("frei", true) });
    return liste;
  }

  private zeichneKnopf(k: Knopf, x: number, y: number, w: number, h: number): void {
    const ctx = this.ctx;
    const hell = this.hover(x, y, w, h);
    const dunkel = k.aktiv || k.primaer;
    const fg = dunkel ? FARBEN.kies : FARBEN.tusche;
    fuelleRunde(ctx, x, y, w, h, 6, dunkel ? (hell ? FARBEN.notiz : FARBEN.tusche) : hell ? "#FFFBF0" : FARBEN.zelle);
    const stil: TextStil = { groesse: 13, gewicht: 600, farbe: fg, grundlinie: "middle", ausrichtung: "left" };
    const tw = breite(ctx, k.text, stil);
    const icon = 18;
    // reicht die Breite nicht, fällt das Symbol weg
    const zeigeIcon = k.symbol !== undefined && tw + icon + 7 + 10 <= w;
    const gesamt = zeigeIcon ? tw + icon + 7 : tw;
    const start = x + (w - gesamt) / 2;
    if (zeigeIcon && k.symbol) symbol(ctx, k.symbol, start, y + h / 2 - icon / 2, icon, fg);
    text(ctx, k.text, start + (zeigeIcon ? icon + 7 : 0), y + h / 2 + 0.5, stil);
    this.felder.push({ x, y, w, h, aktion: k.aktion });
  }

  // Seitenkarten ------------------------------------------------------------

  private zeichneSerieKarte(x: number, y: number, w: number, serie: number): void {
    const ctx = this.ctx;
    const h = 170;
    fuelleRunde(ctx, x, y, w, h, 6, this.hover(x, y, w, h) ? "#FBF7EC" : FARBEN.zelle);
    text(ctx, "SERIE", x + 10, y + 10, { groesse: 11, gewicht: 600, farbe: FARBEN.notiz, abstand: 0.6, grundlinie: "top" });
    const wertStil: TextStil = { groesse: 34, gewicht: 700, titel: true };
    text(ctx, String(serie), x + 10, y + 50, wertStil);
    text(ctx, tageWort(serie), x + 14 + breite(ctx, String(serie), wertStil), y + 50, { groesse: 13 });
    const mini: Ausschnitt = { x: x + 10, y: y + 58, w: w - 20, h: 56, fokus: null };
    zeichneGarten(ctx, mini, { gebaut: new Set(this.fortschritt.garten), zeit: this.ruhig ? 0 : this.zeit });
    const ziel = naechstesZiel("serie", serie, this.fortschritt.garten);
    const zeilen = umbruch(ctx, ziel ? zielText(ziel) : "Alles gewachsen. Dein Garten steht.", w - 20, { groesse: 11 });
    zeilen.slice(0, 3).forEach((z, n) => text(ctx, z, x + 10, y + 120 + n * 14, { groesse: 11, farbe: FARBEN.notiz, grundlinie: "top" }));
    this.felder.push({ x, y, w, h, aktion: () => (this.ansicht = "garten") });
  }

  private zeichneGesamtKarte(x: number, y: number, w: number): void {
    const ctx = this.ctx;
    const h = 98;
    const gesamt = this.fortschritt.gesamt;
    fuelleRunde(ctx, x, y, w, h, 6, this.hover(x, y, w, h) ? "#FBF7EC" : FARBEN.zelle);
    text(ctx, "GESAMT", x + 10, y + 10, { groesse: 11, gewicht: 600, farbe: FARBEN.notiz, abstand: 0.6, grundlinie: "top" });
    const wertStil: TextStil = { groesse: 28, gewicht: 700, titel: true };
    text(ctx, String(gesamt), x + 10, y + 46, wertStil);
    text(ctx, "gelöst", x + 14 + breite(ctx, String(gesamt), wertStil), y + 46, { groesse: 13 });
    const ziel = naechstesZiel("gesamt", gesamt, this.fortschritt.garten);
    fuelleRunde(ctx, x + 10, y + 54, w - 20, 5, 2.5, FARBEN.linieDuenn);
    fuelleRunde(ctx, x + 10, y + 54, Math.max(5, (w - 20) * (ziel ? ziel.anteil : 1)), 5, 2.5, FARBEN.moos);
    const zeilen = umbruch(ctx, ziel ? `noch ${ziel.fehlt} bis ${ziel.element.name}` : "Garten vollendet.", w - 20, { groesse: 10 });
    zeilen.slice(0, 2).forEach((z, n) => text(ctx, z, x + 10, y + 66 + n * 12, { groesse: 10, farbe: FARBEN.notiz, grundlinie: "top" }));
    this.felder.push({ x, y, w, h, aktion: () => (this.ansicht = "garten") });
  }

  private zeichneHarkeKarte(x: number, y: number, w: number): void {
    const ctx = this.ctx;
    const h = 62;
    fuelleRunde(ctx, x, y, w, h, 6, FARBEN.zelle);
    symbol(ctx, "harke", x + 9, y + 11, 26, FARBEN.tusche, 1.6);
    const n = this.fortschritt.harken;
    text(ctx, n === 1 ? "1 Harke" : `${n} Harken`, x + 42, y + 12, { groesse: 14, gewicht: 600, grundlinie: "top" });
    const z = umbruch(ctx, n === 0 ? `kommt nach ${HARKE_ALLE} Tagen` : `schützt ${n} verpassten ${tageWort(n)}`, w - 50, { groesse: 11 });
    z.slice(0, 2).forEach((t, k) => text(ctx, t, x + 42, y + 30 + k * 13, { groesse: 11, farbe: FARBEN.notiz, grundlinie: "top" }));
  }

  private zeichneInfoZelle(x: number, y: number, w: number, h: number, label: string, wert: string, einheit: string): void {
    const ctx = this.ctx;
    fuelleRunde(ctx, x, y, w, h, 6, this.hover(x, y, w, h) ? "#FBF7EC" : FARBEN.zelle);
    text(ctx, label.toUpperCase(), x + 10, y + 8, { groesse: 10, gewicht: 600, farbe: FARBEN.notiz, abstand: 0.6, grundlinie: "top" });
    const wertStil: TextStil = { groesse: 26, gewicht: 700, titel: true };
    text(ctx, wert, x + 10, y + 42, wertStil);
    text(ctx, einheit, x + 14 + breite(ctx, wert, wertStil), y + 42, { groesse: 12, farbe: FARBEN.text });
    this.felder.push({ x, y, w, h, aktion: () => (this.ansicht = "garten") });
  }

  // ---------------------------------------------------------- Garten-Ansicht

  private zeichneGartenAnsicht(w: number, h: number): void {
    const ctx = this.ctx;
    const breit = w / h > 0.85;
    const LW = breit ? 640 : 420;
    const abb = this.flaeche(LW, gartenHoehe(LW), w, h);
    this.gartenAbb = abb;
    ctx.save();
    ctx.translate(abb.ox, abb.oy);
    ctx.scale(abb.s, abb.s);

    const rand = breit ? 24 : 12;
    const iw = LW - 2 * rand;
    const f = this.fortschritt;
    const serie = anzeigeSerie(f, this.tag);
    let y = breit ? 22 : 14;

    // Kopf
    text(ctx, "Dein Garten", rand, y, { groesse: breit ? 30 : 26, gewicht: 700, titel: true, grundlinie: "top" });
    text(ctx, "Jeder gelöste Tag legt etwas in den Sand. Nichts verschwindet.", rand + 1, y + (breit ? 38 : 32), { groesse: breit ? 13 : 12, farbe: FARBEN.text, grundlinie: "top" });
    const zw = 92;
    const zx = rand + iw - zw;
    const zhover = this.hover(zx, y, zw, 34);
    runde(ctx, zx, y, zw, 34, 6);
    if (zhover) {
      ctx.fillStyle = FARBEN.tusche;
      ctx.fill();
    }
    ctx.strokeStyle = FARBEN.tusche;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, "← Zurück", zx + zw / 2, y + 17.5, { groesse: 13, gewicht: 600, ausrichtung: "center", grundlinie: "middle", farbe: zhover ? FARBEN.kies : FARBEN.tusche });
    this.felder.push({ x: zx, y, w: zw, h: 34, aktion: () => (this.ansicht = "spiel") });
    y += breit ? 74 : 62;

    // Garten
    const sh = Math.round(iw * (breit ? 0.5 : 0.62));
    runde(ctx, rand - 1, y - 1, iw + 2, sh + 2, 5);
    ctx.fillStyle = FARBEN.tusche;
    ctx.fill();
    ctx.save();
    runde(ctx, rand, y, iw, sh, 4);
    ctx.clip();
    zeichneGarten(ctx, { x: rand, y, w: iw, h: sh, fokus: null }, { gebaut: new Set(f.garten), zeit: this.ruhig ? 0 : this.zeit, platzhalter: true });
    ctx.restore();
    y += sh + 12;

    // Zwei Fortschritte nebeneinander (schmal: untereinander)
    const karteH = 92;
    const karten = [
      { label: "Serie", wert: serie, einheit: tageWort(serie), art: "serie" as const, zusatz: `Beste Serie: ${f.beste} ${tageWort(f.beste)}` },
      { label: "Gesamt gelöst", wert: f.gesamt, einheit: "Rätsel", art: "gesamt" as const, zusatz: "Tages- und freie Rätsel" },
    ];
    const kb = breit ? (iw - 12) / 2 : iw;
    karten.forEach((k, n) => {
      const kx = breit ? rand + n * (kb + 12) : rand;
      const ky = breit ? y : y + n * (karteH + 8);
      fuelleRunde(ctx, kx, ky, kb, karteH, 8, FARBEN.zelle);
      text(ctx, k.label.toUpperCase(), kx + 14, ky + 12, { groesse: 11, gewicht: 600, farbe: FARBEN.notiz, abstand: 0.7, grundlinie: "top" });
      const wertStil: TextStil = { groesse: 34, gewicht: 700, titel: true };
      text(ctx, String(k.wert), kx + 14, ky + 52, wertStil);
      text(ctx, k.einheit, kx + 18 + breite(ctx, String(k.wert), wertStil), ky + 52, { groesse: 14 });
      text(ctx, k.zusatz, kx + kb - 14, ky + 14, { groesse: 11, farbe: FARBEN.notiz, ausrichtung: "right", grundlinie: "top" });
      const ziel = naechstesZiel(k.art, k.wert, f.garten);
      fuelleRunde(ctx, kx + 14, ky + 62, kb - 28, 5, 2.5, FARBEN.linieDuenn);
      fuelleRunde(ctx, kx + 14, ky + 62, Math.max(5, (kb - 28) * (ziel ? ziel.anteil : 1)), 5, 2.5, FARBEN.moos);
      text(ctx, ziel ? zielText(ziel) : "Alles gewachsen. Der Garten ist vollendet.", kx + 14, ky + 72, { groesse: 12, farbe: FARBEN.text, grundlinie: "top" });
    });
    y += breit ? karteH + 12 : 2 * karteH + 8 + 12;

    // Diese Woche
    const wochenH = breit ? 124 : 112;
    fuelleRunde(ctx, rand, y, iw, wochenH, 8, FARBEN.zelle);
    text(ctx, "DIESE WOCHE", rand + 14, y + 12, { groesse: 11, gewicht: 600, farbe: FARBEN.notiz, abstand: 0.8, grundlinie: "top" });
    text(ctx, "Mo leicht · So knifflig", rand + iw - 14, y + 12, { groesse: 11, farbe: FARBEN.notiz, ausrichtung: "right", grundlinie: "top" });
    const spBreite = (iw - 28) / 7;
    const kreis = breit ? 40 : 34;
    wochenTage(this.tag).forEach((tg, n) => {
      const cx = rand + 14 + spBreite * n + spBreite / 2;
      const cy = y + 56;
      const gel = f.tage.includes(tg);
      const geharkt = f.geharkt.includes(tg);
      const istHeute = tg === this.tag;
      text(ctx, WOCHENTAGE_KURZ[n]!, cx, y + 34, { groesse: 12, gewicht: 600, ausrichtung: "center", grundlinie: "middle" });
      ctx.beginPath();
      ctx.arc(cx, cy, kreis / 2, 0, Math.PI * 2);
      if (gel) {
        ctx.fillStyle = istHeute ? FARBEN.tusche : FARBEN.moos;
        ctx.fill();
        symbol(ctx, "haken", cx - 10, cy - 10, 20, FARBEN.zelle, 2.4);
      } else if (geharkt) {
        ctx.fillStyle = FARBEN.sand;
        ctx.fill();
        ctx.strokeStyle = FARBEN.stein;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        symbol(ctx, "harke", cx - 11, cy - 11, 22, FARBEN.tusche, 1.8);
      } else {
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = istHeute ? FARBEN.tusche : FARBEN.stein;
        ctx.lineWidth = istHeute ? 2 : 1.5;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      for (let k = 0; k < 7; k++) {
        ctx.fillStyle = k <= n ? FARBEN.tusche : FARBEN.linieDuenn;
        ctx.beginPath();
        ctx.arc(cx - 15 + k * 5, cy + kreis / 2 + 8, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      const notiz = gel ? (istHeute ? "heute" : "gelöst") : geharkt ? "Harke" : istHeute ? "heute" : tg < this.tag ? "offen" : "bald";
      text(ctx, notiz, cx, y + wochenH - 12, { groesse: 11, farbe: FARBEN.notiz, ausrichtung: "center", grundlinie: "middle" });
    });
    y += wochenH + 12;

    // Die Harke
    const harkeH = breit ? 76 : 112;
    runde(ctx, rand, y, iw, harkeH, 8);
    ctx.fillStyle = FARBEN.tusche;
    ctx.fill();
    symbol(ctx, "harke", rand + 14, y + 14, 44, FARBEN.kies, 1.4);
    text(ctx, "Die Harke schützt die Serie", rand + 72, y + 14, { groesse: 18, gewicht: 700, titel: true, farbe: FARBEN.kies, grundlinie: "top" });
    const erklaerung = `Alle ${HARKE_ALLE} Tage in Folge gibt es eine Harke, höchstens ${HARKEN_MAX} im Vorrat. Fehlt ein Tag, wird eine von selbst verbraucht und die Serie läuft weiter. Ohne Harke beginnt sie neu, der Garten bleibt stehen. Im Vorrat: ${f.harken}.`;
    umbruch(ctx, erklaerung, iw - 86, { groesse: 12 }).slice(0, breit ? 3 : 5).forEach((z, k) =>
      text(ctx, z, rand + 72, y + 40 + k * 15, { groesse: 12, farbe: "#D9D1BD", grundlinie: "top" }));

    ctx.restore();
  }

  // ---------------------------------------------------------- Sieg-Overlay

  private zeichneSieg(w: number, h: number): void {
    const ctx = this.ctx;
    const sieg = this.sieg!;
    const t = this.zeit - sieg.seit;
    this.felder = [];
    if (t < 0) return;
    const ruhig = this.ruhig;
    const einblenden = Math.min(1, t / 450);
    const f = sieg.ergebnis.fortschritt;

    ctx.fillStyle = `rgba(43,42,40,${0.58 * einblenden})`;
    ctx.fillRect(0, 0, w, h);

    // Karte: feste logische Größe, auf kleinen Bildschirmen verkleinert
    const cw = 500;
    const ch = 548;
    const s = Math.min(1.25, (w - 16) / cw, (h - 16) / ch);
    const kx0 = w / 2 - (cw / 2) * s;
    const ky0 = h / 2 - (ch / 2) * s;
    this.karteAbb = { ox: kx0, oy: ky0, s };

    ctx.save();
    ctx.translate(kx0, ky0 + (1 - einblenden) ** 3 * 14);
    ctx.scale(s, s);
    ctx.globalAlpha = einblenden;

    ctx.shadowColor = "rgba(20,19,18,0.35)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
    fuelleRunde(ctx, 0, 0, cw, ch, 10, FARBEN.zelle);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    const rx = 30;
    const iw = cw - 2 * rx;
    text(ctx, `${sieg.tagLabel} · ${sieg.stufe} · ${zeitText(sieg.ms)}`.toUpperCase(), rx, 26, { groesse: 12, gewicht: 600, farbe: FARBEN.notiz, abstand: 0.8, grundlinie: "top" });
    text(ctx, sieg.wiederholung ? "Heute gelöst." : "Gelöst.", rx, 46, { groesse: 44, gewicht: 700, titel: true, grundlinie: "top" });

    // Bühne: der Garten, mit dem neuen Stück im Aufbau
    const hy = 104;
    const hh = 160;
    const gebaut = new Set<ElementId>(f.garten);
    if (sieg.hero) gebaut.delete(sieg.hero);
    const bauZeit = sieg.hero ? AUFBAU_MS[sieg.hero] : 0;
    const start = 450;
    const aufbau = sieg.hero ? (ruhig ? 1 : fenster(t, start, start + bauZeit)) : 1;
    const lichtT = sieg.hero ? (ruhig ? 1 : fenster(t, start + bauZeit + 150, start + bauZeit + 950)) : 1;
    const fokusId = sieg.hero ?? f.garten[f.garten.length - 1] ?? null;
    const fokus = fokusId ? { x: ORT[fokusId].x, y: ORT[fokusId].y + KAMERA[fokusId].dy, zoom: KAMERA[fokusId].zoom } : null;
    ctx.save();
    runde(ctx, rx, hy, iw, hh, 6);
    ctx.clip();
    zeichneGarten(ctx, { x: rx, y: hy, w: iw, h: hh, fokus }, {
      gebaut,
      bauend: sieg.hero,
      aufbau,
      licht: lichtT,
      zeit: ruhig ? 0 : this.zeit,
      daemmerung: sieg.hero === "laterne" ? lichtT : 0,
    });
    // Ein warmer Atemzug, wenn das Licht angeht
    if (sieg.hero === "laterne" && !ruhig && lichtT > 0 && lichtT < 1) {
      ctx.fillStyle = `rgba(233,180,76,${0.16 * Math.sin(lichtT * Math.PI)})`;
      ctx.fillRect(rx, hy, iw, hh);
    }
    ctx.restore();
    runde(ctx, rx, hy, iw, hh, 6);
    ctx.strokeStyle = "rgba(43,42,40,0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // Ein Klick auf die Bühne überspringt den Aufbau
    if (sieg.hero && t < start + bauZeit + 1000) {
      this.felder.push({ x: rx, y: hy, w: iw, h: hh, aktion: () => (sieg.seit -= 5000) });
    }

    // Texte, nacheinander
    const zeilen = this.siegTexte(sieg);
    const nach = sieg.hero ? start + bauZeit : 0;
    const ankunft = sieg.hero ? [start, nach + 150, nach + 900, nach + 1100] : [350, 700, 900, 1000];
    const ein = (n: number) => (ruhig ? 1 : fenster(t, ankunft[n]!, ankunft[n]! + 500));
    let y = hy + hh + 20;
    const z0 = ein(0);
    text(ctx, zeilen.titel, rx, y + (1 - z0) * 6, { groesse: 30, gewicht: 700, titel: true, grundlinie: "top", alpha: z0 });
    const z1 = ein(1);
    text(ctx, zeilen.eins, rx, y + 40 + (1 - z1) * 6, { groesse: 15, farbe: FARBEN.text, grundlinie: "top", alpha: z1 });
    const z2 = ein(2);
    text(ctx, zeilen.zwei, rx, y + 64 + (1 - z2) * 6, { groesse: 15, gewicht: 600, farbe: FARBEN.moosDunkel, grundlinie: "top", alpha: z2 });
    const z3 = ein(3);
    zeilen.klein.forEach((k, n) => text(ctx, k, rx, y + 88 + n * 16 + (1 - z3) * 6, { groesse: 12, farbe: FARBEN.notiz, grundlinie: "top", alpha: z3 }));
    y += 126;

    // Zahlen
    const spalten: Array<[string, string, string]> = [
      [zeitText(sieg.ms), "Zeit", FARBEN.tusche],
      [String(sieg.fehler), "Fehler", FARBEN.ahorn],
      [String(f.harken), f.harken === 1 ? "Harke im Vorrat" : "Harken im Vorrat", FARBEN.moos],
      [String(f.gesamt), "Rätsel gesamt", FARBEN.stein],
    ];
    const sb = (iw - 3 * 12) / 4;
    const statStart = sieg.hero ? nach + 900 : 600;
    ctx.save();
    ctx.globalAlpha *= ruhig ? 1 : fenster(t, statStart, statStart + 500);
    spalten.forEach(([wert, label, farbe], n) => {
      const sx = rx + n * (sb + 12);
      ctx.fillStyle = farbe;
      ctx.fillRect(sx, y, sb, 2);
      text(ctx, wert, sx, y + 8, { groesse: 24, gewicht: 700, titel: true, grundlinie: "top" });
      text(ctx, label, sx, y + 38, { groesse: 11, farbe: FARBEN.notiz, grundlinie: "top" });
    });
    ctx.restore();
    y += 66;

    // Knöpfe
    const knoepfe: Array<{ text: string; aktion: () => void; primaer: boolean }> = [
      { text: "Garten ansehen", primaer: true, aktion: () => { sieg.zu = true; this.ansicht = "garten"; } },
      sieg.modus === "tag"
        ? { text: "Freies Spiel", primaer: false, aktion: () => this.starte("frei") }
        : { text: "Neues Rätsel", primaer: false, aktion: () => this.starte("frei", true) },
    ];
    const bw = (iw - 10) / 2;
    const knopfEin = ruhig ? 1 : fenster(t, 500, 900);
    knoepfe.forEach((k, n) => {
      const bx = rx + n * (bw + 10);
      const hell = this.hover(bx, y, bw, 48);
      ctx.save();
      ctx.globalAlpha *= knopfEin;
      runde(ctx, bx, y, bw, 48, 6);
      if (k.primaer) {
        ctx.fillStyle = hell ? FARBEN.notiz : FARBEN.tusche;
        ctx.fill();
      } else {
        if (hell) {
          ctx.fillStyle = FARBEN.kies;
          ctx.fill();
        }
        ctx.strokeStyle = FARBEN.tusche;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      text(ctx, k.text, bx + bw / 2, y + 24.5, { groesse: 15, gewicht: 600, ausrichtung: "center", grundlinie: "middle", farbe: k.primaer ? FARBEN.kies : FARBEN.tusche });
      ctx.restore();
      if (t > 600) this.felder.push({ x: bx, y, w: bw, h: 48, aktion: k.aktion });
    });
    text(ctx, "Esc schließt die Karte", cw / 2, y + 62, { groesse: 11, farbe: FARBEN.notiz, ausrichtung: "center", grundlinie: "top", alpha: 0.8 });
    ctx.restore();

    // Ganz unten in der Reihenfolge, damit Knöpfe Vorrang haben: ein Klick neben die Karte
    // schließt sie, ein Klick auf die Karte selbst tut nichts. (Koordinaten der Karte.)
    this.felder.unshift(
      { x: -1e5, y: -1e5, w: 2e5, h: 2e5, aktion: () => (sieg.zu = true) },
      { x: 0, y: 0, w: cw, h: ch, aktion: () => undefined },
    );
  }

  /** Die Zeilen unter der Bühne. */
  private siegTexte(s: Sieg): { titel: string; eins: string; zwei: string; klein: string[] } {
    const e = s.ergebnis;
    const f = e.fortschritt;
    const serieZiel = naechstesZiel("serie", f.serie, f.garten);
    const gesamtZiel = naechstesZiel("gesamt", f.gesamt, f.garten);
    const neuText = e.neu[0] ? element(e.neu[0]).neu : "";
    const klein: string[] = [];
    const weitere = e.neu.length > 1 ? `Außerdem neu: ${e.neu.slice(1).map((id) => element(id).name).join(", ")}.` : "";
    const ende = "Dein Garten ist vollendet.";

    if (s.modus === "tag") {
      if (e.serieGerissen) {
        return {
          titel: "Eine neue Serie beginnt.",
          eins: neuText || "Dein Garten bleibt, wie er ist.",
          zwei: serieZiel ? zielText(serieZiel) : gesamtZiel ? zielText(gesamtZiel) : ende,
          klein: [weitere, gesamtZiel && serieZiel ? zielText(gesamtZiel) : ""].filter(Boolean),
        };
      }
      const n = e.serieNachher;
      if (e.harkeNeu) klein.push(`+1 Harke für ${HARKE_ALLE} Tage am Stück`);
      if (e.harkenVerbraucht > 0) klein.push("Eine Harke hat den Sand frisch geharkt. Die Serie läuft weiter.");
      if (weitere) klein.push(weitere);
      if (gesamtZiel && serieZiel) klein.push(zielText(gesamtZiel));
      return {
        titel: `${n} ${tageWort(n)} in Folge.`,
        eins: s.wiederholung ? "Heute ist erledigt. Morgen wartet ein neues Rätsel." : neuText || "Der Garten wächst weiter.",
        zwei: serieZiel ? zielText(serieZiel) : gesamtZiel ? zielText(gesamtZiel) : ende,
        klein: klein.slice(0, 2),
      };
    }

    const serie = anzeigeSerie(f, this.tag);
    if (weitere) klein.push(weitere);
    if (serie > 0) klein.push(`Serie: ${serie} ${tageWort(serie)}. Sie zählt nur das Tagesrätsel.`);
    return {
      titel: `Rätsel Nr. ${f.gesamt} gelöst.`,
      eins: neuText || "Jedes Rätsel wächst in deinen Garten hinein.",
      zwei: gesamtZiel ? zielText(gesamtZiel) : serieZiel ? zielText(serieZiel) : ende,
      klein: klein.slice(0, 2),
    };
  }
}
