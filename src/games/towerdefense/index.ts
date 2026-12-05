/**
 * OpenTowerDefense - Tower Defense auf der Game-Shell.
 *
 * Diese Datei kuemmert sich um Eingabe und Zeichnen. Die Spiellogik steckt in
 * simulation.ts und laeuft dort auch ohne Browser.
 *
 * Feste interne Koordinaten (Spielfeld 1344 x 784 plus Leiste), render()
 * skaliert ins Canvas. update() laeuft 120-mal pro Sekunde.
 */

import { fitCanvas, type Game } from "../../shell/loop";
import { Input, type Action } from "../../shell/input";
import { submitScore } from "../../shell/save";
import { unlock } from "../../shell/achievements";
import { bild, bildRoh, setzeSkin, GESPEICHERTE_GROESSE } from "./bilder";
import { KARTEN_DEFS, KARTEN_REIHENFOLGE, karte, type KartenId } from "./karte";
import { GEGNER, type GegnerTyp, type WegArt } from "./gegner";
import { TUERME, VERKAUFS_ANTEIL, turmSatz, type TurmSatz } from "./tuerme";
import { START_FLAMMEN, WELLEN, fruehstartBonus } from "./wellen";
import {
  FELD, SPALTEN, ZEILEN, Simulation, feldVon, mitte,
  type Bauverbot, type Ereignis, type Gegner, type Richtung, type Turm, type Wegnetz,
} from "./simulation";
import { baueLeistungstest } from "./leistungstest";
import { Ton } from "./ton";

const SPIEL_ID = "towerdefense";

// ------------------------------------------------------------- Abmessungen

const BREITE = SPALTEN * FELD; // 1344
const KARTE_H = ZEILEN * FELD; // 784
/** Seitenleiste rechts: Bauen, Ausbauen, Welle */
const SEITE_W = 270;
const GESAMT_B = BREITE + SEITE_W;
const GESAMT_H = KARTE_H;
/** Hauptmenue: Tafeln links und rechts */
const MENUE_LINKS = 40;
const MENUE_BREITE = 400;

// ----------------------------------------------------------------- Farben

const NACHT = "#0d1626";
const TAG = "#1d3247";
const KARTE_FARBE = "rgba(16, 26, 44, 0.92)";
const RAND_FARBE = "rgba(233, 179, 106, 0.28)";
const TEXT = "#f1ece2";
const TEXT_BLASS = "rgba(233, 226, 213, 0.62)";
const ORANGE = "#f2a34a";
const ROT = "#e5484d";
const SERIF = "Fraunces, Georgia, 'Times New Roman', serif";
const SANS = "Inter, system-ui, 'Segoe UI', sans-serif";

/** Gegnernamen auf Karten mit eigenem Skin */
const SKIN_NAMEN: Record<string, Record<string, string>> = {
  winter: {
    wiesel: "Frost-Wiesel", molch: "Eis-Schildkröte", falter: "Schneeeulen-Bote",
    waechterKlein: "Kleiner Frost-Riese", waechter: "Frost-Riese",
  },
};

/** Gemerkte Karte (nur Bequemlichkeit, darf fehlen) */
const KARTEN_SCHLUESSEL = "towerdefense.karte";

const SCHWIERIGKEIT_SCHLUESSEL = "towerdefense.schwierigkeit";
type Schwierigkeit = "leicht" | "normal";

function merke(schluessel: string, wert: string): void {
  try {
    localStorage.setItem(schluessel, wert);
  } catch {
    /* kein Speicher */
  }
}

function gemerkteSchwierigkeit(): Schwierigkeit {
  try {
    if (localStorage.getItem(SCHWIERIGKEIT_SCHLUESSEL) === "leicht") return "leicht";
  } catch {
    /* kein Speicher */
  }
  return "normal";
}

function gemerkteKarte(): KartenId {
  try {
    const k = localStorage.getItem(KARTEN_SCHLUESSEL);
    if (k && k in KARTEN_DEFS) return k as KartenId;
  } catch {
    /* kein Speicher */
  }
  return "schilfbucht";
}
/** Flammen-Symbol in der Anzeige oben links (Ziel der fliegenden Flamme) */
const FLAMMEN_X = 196;
const FLAMMEN_Y = 32;

/** Enter: Welle, Leertaste/P: Pause, L: Lichtkarte, Esc: Auswahl weg, Pfeile: Werkzeug */
const TASTEN: Record<string, Action> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  KeyA: "left",
  KeyD: "right",
  Enter: "a",
  KeyL: "b",
  Space: "pause",
  KeyP: "pause",
  Escape: "down",
};

/** Wo die Ente auf dem Sockel steht: Anteil der Bildhoehe von oben */
const STANDFLAECHE: Record<string, number> = {
  sockel_katapult: 0.6,
  sockel_blasrohr: 0.14,
  sockel_lampion: 0.6,
  sockel_fackel: 0.31,
  sockel_kommandant: 0.32,
  sockel_schneeball: 0.12,
  sockel_eiszapfen: 0.28,
  sockel_glut: 0.1,
  sockel_waerme: 0.6,
};

/**
 * Kopf jeder Ente: [x, Oberkante] als Anteil der Bildgroesse, ausgemessen an
 * den Sprites. Dort sitzen Hut (Stufe 3) und darunter das Halstuch (Stufe 2).
 */
const KOPF: Record<string, [number, number]> = {
  ente_laterne_links: [0.487, 0.178], ente_laterne_oben: [0.406, 0.211], ente_laterne_rechts: [0.513, 0.178], ente_laterne_unten: [0.593, 0.211],
  ente_linse_links: [0.464, 0.033], ente_linse_oben: [0.502, 0.056], ente_linse_rechts: [0.536, 0.033], ente_linse_unten: [0.523, 0.033],
  erpel_blasrohr_links: [0.623, 0.044], erpel_blasrohr_oben: [0.5, 0.156], erpel_blasrohr_rechts: [0.377, 0.044], erpel_blasrohr_unten: [0.505, 0.089],
  erpel_zwille_links: [0.553, 0.022], erpel_zwille_oben: [0.473, 0.089], erpel_zwille_rechts: [0.447, 0.022], erpel_zwille_unten: [0.529, 0.078],
  kommandant_links: [0.501, 0.044], kommandant_oben: [0.529, 0.089], kommandant_rechts: [0.499, 0.044], kommandant_unten: [0.462, 0.067],
};

/** Farbe des Halstuchs ab Stufe 2 */
const TUCH: Record<string, string> = {
  katapult: "tuch_rot", blasrohr: "tuch_gelb", lampion: "tuch_tuerkis", fackel: "tuch_violett", kommandant: "tuch_blau",
};

/** Glühwürmchen, die als Stimmung über die Wiese schweben */
interface Schwirrer {
  x: number;
  y: number;
  phase: number;
  tempo: number;
}

const WEG_FARBE: Record<WegArt, string> = { wiesel: "#dfe4ec", molch: "#7fd18b", kurz: "#a9bcdc" };
/** Auf hellem Schnee: dunkle Punkte, sonst sieht man sie nicht */
const WEG_FARBE_TAG: Record<WegArt, string> = { wiesel: "#1f3550", molch: "#2f6b3a", kurz: "#5a3a78" };
const FALTER_FARBE = "#b9a2e3";

const FEHLERTEXT: Record<Exclude<Bauverbot, null>, string> = {
  gelaende: "Hier kann kein Turm stehen",
  besetzt: "Hier steht schon ein Turm",
  geld: "Zu wenig Glühwürmchen",
  gegner: "Da läuft gerade ein Gegner",
  blockiert: "Dann gäbe es keinen Weg mehr zur Laterne",
  einmalig: "Es gibt nur einen Kommandanten pro Karte",
};

interface Knopf {
  x: number;
  y: number;
  w: number;
  h: number;
  titel: string;
  unter: string;
  aktiv: boolean;
  gewaehlt?: boolean;
  bild?: string;
  aktion: () => void;
}

/** Ansicht aus einer Richtung (dx, dy) */
function ansicht(dx: number, dy: number): Richtung {
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "rechts" : "links") : dy > 0 ? "unten" : "oben";
}

export default class TowerDefense implements Game {
  private ctx!: CanvasRenderingContext2D;
  private input!: Input;
  private kartenId: KartenId = gemerkteKarte();
  private schwierigkeit: Schwierigkeit = gemerkteSchwierigkeit();
  /** Hauptmenue offen (beim Start immer) */
  private menue = true;
  /** gibt es eine angefangene Partie, zu der "Weiter" zurueckfuehrt? */
  private laeuft = false;
  /** Auswahl im Menue, wird erst mit "Spielen" uebernommen */
  private menueKarte: KartenId = this.kartenId;
  private menueSchwierigkeit: Schwierigkeit = this.schwierigkeit;
  private sim = this.neueSimulation();

  private werkzeug = 0;
  /** welcher Turmsatz unten in der Leiste steht */
  private satz: TurmSatz = "ufer";
  private auswahl = -1;
  private lichtkarte = false;
  private pause = false;
  private gemeldet = false;
  private rechts = false;
  private aus: Array<() => void> = [];

  private meldung = "";
  private meldungZeit = 0;
  private fehlerFeld = -1;
  private fehlerZeit = 0;

  // Vorschau beim Bauen: nur neu rechnen, wenn sich Feld, Werkzeug oder Wege aendern
  private vorschauSchluessel = "";
  private vorschauNetz: Wegnetz | null = null;

  private dunkel: HTMLCanvasElement | null = null;

  private ton = new Ton();
  private quakGedrueckt = false;
  private stummGedrueckt = false;
  /** 1 nach einem Flammenverlust, klingt ab (rotes Aufblinken der Anzeige) */
  private flammeBlitz = 0;
  private flammenHinweise = 0;
  private schwirrer: Schwirrer[] = Array.from({ length: 26 }, (_, i) => ({
    x: ((i * 397) % 1000) / 1000, y: ((i * 613) % 1000) / 1000, phase: i * 1.7, tempo: 0.5 + ((i * 7) % 5) / 10,
  }));

  // FPS-Anzeige, nur im Leistungstest
  private zeigeFps = false;
  private bilder = 0;
  private fpsSeit = 0;
  private fps = 0;

  // Bildschirm -> Spielfeld
  private skala = 1;
  private versatzX = 0;
  private versatzY = 0;

  init(ctx: CanvasRenderingContext2D): void {
    this.ctx = ctx;
    this.input = new Input(ctx.canvas, TASTEN);
    const canvas = ctx.canvas;
    const kontext = (e: Event) => e.preventDefault();
    const runter = (e: Event) => {
      this.ton.wecken();
      if ((e as PointerEvent).button === 2) this.rechts = true;
    };
    const taste = (e: KeyboardEvent) => {
      this.ton.wecken();
      if (e.code === "KeyQ") this.quakGedrueckt = true;
      if (e.code === "KeyM") this.stummGedrueckt = true;
    };
    canvas.addEventListener("contextmenu", kontext);
    canvas.addEventListener("pointerdown", runter);
    window.addEventListener("keydown", taste);
    this.aus.push(() => canvas.removeEventListener("contextmenu", kontext));
    this.aus.push(() => canvas.removeEventListener("pointerdown", runter));
    this.aus.push(() => window.removeEventListener("keydown", taste));
  }

  dispose(): void {
    this.input.dispose();
    this.ton.dispose();
    for (const f of this.aus) f();
  }

  /** index.html?leistungstest: viele Tuerme, 200 Gegner, FPS oben rechts. */
  starteLeistungstest(anzahlGegner = 200): void {
    this.kartenId = "schilfbucht";
    this.sim = this.neueSimulation();
    baueLeistungstest(this.sim, anzahlGegner);
    this.zeigeFps = true;
    this.menue = false;
  }

  get aktuelleFps(): number {
    return this.fps;
  }

  private neueSimulation(): Simulation {
    const k = karte(this.kartenId);
    setzeSkin(k.skin);
    this.satz = k.skin === "winter" ? "winter" : "ufer";
    this.werkzeug = turmSatz(this.satz)[0]!;
    return new Simulation(k, { zweiterEingang: this.schwierigkeit === "normal" });
  }

  /** Karte wechseln (nur vor der ersten Welle) */
  private waehleKarte(id: KartenId): void {
    this.kartenId = id;
    merke(KARTEN_SCHLUESSEL, id);
    this.neuesSpiel();
  }

  /** Name eines Gegners auf der aktuellen Karte */
  private gegnerName(typ: GegnerTyp): string {
    const skin = this.sim.karte.skin;
    return (skin && SKIN_NAMEN[skin]?.[typ.art]) ?? typ.name;
  }

  private get laterneX(): number {
    return this.sim.karte.laterne.x * FELD;
  }

  private get laterneY(): number {
    return this.sim.karte.laterne.y * FELD;
  }

  private neuesSpiel(): void {
    this.sim = this.neueSimulation();
    this.gemeldet = false;
    this.auswahl = -1;
    this.pause = false;
    this.flammenHinweise = 0;
  }

  private melde(text: string): void {
    this.meldung = text;
    this.meldungZeit = 2;
  }

  // ----------------------------------------------------------------- Logik

  update(dt: number): void {
    this.fehlerZeit = Math.max(0, this.fehlerZeit - dt);
    this.meldungZeit = Math.max(0, this.meldungZeit - dt);
    this.flammeBlitz = Math.max(0, this.flammeBlitz - dt * 1.5);
    const sim = this.sim;
    if (this.stummGedrueckt) {
      this.ton.schalteStumm();
      this.melde(this.ton.stumm ? "Ton aus (M)" : "Ton an (M)");
      this.stummGedrueckt = false;
    }
    const quak = this.quakGedrueckt;
    this.quakGedrueckt = false;
    if (this.menue) {
      this.menueSchritt();
      this.input.endOfStep();
      return;
    }

    if (this.input.wasPressed("b")) this.lichtkarte = !this.lichtkarte;

    if (sim.phase === "sieg" || sim.phase === "niederlage") {
      if (!this.gemeldet) {
        submitScore(SPIEL_ID, sim.punkte);
        this.gemeldet = true;
      }
      if (this.input.wasPressed("a") || (this.input.pointer.pressed && !this.rechts)) this.neuesSpiel();
      this.rechts = false;
      this.verarbeiteEreignisse();
      this.input.endOfStep();
      return;
    }

    if (this.input.wasPressed("pause")) this.pause = !this.pause;
    if (this.input.wasPressed("down")) {
      if (this.auswahl < 0 && !this.zeigeFps) {
        this.oeffneMenue();
        this.input.endOfStep();
        return;
      }
      this.auswahl = -1;
    }
    if (this.auswahl < 0) {
      const liste = turmSatz(this.satz);
      const i = Math.max(0, liste.indexOf(this.werkzeug));
      if (this.input.wasPressed("left")) this.werkzeug = liste[(i + liste.length - 1) % liste.length]!;
      if (this.input.wasPressed("right")) this.werkzeug = liste[(i + 1) % liste.length]!;
    }
    if (this.input.wasPressed("a")) sim.starteWelle();
    if (quak) this.quaken();
    if (this.input.pointer.pressed) this.klick(this.rechts);
    this.rechts = false;
    if (this.auswahl >= 0 && !sim.turm[this.auswahl]) this.auswahl = -1;

    if (!this.pause) sim.schritt(dt);
    this.verarbeiteEreignisse();
    this.input.endOfStep();
  }

  /** Ereignisse der Simulation: Ton abspielen, Flammenverlust deutlich machen. */
  private verarbeiteEreignisse(): void {
    const e: Ereignis[] = this.sim.ereignisse;
    if (e.length === 0) return;
    this.ton.spiele(e);
    const sim = this.sim;
    if (!this.zeigeFps) {
      if (e.includes("wellenende") && sim.welle >= 1) unlock("towerdefense.first-wave");
      if (e.includes("sieg")) {
        unlock("towerdefense.win");
        if (sim.flammen >= START_FLAMMEN) unlock("towerdefense.flawless");
      }
      if (e.includes("bossTot")) unlock("towerdefense.boss");
      if (e.includes("quak") && sim.letzterQuak >= 10) unlock("towerdefense.big-quak");
    }
    if (e.includes("boss")) this.melde(`Der ${this.gegnerName(GEGNER.waechter)} kommt! Er verschluckt das Licht naher Türme`);
    if (e.includes("flamme")) {
      this.flammeBlitz = 1;
      if (this.flammenHinweise < 3 && this.sim.flammen > 0) {
        this.flammenHinweise++;
        this.melde(`Ein Gegner hat das Nest erreicht: Die Laterne hat nur noch ${this.sim.flammen} Flammen`);
      }
    }
    this.sim.ereignisse = [];
  }

  private quaken(): void {
    const sim = this.sim;
    if (!sim.kommandant()) this.melde("Erst einen Kommandant-Erpel bauen");
    else if (!sim.grosserQuak()) this.melde(`Großer Quak geht wieder in ${Math.ceil(sim.quakAbklingen)} s`);
  }

  /** Karte oben links unter der Anzeige: Großer Quak mit Abklingzeit */
  private quakKarte(): { x: number; y: number; w: number; h: number } | null {
    return this.sim.kommandant() ? { x: 14, y: 76, w: 250, h: 44 } : null;
  }

  private klick(rechts: boolean): void {
    const { x, y } = this.zeiger();
    const q = this.quakKarte();
    if (q && !rechts && x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) {
      this.quaken();
      return;
    }
    if (x >= BREITE) {
      if (rechts) return;
      for (const k of this.knoepfe()) {
        if (k.aktiv && x >= k.x && x < k.x + k.w && y >= k.y && y < k.y + k.h) {
          k.aktion();
          return;
        }
      }
      return;
    }
    const c = feldVon(x, y);
    if (c < 0) return;
    const turm = this.sim.turm[c];
    if (rechts) {
      if (turm) this.lichtSchalten(c);
      return;
    }
    if (turm) {
      this.auswahl = this.auswahl === c ? -1 : c;
      return;
    }
    if (this.auswahl >= 0) {
      this.auswahl = -1;
      return;
    }
    const verbot = this.sim.baue(c, this.werkzeug);
    if (verbot) {
      this.fehlerFeld = c;
      this.fehlerZeit = 0.5;
      this.melde(FEHLERTEXT[verbot]);
    }
  }

  private lichtSchalten(c: number): void {
    const t = this.sim.turm[c];
    if (!t) return;
    if (this.sim.lichtRadius(t) <= 0) this.melde(`${t.typ.name} hat kein Licht`);
    else if (!this.sim.schalteLicht(c)) this.melde(`Die Ente braucht noch ${Math.ceil(t.lichtAbklingen)} s`);
  }

  private zeiger(): { x: number; y: number } {
    return {
      x: (this.input.pointer.x - this.versatzX) / this.skala,
      y: (this.input.pointer.y - this.versatzY) / this.skala,
    };
  }

  // ------------------------------------------------------------- Leiste

  private knoepfe(): Knopf[] {
    const sim = this.sim;
    const x = BREITE + 12;
    const w = SEITE_W - 24;
    let yy = 12;
    /** naechster freier Platz von oben */
    const platz = (h: number) => {
      const r = yy;
      yy += h + 8;
      return r;
    };
    const unten = (h: number) => KARTE_H - 12 - h;
    const k: Knopf[] = [];
    const t = this.auswahl >= 0 ? sim.turm[this.auswahl] : null;

    if (!t) {
      for (const i of turmSatz(this.satz)) {
        const typ = TUERME[i]!;
        k.push({
          x, y: platz(76), w, h: 76, titel: typ.name, unter: `${typ.kosten}`, bild: `tuerme/${typ.ikone ?? typ.sockel}`,
          aktiv: !(typ.art === "kommandant" && sim.kommandant()), gewaehlt: i === this.werkzeug,
          aktion: () => (this.werkzeug = i),
        });
      }
      const welleText =
        sim.phase === "bau" ? `Welle ${sim.welle + 1} starten`
        : sim.kannWelleStarten() ? `Welle ${sim.welle + 1} rufen`
        : sim.welle >= WELLEN.length ? "Letzte Welle läuft" : "Welle läuft";
      const welleUnter =
        sim.phase === "welle" && sim.kannWelleStarten() ? `früher: +${fruehstartBonus(sim.welle + 1)}` : "Enter";
      k.push({ x, y: unten(70), w, h: 70, titel: welleText, unter: welleUnter, aktiv: sim.kannWelleStarten(), aktion: () => sim.starteWelle() });
      k.push({ x, y: unten(70) - 54, w, h: 46, titel: "Hauptmenü", unter: "Esc", aktiv: true, aktion: () => this.oeffneMenue() });
      return k;
    }

    const c = this.auswahl;
    k.push({ x, y: platz(96), w, h: 96, titel: `${t.typ.name} · Stufe ${t.stufe}`, unter: this.turmInfo(t), aktiv: false, bild: `tuerme/${t.typ.ikone ?? t.typ.sockel}`, aktion: () => {} });

    const radius = sim.lichtRadius(t);
    if (t.typ.art === "kommandant") {
      const bereit = sim.kannQuaken();
      k.push({
        x, y: platz(64), w, h: 64, titel: "Großer Quak", unter: bereit ? "Q · Gegner erstarren" : `wieder in ${Math.ceil(sim.quakAbklingen)} s`,
        aktiv: bereit, aktion: () => this.quaken(),
      });
    } else {
      const lichtTitel = radius <= 0 ? "Kein Licht" : t.lichtAn ? "Licht abdecken" : "Licht aufdecken";
      const lichtUnter = radius <= 0 ? "dunkler Turm" : t.lichtAbklingen > 0 ? `wieder in ${Math.ceil(t.lichtAbklingen)} s` : "Rechtsklick";
      k.push({ x, y: platz(64), w, h: 64, titel: lichtTitel, unter: lichtUnter, aktiv: radius > 0 && t.lichtAbklingen <= 0, aktion: () => this.lichtSchalten(c) });
    }

    const kosten = sim.ausbauKosten(t);
    if (kosten !== null) {
      const optionen = t.stufe === 1 ? t.typ.stufe2 : t.typ.stufe3;
      optionen.forEach((o, i) => {
        k.push({
          x, y: platz(64), w, h: 64, titel: o.name, unter: `${o.text} · ${kosten}`,
          aktiv: sim.gluehwuermchen >= kosten, aktion: () => sim.ausbauen(c, i as 0 | 1),
        });
      });
    } else {
      const sp = t.typ.stufe3.find((o) => o.id === t.spezial);
      k.push({ x, y: platz(64), w, h: 64, titel: `Spezialisiert: ${sp?.name ?? ""}`, unter: sp?.text ?? "", aktiv: false, aktion: () => {} });
    }
    k.push({
      x, y: platz(64), w, h: 64, titel: "Verkaufen", unter: `+${sim.verkaufWert(t)} (${Math.round(VERKAUFS_ANTEIL * 100)} %)`,
      aktiv: true, aktion: () => { sim.verkaufe(c); this.auswahl = -1; },
    });
    k.push({ x, y: unten(56), w, h: 56, titel: "Fertig", unter: "Esc", aktiv: true, aktion: () => (this.auswahl = -1) });
    return k;
  }

  private turmInfo(t: Turm): string {
    const teile: string[] = [];
    if (t.typ.schaden > 0) teile.push(`Reichweite ${this.sim.reichweite(t).toFixed(1)}`);
    if (t.typ.art === "kommandant") teile.push(`Aura ${this.sim.reichweite(t)} Felder`);
    else if (this.sim.inAura(t)) teile.push("in der Aura");
    if (this.sim.lichtRadius(t) > 0) teile.push(`Licht ${this.sim.lichtRadius(t)}`);
    if (t.ausbau2) teile.push(t.typ.stufe2.find((o) => o.id === t.ausbau2)?.name ?? "");
    return teile.join(" · ");
  }

  // -------------------------------------------------------------- Zeichnen

  private layout(): void {
    const g = fitCanvas(this.ctx.canvas, this.ctx);
    this.skala = Math.min(g.width / GESAMT_B, g.height / GESAMT_H);
    this.versatzX = (g.width - GESAMT_B * this.skala) / 2;
    this.versatzY = (g.height - GESAMT_H * this.skala) / 2;
  }

  render(alpha: number): void {
    const jetzt = performance.now();
    this.bilder++;
    if (jetzt - this.fpsSeit >= 1000) {
      this.fps = Math.round((this.bilder * 1000) / (jetzt - this.fpsSeit));
      this.bilder = 0;
      this.fpsSeit = jetzt;
    }
    const ctx = this.ctx;
    this.layout();
    ctx.fillStyle = this.sim.karte.stimmung === "tag" ? TAG : NACHT;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    ctx.save();
    ctx.translate(this.versatzX, this.versatzY);
    ctx.scale(this.skala, this.skala);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, BREITE, KARTE_H);
    ctx.clip();

    this.zeichneGrund(ctx);
    this.zeichneDunkelheit(ctx);
    this.zeichneStimmung(ctx);
    if (this.lichtkarte) this.zeichneLichtkarte(ctx);
    this.zeichneHover(ctx);
    this.zeichneWege(ctx);
    this.zeichneFiguren(ctx, alpha);
    this.zeichneGeschosse(ctx);
    this.zeichneEffekte(ctx);
    this.zeichneHud(ctx);
    if (this.meldungZeit > 0) this.zeichneMeldung(ctx);
    ctx.restore();

    this.zeichneLeiste(ctx);
    const p = this.sim.phase;
    if (p === "sieg" || p === "niederlage" || this.pause) this.zeichneEnde(ctx);
    if (this.menue) this.zeichneMenue(ctx);
    ctx.restore();
  }

  // -------------------------------------------------------------- Hauptmenue

  private oeffneMenue(): void {
    this.menue = true;
    this.laeuft = this.sim.welle > 0 && this.sim.phase !== "sieg" && this.sim.phase !== "niederlage";
    this.menueKarte = this.kartenId;
    this.menueSchwierigkeit = this.schwierigkeit;
  }

  private spielen(): void {
    const gleich = this.menueKarte === this.kartenId && this.menueSchwierigkeit === this.schwierigkeit;
    this.schwierigkeit = this.menueSchwierigkeit;
    merke(SCHWIERIGKEIT_SCHLUESSEL, this.schwierigkeit);
    if (!gleich || !this.laeuft) this.waehleKarte(this.menueKarte);
    this.menue = false;
    this.pause = false;
  }

  private menueKnoepfe(): Array<{ x: number; y: number; w: number; h: number; aktion: () => void }> {
    const k: Array<{ x: number; y: number; w: number; h: number; aktion: () => void }> = [];
    KARTEN_REIHENFOLGE.forEach((id, i) => {
      k.push({ x: MENUE_LINKS + 16, y: 192 + i * 112, w: MENUE_BREITE - 32, h: 102, aktion: () => (this.menueKarte = id) });
    });
    const rx = GESAMT_B - MENUE_LINKS - MENUE_BREITE;
    (["leicht", "normal"] as const).forEach((sw, i) => {
      k.push({ x: rx + 16 + i * ((MENUE_BREITE - 40) / 2 + 8), y: 200, w: (MENUE_BREITE - 40) / 2, h: 58, aktion: () => (this.menueSchwierigkeit = sw) });
    });
    k.push({ x: rx + 16, y: 304, w: MENUE_BREITE - 32, h: 44, aktion: () => this.ton.schalteStumm() });
    const bw = 300;
    const bx = (GESAMT_B - bw) / 2;
    if (this.laeuft) {
      k.push({ x: bx - bw / 2 - 8, y: GESAMT_H - 104, w: bw, h: 64, aktion: () => { this.menue = false; } });
      k.push({ x: bx + bw / 2 + 8, y: GESAMT_H - 104, w: bw, h: 64, aktion: () => { this.laeuft = false; this.spielen(); } });
    } else {
      k.push({ x: bx, y: GESAMT_H - 104, w: bw, h: 64, aktion: () => this.spielen() });
    }
    return k;
  }

  private menueSchritt(): void {
    if (this.input.wasPressed("a")) {
      if (this.laeuft && this.menueKarte === this.kartenId && this.menueSchwierigkeit === this.schwierigkeit) this.menue = false;
      else this.spielen();
      return;
    }
    if (this.input.wasPressed("down") && this.laeuft) {
      this.menue = false;
      return;
    }
    if (this.input.wasPressed("left") || this.input.wasPressed("right")) {
      const i = KARTEN_REIHENFOLGE.indexOf(this.menueKarte);
      this.menueKarte = KARTEN_REIHENFOLGE[(i + 1) % KARTEN_REIHENFOLGE.length]!;
    }
    if (this.input.pointer.pressed && !this.rechts) {
      const { x, y } = this.zeiger();
      for (const b of this.menueKnoepfe()) {
        if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) {
          b.aktion();
          break;
        }
      }
    }
    this.rechts = false;
  }

  private zeichneMenue(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = NACHT;
    ctx.fillRect(0, 0, GESAMT_B, GESAMT_H);
    const hg = bildRoh("hauptmenue");
    if (hg) {
      // fuellend skalieren, mittig
      const s = Math.max(GESAMT_B / hg.naturalWidth, GESAMT_H / hg.naturalHeight);
      const w = hg.naturalWidth * s;
      const h = hg.naturalHeight * s;
      ctx.drawImage(hg, (GESAMT_B - w) / 2, (GESAMT_H - h) / 2, w, h);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = TEXT;
    ctx.font = `700 46px ${SERIF}`;
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 12;
    ctx.fillText("OpenTowerDefense", GESAMT_B / 2, 58);
    ctx.shadowBlur = 0;

    const zeiger = this.zeiger();
    const knoepfe = this.menueKnoepfe();
    const ueber = (b: { x: number; y: number; w: number; h: number }) =>
      zeiger.x >= b.x && zeiger.x < b.x + b.w && zeiger.y >= b.y && zeiger.y < b.y + b.h;
    const flaeche = (b: { x: number; y: number; w: number; h: number }, aktiv: boolean) => {
      ctx.fillStyle = aktiv ? "rgba(242, 163, 74, 0.2)" : ueber(b) ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.04)";
      ctx.strokeStyle = aktiv ? ORANGE : "rgba(233, 226, 213, 0.22)";
      ctx.lineWidth = aktiv ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 10);
      ctx.fill();
      ctx.stroke();
    };
    const tafel = (x: number, titel: string, h: number) => {
      ctx.fillStyle = "rgba(13, 22, 38, 0.86)";
      ctx.strokeStyle = RAND_FARBE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, 130, MENUE_BREITE, h, 14);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = ORANGE;
      ctx.font = `600 20px ${SERIF}`;
      ctx.fillText(titel, x + 18, 164);
    };

    // links: Karten
    tafel(MENUE_LINKS, "Karte wählen", 412);
    KARTEN_REIHENFOLGE.forEach((id, i) => {
      const b = knoepfe[i]!;
      const def = KARTEN_DEFS[id];
      flaeche(b, id === this.menueKarte);
      const vorschau = bildRoh(def.skin ? `${def.skin}/spielfeld` : "spielfeld");
      const vw = 150;
      const vh = 84;
      if (vorschau) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(b.x + 12, b.y + 9, vw, vh, 6);
        ctx.clip();
        ctx.drawImage(vorschau, b.x + 12, b.y + 9, vw, vh);
        ctx.restore();
      }
      ctx.textAlign = "left";
      ctx.fillStyle = TEXT;
      ctx.font = `600 19px ${SERIF}`;
      ctx.fillText(def.name, b.x + vw + 26, b.y + 34);
      ctx.fillStyle = TEXT_BLASS;
      ctx.font = `13px ${SANS}`;
      const teile = def.untertitel.split(", ");
      teile.forEach((t, z) => ctx.fillText(t, b.x + vw + 26, b.y + 58 + z * 18, b.w - vw - 36));
    });

    // rechts: Einstellungen und Tasten
    const rx = GESAMT_B - MENUE_LINKS - MENUE_BREITE;
    tafel(rx, "Einstellungen", 600);
    const n = KARTEN_REIHENFOLGE.length;
    ctx.font = `13px ${SANS}`;
    ctx.fillStyle = TEXT_BLASS;
    ctx.fillText("Schwierigkeit", rx + 18, 188);
    (["leicht", "normal"] as const).forEach((sw, i) => {
      const b = knoepfe[n + i]!;
      flaeche(b, sw === this.menueSchwierigkeit);
      ctx.textAlign = "center";
      ctx.fillStyle = TEXT;
      ctx.font = `600 16px ${SERIF}`;
      ctx.fillText(sw === "leicht" ? "Leicht" : "Normal", b.x + b.w / 2, b.y + 21);
      ctx.fillStyle = TEXT_BLASS;
      ctx.font = `11.5px ${SANS}`;
      ctx.fillText(sw === "leicht" ? "ein Eingang" : "2. Eingang ab Welle 15", b.x + b.w / 2, b.y + 41, b.w - 10);
    });
    const tonKnopf = knoepfe[n + 2]!;
    flaeche(tonKnopf, false);
    ctx.textAlign = "left";
    ctx.fillStyle = TEXT;
    ctx.font = `600 15px ${SANS}`;
    ctx.fillText(`Ton: ${this.ton.stumm ? "aus" : "an"}`, tonKnopf.x + 14, tonKnopf.y + 22);
    ctx.fillStyle = TEXT_BLASS;
    ctx.font = `12px ${SANS}`;
    ctx.textAlign = "right";
    ctx.fillText("Klick oder M", tonKnopf.x + tonKnopf.w - 14, tonKnopf.y + 22);

    ctx.textAlign = "left";
    ctx.fillStyle = ORANGE;
    ctx.font = `600 17px ${SERIF}`;
    ctx.fillText("Tastenkürzel", rx + 18, 384);
    const tasten: Array<[string, string]> = [
      ["Linksklick", "bauen / Turm wählen"],
      ["Rechtsklick", "Licht abdecken"],
      ["← →", "Turm wechseln"],
      ["Enter", "Welle starten"],
      ["Q", "Großer Quak"],
      ["L", "Lichtkarte"],
      ["M", "Ton an/aus"],
      ["Leertaste / P", "Pause"],
      ["Esc", "Auswahl weg / Menü"],
    ];
    tasten.forEach(([t, w], i) => {
      const y = 414 + i * 32;
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      ctx.beginPath();
      ctx.roundRect(rx + 16, y - 12, 118, 24, 6);
      ctx.fill();
      ctx.fillStyle = TEXT;
      ctx.font = `600 13px ${SANS}`;
      ctx.textAlign = "center";
      ctx.fillText(t, rx + 75, y);
      ctx.textAlign = "left";
      ctx.fillStyle = TEXT_BLASS;
      ctx.font = `13px ${SANS}`;
      ctx.fillText(w, rx + 146, y, MENUE_BREITE - 160);
    });

    // unten: Spielen / Weiter
    const unten = knoepfe.slice(n + 3);
    const titel = this.laeuft ? ["Weiter", "Neues Spiel"] : ["Spielen"];
    const unter = this.laeuft ? ["Esc", "mit der gewählten Karte"] : ["Enter"];
    unten.forEach((b, i) => {
      ctx.fillStyle = i === 0 ? (ueber(b) ? "#f6b45e" : ORANGE) : ueber(b) ? "#2b3d5a" : "#172336";
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 14);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = i === 0 ? "#1a1208" : TEXT;
      ctx.font = `700 24px ${SERIF}`;
      ctx.fillText(titel[i]!, b.x + b.w / 2, b.y + 26);
      ctx.font = `12px ${SANS}`;
      ctx.fillText(unter[i]!, b.x + b.w / 2, b.y + 48);
    });
    ctx.restore();
  }

  private zeichneGrund(ctx: CanvasRenderingContext2D): void {
    const grund = bild("spielfeld");
    if (grund) ctx.drawImage(grund, 0, 0, BREITE, KARTE_H);
    else {
      ctx.fillStyle = "#22402f";
      ctx.fillRect(0, 0, BREITE, KARTE_H);
    }
  }

  /** Blaue Stunde: alles etwas dunkler, um jedes Licht ein warmer Kreis. */
  private zeichneDunkelheit(ctx: CanvasRenderingContext2D): void {
    if (this.sim.karte.stimmung === "tag") {
      this.zeichneWintertag(ctx);
      return;
    }
    if (!this.dunkel) {
      if (typeof document === "undefined") return;
      this.dunkel = document.createElement("canvas");
      this.dunkel.width = BREITE / 2;
      this.dunkel.height = KARTE_H / 2;
    }
    const d = this.dunkel.getContext("2d")!;
    d.globalCompositeOperation = "source-over";
    d.clearRect(0, 0, this.dunkel.width, this.dunkel.height);
    d.fillStyle = "rgba(4, 8, 24, 0.3)";
    d.fillRect(0, 0, this.dunkel.width, this.dunkel.height);
    d.globalCompositeOperation = "destination-out";
    const loch = (x: number, y: number, r: number, staerke: number) => {
      const gr = d.createRadialGradient(x / 2, y / 2, 0, x / 2, y / 2, r / 2);
      gr.addColorStop(0, `rgba(0,0,0,${staerke})`);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      d.fillStyle = gr;
      d.fillRect(x / 2 - r / 2, y / 2 - r / 2, r, r);
    };
    const flamme = this.laternenFlackern();
    loch(this.laterneX, this.laterneY + 20, 150 * flamme, 0.95);
    const lichter: Array<[number, number, number]> = [];
    for (const t of this.sim.turm) {
      if (!t || !this.sim.leuchtet(t)) continue;
      const m = mitte(t.zelle);
      const r = (this.sim.lichtRadius(t) + 0.6) * FELD;
      loch(m.x, m.y, r, 0.9);
      lichter.push([m.x, m.y - FELD * 0.7, r]);
    }
    ctx.drawImage(this.dunkel, 0, 0, BREITE, KARTE_H);

    // warmer Schein obendrauf
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const schein = (x: number, y: number, r: number, a: number) => {
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(255, 170, 80, ${a})`);
      gr.addColorStop(1, "rgba(255, 170, 80, 0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    schein(this.laterneX, this.laterneY, 120 * flamme, 0.32 * flamme);
    for (const [x, y, r] of lichter) schein(x, y + FELD * 0.7, r, 0.16);
    ctx.restore();
  }

  /** 1 = volle Laterne; flackert staerker, je weniger Flammen uebrig sind */
  private laternenFlackern(): number {
    const anteil = Math.max(0, this.sim.flammen) / 20;
    const t = this.sim.zeit + performance.now() / 1000;
    const unruhe = (1 - Math.min(1, anteil)) * 0.25 + 0.03;
    return Math.max(0.15, (0.45 + 0.55 * Math.min(1, anteil)) * (1 + Math.sin(t * 11) * unruhe * Math.sin(t * 3.7)));
  }

  private zeichneLichtkarte(ctx: CanvasRenderingContext2D): void {
    const licht = this.sim.netz.licht;
    ctx.font = `600 12px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let c = 0; c < licht.length; c++) {
      const h = licht[c]!;
      if (h === 0) continue;
      const x = (c % SPALTEN) * FELD;
      const y = Math.floor(c / SPALTEN) * FELD;
      ctx.fillStyle = `rgba(255, 160, 60, ${0.08 + h * 0.08})`;
      ctx.fillRect(x, y, FELD, FELD);
      ctx.fillStyle = "rgba(255, 230, 190, 0.85)";
      ctx.fillText(String(h), x + FELD / 2, y + FELD / 2);
    }
    ctx.strokeStyle = "rgba(255, 220, 160, 0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= SPALTEN; x++) {
      ctx.moveTo(x * FELD + 0.5, 0);
      ctx.lineTo(x * FELD + 0.5, KARTE_H);
    }
    for (let y = 0; y <= ZEILEN; y++) {
      ctx.moveTo(0, y * FELD + 0.5);
      ctx.lineTo(BREITE, y * FELD + 0.5);
    }
    ctx.stroke();
  }

  private hoverFeld(): number {
    const { x, y } = this.zeiger();
    if (y >= KARTE_H) return -1;
    return feldVon(x, y);
  }

  private zeichneHover(ctx: CanvasRenderingContext2D): void {
    const sim = this.sim;
    if (this.fehlerZeit > 0 && this.fehlerFeld >= 0) {
      const x = (this.fehlerFeld % SPALTEN) * FELD;
      const y = Math.floor(this.fehlerFeld / SPALTEN) * FELD;
      ctx.fillStyle = ROT;
      ctx.globalAlpha = (this.fehlerZeit / 0.5) * 0.6;
      ctx.fillRect(x, y, FELD, FELD);
      ctx.globalAlpha = 1;
    }
    // Auswahl: Reichweite und Licht
    const gewaehlt = this.auswahl >= 0 ? sim.turm[this.auswahl] : null;
    if (gewaehlt) this.zeichneKreise(ctx, gewaehlt.zelle, sim.reichweite(gewaehlt), sim.lichtRadius(gewaehlt), gewaehlt.typ.schaden > 0 || gewaehlt.typ.art === "kommandant");

    const c = this.hoverFeld();
    this.vorschauNetz = null;
    if (c < 0 || this.auswahl >= 0 || sim.phase === "sieg" || sim.phase === "niederlage") return;
    if (sim.turm[c]) {
      const x = (c % SPALTEN) * FELD;
      const y = Math.floor(c / SPALTEN) * FELD;
      ctx.strokeStyle = "rgba(241, 236, 226, 0.6)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, FELD - 4, FELD - 4);
      return;
    }
    const verbot = sim.bauverbot(c, this.werkzeug);
    if (verbot === "gelaende" || verbot === "besetzt") return;
    const x = (c % SPALTEN) * FELD;
    const y = Math.floor(c / SPALTEN) * FELD;
    const typ = TUERME[this.werkzeug]!;
    ctx.fillStyle = verbot ? "rgba(229, 72, 77, 0.35)" : "rgba(127, 209, 139, 0.22)";
    ctx.fillRect(x, y, FELD, FELD);
    ctx.strokeStyle = verbot ? ROT : "rgba(241, 236, 226, 0.7)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, FELD - 2, FELD - 2);
    if (verbot === "blockiert") return;
    this.zeichneKreise(ctx, c, typ.reichweite, typ.licht, typ.schaden > 0 || typ.art === "kommandant");
    const schluessel = `${c}:${this.werkzeug}:${sim.wegVersion}:${sim.phase}`;
    if (schluessel !== this.vorschauSchluessel) {
      this.vorschauSchluessel = schluessel;
      this.vorschauCache = sim.berechneNetz({ zelle: c, radius: typ.licht });
    }
    this.vorschauNetz = this.vorschauCache;
  }

  private vorschauCache: Wegnetz | null = null;

  private zeichneKreise(ctx: CanvasRenderingContext2D, c: number, reichweite: number, licht: number, zeigeReichweite: boolean): void {
    const m = mitte(c);
    if (licht > 0) {
      ctx.strokeStyle = "rgba(242, 163, 74, 0.55)";
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, licht * FELD, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (zeigeReichweite) {
      ctx.strokeStyle = "rgba(241, 236, 226, 0.4)";
      ctx.fillStyle = "rgba(241, 236, 226, 0.05)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, reichweite * FELD, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  /** Punktlinien: der Weg jedes Gegnertyps der naechsten (oder laufenden) Welle. */
  private zeichneWege(ctx: CanvasRenderingContext2D): void {
    const sim = this.sim;
    const netz = this.vorschauNetz ?? sim.netz;
    const arten = sim.artenDerWelle();
    const wege = new Set<WegArt>();
    let falter = false;
    for (const a of arten) {
      if (a === "falter") falter = true;
      else if (a === "wiesel") wege.add("wiesel");
      else if (a === "molch") wege.add("molch");
      else wege.add("kurz");
    }
    const alpha = this.vorschauNetz ? 0.95 : sim.phase === "bau" ? 0.75 : 0.35;
    let versatz = -4;
    for (const w of wege) {
      for (const pfad of sim.pfade(netz, w)) this.punktlinie(ctx, pfad.map((c) => mitte(c)), (sim.karte.stimmung === "tag" ? WEG_FARBE_TAG : WEG_FARBE)[w], alpha, versatz);
      versatz += 4;
    }
    if (falter) {
      const z = mitte(sim.ziel);
      for (const s of sim.aktiveStarts()) this.punktlinie(ctx, [mitte(s), z], FALTER_FARBE, alpha * 0.8, 0);
    }
  }

  private punktlinie(ctx: CanvasRenderingContext2D, punkte: Array<{ x: number; y: number }>, farbe: string, alpha: number, versatz: number): void {
    if (punkte.length < 2) return;
    ctx.fillStyle = farbe;
    ctx.globalAlpha = alpha;
    const abstand = 11;
    let rest = 0;
    for (let i = 1; i < punkte.length; i++) {
      const a = punkte[i - 1]!;
      const b = punkte[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let s = rest;
      while (s < len) {
        const p = s / len;
        ctx.beginPath();
        ctx.arc(a.x + (b.x - a.x) * p + versatz, a.y + (b.y - a.y) * p + versatz, 2.4, 0, Math.PI * 2);
        ctx.fill();
        s += abstand;
      }
      rest = s - len;
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------- Figuren

  private zeichneFiguren(ctx: CanvasRenderingContext2D, alpha: number): void {
    const liste: Array<{ y: number; male: () => void }> = [];
    for (const p of this.sim.karte.props) {
      const m = mitte(p.zelle);
      const fuss = m.y + FELD * 0.38;
      liste.push({ y: fuss, male: () => (p.art === "nest" ? this.zeichneNest(ctx, m.x, fuss) : this.sprite(ctx, `props/${p.art}`, m.x, fuss)) });
    }
    for (const t of this.sim.turm) {
      if (!t) continue;
      const m = mitte(t.zelle);
      liste.push({ y: m.y + FELD * 0.42, male: () => this.zeichneTurm(ctx, t) });
    }
    for (const g of this.sim.gegner) {
      const x = g.vorherX + (g.x - g.vorherX) * alpha;
      const y = g.vorherY + (g.y - g.vorherY) * alpha;
      liste.push({ y: y + (g.typ.fliegt ? FELD : 0), male: () => this.zeichneGegner(ctx, g, x, y) });
    }
    liste.sort((a, b) => a.y - b.y);
    for (const e of liste) e.male();
  }

  /** Zeichnet ein Bild mit dem Ankerpunkt unten in der Mitte. */
  private sprite(ctx: CanvasRenderingContext2D, name: string, x: number, fuss: number, skala = 1): { w: number; h: number } | null {
    const img = bild(name);
    if (!img) return null;
    const w = (img.naturalWidth / 2) * skala;
    const h = (img.naturalHeight / 2) * skala;
    ctx.drawImage(img, x - w / 2, fuss - h, w, h);
    return { w, h };
  }

  /** Nebelschwaden um den Waechter und dunkle Faeden zu den Tuermen, deren Licht er schluckt */
  private zeichneNebel(ctx: CanvasRenderingContext2D, g: Gegner, x: number, y: number): void {
    const t = performance.now() / 1000;
    const r = FELD * (g.typ.schlucktLicht + 0.5);
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const w = t * 0.4 + (i * Math.PI * 2) / 9;
      const d = r * (0.55 + 0.25 * Math.sin(t * 0.9 + i));
      const gr = ctx.createRadialGradient(x + Math.cos(w) * d, y + Math.sin(w) * d * 0.6, 0, x + Math.cos(w) * d, y + Math.sin(w) * d * 0.6, FELD * 0.7);
      gr.addColorStop(0, "rgba(170, 185, 215, 0.22)");
      gr.addColorStop(1, "rgba(170, 185, 215, 0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x - r - FELD, y - r - FELD, 2 * (r + FELD), 2 * (r + FELD));
    }
    for (const turm of this.sim.turm) {
      if (!turm || !turm.verschluckt || this.sim.lichtRadius(turm) <= 0) continue;
      const m = mitte(turm.zelle);
      ctx.strokeStyle = `rgba(30, 40, 70, ${0.45 + Math.sin(t * 6 + turm.zelle) * 0.15})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y - FELD * 0.8);
      ctx.quadraticCurveTo((m.x + x) / 2 + Math.sin(t * 3) * 14, (m.y + y) / 2 - 30, x, y - FELD * 0.6);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Wie sprite(), aber in der Hoehe gestaucht (positiv) oder gestreckt (negativ) */
  private spriteGestaucht(ctx: CanvasRenderingContext2D, name: string, x: number, fuss: number, skala: number, stauch: number): { w: number; h: number } | null {
    const img = bild(name);
    if (!img) return null;
    const w = (img.naturalWidth / 2) * skala * (1 + stauch);
    const h = (img.naturalHeight / 2) * skala * (1 - stauch);
    ctx.drawImage(img, x - w / 2, fuss - h, w, h);
    return { w, h };
  }

  private zeichneNest(ctx: CanvasRenderingContext2D, x: number, fuss: number): void {
    const anteil = Math.max(0, this.sim.flammen) / 20;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const gr = ctx.createRadialGradient(x, fuss - 16, 0, x, fuss - 16, 46);
    gr.addColorStop(0, `rgba(255, 170, 80, ${0.45 * Math.min(1, anteil)})`);
    gr.addColorStop(1, "rgba(255, 170, 80, 0)");
    ctx.fillStyle = gr;
    ctx.fillRect(x - 46, fuss - 62, 92, 92);
    ctx.restore();
    // je weniger Flammen, desto unruhiger das Nest
    const zittern = (1 - Math.min(1, anteil)) * 2.5 * Math.sin(performance.now() / 45);
    this.sprite(ctx, "ziel/nest", x + zittern, fuss);
  }

  private zeichneTurm(ctx: CanvasRenderingContext2D, t: Turm): void {
    const m = mitte(t.zelle);
    const fuss = m.y + FELD * 0.42;
    const zeit = this.sim.zeit + performance.now() / 1000;
    // Bau und Ausbau: kurz aufploppen (Ueberschwinger), dann ruhig
    const pop = t.alter < 0.4 ? 1 + Math.sin((t.alter / 0.4) * Math.PI) * 0.18 - (1 - t.alter / 0.4) * 0.25 : 1;
    ctx.save();
    ctx.translate(m.x, fuss);
    ctx.scale(pop, 2 - pop);
    ctx.translate(-m.x, -fuss);
    const sockel = this.sprite(ctx, `tuerme/${t.typ.sockel}`, m.x, fuss);
    const hoehe = sockel?.h ?? FELD;
    if (!sockel) {
      ctx.fillStyle = t.typ.farbe;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    if (t.typ.geschuetz) this.zeichneGeschuetz(ctx, t, m.x, m.y);

    // Ente: schaut zum Ziel oder dorthin, wo zuletzt eins war; atmet, wippt beim Schuss, huepft beim Quak
    const richtung = ansicht(Math.cos(t.blick), Math.sin(t.blick));
    const name = `${t.typ.ente}_${richtung}`;
    const wipp = t.wippen > 0 ? Math.sin((t.wippen / 0.18) * Math.PI) * 4 : 0;
    const huepf = t.quak > 0 ? Math.abs(Math.sin((t.quak / 0.9) * Math.PI * 3)) * 9 : 0;
    const atmen = Math.sin(zeit * 2.2 + t.zelle) * 0.025;
    const daneben = !!t.typ.enteDaneben;
    const enteFuss = daneben ? fuss + 4 + wipp - huepf : fuss - hoehe * (1 - (STANDFLAECHE[t.typ.sockel] ?? 0.2)) + wipp - huepf;
    const enteX = daneben ? m.x + 21 : m.x;
    const groesse = daneben ? 0.4 : 0.5;
    const img = t.typ.ente ? bild(`enten/${name}`) : null;
    if (img) {
      const w = img.naturalWidth * groesse;
      const h = img.naturalHeight * groesse;
      const hy = h * (1 + atmen);
      const wx = w * (1 - atmen * 0.6);
      ctx.drawImage(img, enteX - wx / 2, enteFuss - hy, wx, hy);
      this.zeichneOutfit(ctx, t, name, enteX - wx / 2, enteFuss - hy, wx, hy);
    }
    ctx.restore();

    // Klappe vor dem Licht / vom Nebel verschluckt
    if (this.sim.lichtRadius(t) > 0 && !this.sim.leuchtet(t)) {
      ctx.fillStyle = t.verschluckt ? "rgba(169, 188, 220, 0.85)" : "rgba(10, 14, 24, 0.85)";
      ctx.beginPath();
      ctx.arc(m.x + 16, enteFuss - 34, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // Aura des Kommandanten: ganz leiser blauer Ring
    if (t.typ.art === "kommandant") {
      const r = this.sim.reichweite(t) * FELD;
      ctx.strokeStyle = `rgba(143, 179, 217, ${0.18 + Math.sin(zeit * 2) * 0.06})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 7]);
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, r, r * 0.92, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Ausbau gerade gekauft: Funkeln
    if (t.stufe > 1 && t.alter < 0.8) {
      const p = t.alter / 0.8;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 8; i++) {
        const w = (i / 8) * Math.PI * 2 + p * 2;
        const r = 12 + p * 26;
        ctx.fillStyle = `rgba(255, 220, 140, ${1 - p})`;
        ctx.beginPath();
        ctx.arc(m.x + Math.cos(w) * r, enteFuss - 22 + Math.sin(w) * r * 0.6, 2.5 * (1 - p) + 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // Fackelstrahl, beim Kettenstrahl als zuckende Blitze zu den weiteren Zielen
    if (t.typ.art === "fackel" && t.ziel && t.ziel.leben > 0 && this.sim.phase === "welle") {
      const w = this.zeigt(t);
      const von = t.typ.geschuetz === "schuessel" ? { x: m.x + Math.cos(w) * 10, y: m.y - 37 + Math.sin(w) * 5 } : { x: m.x, y: enteFuss - 22 };
      const z = t.ziel;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      const staerke = t.aufladung / 3;
      ctx.strokeStyle = `rgba(255, 170, 60, ${0.25 + staerke * 0.25})`;
      ctx.lineWidth = 6 + staerke * 8;
      ctx.beginPath();
      ctx.moveTo(von.x, von.y);
      ctx.lineTo(z.x, z.y - 8);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 236, 190, ${0.7 + staerke * 0.3})`;
      ctx.lineWidth = 1.5 + staerke * 2.5;
      ctx.stroke();
      this.glut(ctx, z.x, z.y - 8, 8 + staerke * 10, 0.5 + staerke * 0.4);
      let vorher = { x: z.x, y: z.y - 8 };
      t.kette.forEach((k, i) => {
        const nach = { x: k.x, y: k.y - 8 };
        this.blitz(ctx, vorher, nach, zeit * 30 + i * 7 + t.zelle, 0.95 - i * 0.2, 4 - i);
        this.glut(ctx, nach.x, nach.y, 10 - i * 2, 0.7);
        vorher = nach;
      });
      ctx.restore();
    }
    if (t.zelle === this.auswahl) {
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(m.x, fuss - 4, FELD * 0.45, FELD * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** Halstuch ab Stufe 2, Hut der Spezialisierung ab Stufe 3 */
  private zeichneOutfit(ctx: CanvasRenderingContext2D, t: Turm, name: string, x: number, y: number, w: number, h: number): void {
    if (t.stufe < 2) return;
    const kopf = KOPF[name];
    if (!kopf) return;
    const kx = x + kopf[0] * w;
    const ky = y + kopf[1] * h;
    const hinten = name.endsWith("_oben");
    const tuch = bild(`outfit/${TUCH[t.typ.art] ?? "tuch_rot"}`);
    if (tuch && !hinten) {
      const tw = w * 0.42;
      const th = (tuch.naturalHeight / tuch.naturalWidth) * tw;
      ctx.drawImage(tuch, kx - tw / 2, ky + h * 0.34, tw, th);
    }
    if (t.stufe < 3 || !t.spezial) return;
    const hut = bild(`outfit/hut_${t.spezial}`);
    if (!hut) return;
    const hw = w * (t.spezial === "glutkranz" ? 0.48 : 0.56);
    const hh = (hut.naturalHeight / hut.naturalWidth) * hw;
    ctx.drawImage(hut, kx - hw / 2, ky - hh * 0.62, hw, hh);
  }

  /** Zuckender Blitz zwischen zwei Punkten */
  private blitz(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, saat: number, alpha: number, breite: number): void {
    const stuecke = 6;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const punkte: Array<[number, number]> = [[a.x, a.y]];
    const s = Math.floor(saat / 4);
    for (let i = 1; i < stuecke; i++) {
      const versatz = (Math.sin(s * 12.9898 + i * 78.233) * 43758.5453 % 1) * 14;
      punkte.push([a.x + (dx * i) / stuecke + nx * versatz, a.y + (dy * i) / stuecke + ny * versatz]);
    }
    punkte.push([b.x, b.y]);
    for (const [farbe, w] of [[`rgba(150, 200, 255, ${alpha * 0.45})`, breite * 2.5], [`rgba(235, 245, 255, ${alpha})`, breite * 0.7]] as const) {
      ctx.strokeStyle = farbe;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(punkte[0]![0], punkte[0]![1]);
      for (const [px, py] of punkte) ctx.lineTo(px, py);
      ctx.stroke();
    }
  }

  private glut(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255, 230, 170, ${a})`);
    gr.addColorStop(1, "rgba(255, 150, 60, 0)");
    ctx.fillStyle = gr;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  private zeichneGegner(ctx: CanvasRenderingContext2D, g: Gegner, x: number, y: number): void {
    const skala = g.typ.groesse / (GESPEICHERTE_GROESSE[g.typ.bild] ?? g.typ.groesse);
    const zeit = this.sim.zeit;
    const steif = g.starre > 0;
    // Laufen: huepfen und dabei leicht stauchen; Falter flattern
    const takt = zeit * (g.typ.fliegt ? 6 : 4 + g.typ.tempo * 3) + g.id;
    const wipp = steif ? 0 : g.typ.fliegt ? Math.sin(takt) * 3 : Math.abs(Math.sin(takt)) * 2.5;
    const stauch = steif || g.typ.fliegt ? 0 : (Math.abs(Math.cos(takt)) - 0.5) * 0.08;
    const fuss = g.typ.fliegt ? y + FELD * 0.05 - wipp : y + FELD * 0.25 - wipp;
    ctx.globalAlpha = Math.min(1, g.alter / 0.6);
    if (!g.typ.fliegt) {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.ellipse(x, y + FELD * 0.25, 12 * g.typ.groesse / 0.75, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (g.typ.fliegt) {
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(x, y + FELD * 0.35, 12, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (g.typ.schlucktLicht > 0) this.zeichneNebel(ctx, g, x, y);
    const name = `gegner/${g.typ.bild}_${g.richtung}`;
    const s = this.spriteGestaucht(ctx, name, x, fuss, skala, stauch);
    if (s && (g.blitz > 0 || steif)) {
      // Treffer: kurz hell aufblitzen; erstarrt: eisblau
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = steif ? 0.45 : (g.blitz / 0.12) * 0.7;
      this.spriteGestaucht(ctx, name, x, fuss, skala, stauch);
      ctx.restore();
    }
    if (steif) {
      ctx.strokeStyle = `rgba(190, 225, 255, ${Math.min(1, g.starre * 2)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const w = zeit * 2 + (i * Math.PI * 2) / 3;
        const sx = x + Math.cos(w) * 16;
        const sy = fuss - (s?.h ?? 20) * 0.5 + Math.sin(w) * 6;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          ctx.moveTo(sx - Math.cos(a) * 4, sy - Math.sin(a) * 4);
          ctx.lineTo(sx + Math.cos(a) * 4, sy + Math.sin(a) * 4);
        }
        ctx.stroke();
      }
    }
    if (!s) {
      ctx.fillStyle = g.typ.farbe;
      ctx.beginPath();
      ctx.arc(x, y, 10 * g.typ.groesse / 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const anteil = Math.max(0, g.leben / g.maxLeben);
    if (anteil < 1) {
      const h = s?.h ?? 20;
      const breite = Math.max(24, g.typ.groesse * 36);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x - breite / 2, fuss - h - 6, breite, 4);
      ctx.fillStyle = g.bremse < 1 ? "#9fd3ec" : "#7fd18b";
      ctx.fillRect(x - breite / 2, fuss - h - 6, breite * anteil, 4);
    }
  }

  private zeichneGeschosse(ctx: CanvasRenderingContext2D): void {
    for (const s of this.sim.geschosse) {
      if (s.zeit < 0) continue;
      if (s.art === "lehm") {
        const p = Math.min(1, s.zeit / s.dauer);
        const bogen = Math.sin(p * Math.PI) * FELD * 0.9;
        if (s.turm.typ.id === "schneeball") this.schneeball(ctx, s.x, s.y - bogen, 6.5);
        else this.icon(ctx, "icons/lehmkugel", s.x, s.y - bogen, 16, 0);
      } else if (s.turm.typ.id === "eiszapfen") {
        this.eiszapfen(ctx, s.x, s.y, Math.atan2(s.zielY - s.vonY, s.zielX - s.vonX));
      } else {
        this.icon(ctx, "icons/samen", s.x, s.y, 13, Math.atan2(s.zielY - s.y, s.zielX - s.x));
      }
    }
  }

  private winkelAnzeige = new WeakMap<Turm, number>();

  /** Angezeigter Winkel des Geschuetzes: dreht weich zum Ziel */
  private zeigt(t: Turm): number {
    let w = this.winkelAnzeige.get(t) ?? t.blick;
    let d = t.blick - w;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    w += d * 0.25;
    this.winkelAnzeige.set(t, w);
    return w;
  }

  /** Wurfarm am Iglu, Eiszapfen-Armbrust, Waermeschuessel: im Code gezeichnet, drehen sich zum Ziel */
  private zeichneGeschuetz(ctx: CanvasRenderingContext2D, t: Turm, mx: number, my: number): void {
    const w = this.zeigt(t);
    const cos = Math.cos(w);
    const sin = Math.sin(w);
    const holz = "#8a5530";
    const holzDunkel = "#5a3519";
    const schuss = t.wippen > 0 ? t.wippen / 0.18 : 0; // 1 direkt nach dem Schuss, dann 0
    ctx.save();
    ctx.lineCap = "round";
    if (t.typ.geschuetz === "wurfarm") {
      const px = mx + 16;
      const py = my - 11;
      // Halterung am Iglu
      ctx.fillStyle = holzDunkel;
      ctx.beginPath();
      ctx.roundRect(px - 5, py - 3, 10, 9, 2);
      ctx.fill();
      ctx.fillStyle = holz;
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
      // Arm: ruht flach, schnellt beim Wurf hoch
      const lang = 20 * (1 - schuss * 0.35);
      const hoch = 4 + schuss * 12;
      const ex = px + cos * lang;
      const ey = py + sin * lang * 0.6 - hoch;
      ctx.strokeStyle = holzDunkel;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.strokeStyle = holz;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      // Loeffel, geladen mit Schneeball, solange nicht gerade geworfen
      ctx.fillStyle = holzDunkel;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 6.5, 4, w, 0, Math.PI * 2);
      ctx.fill();
      if (schuss === 0) this.schneeball(ctx, ex, ey - 3, 4.6, false);
    } else if (t.typ.geschuetz === "armbrust") {
      const px = mx;
      const py = my - 33;
      ctx.fillStyle = "#7a4a28";
      ctx.beginPath();
      ctx.ellipse(px, py + 1, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#9a6a42";
      ctx.beginPath();
      ctx.ellipse(px, py, 9.5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(px, py - 3);
      ctx.scale(1, 0.75);
      ctx.rotate(w);
      // Schaft
      ctx.fillStyle = holzDunkel;
      ctx.fillRect(-9, -2, 18, 4);
      ctx.fillStyle = holz;
      ctx.fillRect(-9, -1.2, 18, 2.4);
      // Bogen vorne, Sehne gespannt (beim Schuss nach vorn geschnellt)
      const sehne = 2 + (1 - schuss) * 5;
      ctx.strokeStyle = "#cfe9f7";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, -11);
      ctx.quadraticCurveTo(11, 0, 4, 11);
      ctx.stroke();
      ctx.strokeStyle = "#3f6f9a";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = "rgba(240, 240, 230, 0.9)";
      ctx.beginPath();
      ctx.moveTo(4, -11);
      ctx.lineTo(4 - sehne, 0);
      ctx.lineTo(4, 11);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      // eingelegter Eiszapfen
      if (schuss === 0) this.eiszapfen(ctx, px + cos * 5, py - 3 + sin * 3.75, Math.atan2(sin * 0.75, cos));
    } else if (t.typ.geschuetz === "schuessel") {
      const px = mx;
      const py = my - 24;
      // Drehteller und Pfosten
      ctx.fillStyle = "#6b3a1c";
      ctx.beginPath();
      ctx.ellipse(px, py, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3a3f47";
      ctx.fillRect(px - 2, py - 13, 4, 13);
      // Schuessel: Ellipse quer zur Blickrichtung, nach vorn gekippt
      const cx = px + cos * 3;
      const cy = py - 14 + sin * 1.5;
      const verlauf = ctx.createLinearGradient(cx - cos * 6, cy - sin * 6, cx + cos * 6, cy + sin * 6);
      verlauf.addColorStop(0, "#7a3d18");
      verlauf.addColorStop(1, "#e08a4a");
      ctx.fillStyle = verlauf;
      ctx.strokeStyle = "#4a2410";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 5 + Math.abs(sin) * 2, 12, w, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Innenseite leuchtet beim Strahlen
      const an = t.ziel && t.ziel.leben > 0 && this.sim.phase === "welle";
      ctx.fillStyle = an ? "rgba(255, 200, 120, 0.95)" : "#f0a868";
      ctx.beginPath();
      ctx.ellipse(cx + cos * 1.5, cy + sin * 1, 2.5, 8, w, 0, Math.PI * 2);
      ctx.fill();
      // Empfaenger-Stab nach vorn
      ctx.strokeStyle = "#3a3f47";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + cos * 9, cy + sin * 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  private schneeball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, schatten = true): void {
    if (schatten) {
      ctx.fillStyle = "rgba(20, 40, 70, 0.18)";
      ctx.beginPath();
      ctx.ellipse(x, y + r + 6, r, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f7fbff";
    ctx.strokeStyle = "#5d7fa6";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#cfe0f2";
    ctx.beginPath();
    ctx.arc(x + r * 0.3, y + r * 0.3, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Eiszapfen als Pfeil: Spitze voraus, kleine Eisfedern hinten */
  private eiszapfen(ctx: CanvasRenderingContext2D, x: number, y: number, winkel: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(winkel);
    ctx.fillStyle = "#e6f6ff";
    ctx.strokeStyle = "#3f6f9a";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-6, -3.2);
    ctx.lineTo(-11, 0);
    ctx.lineTo(-6, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#9fd3f0";
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-14, -5);
    ctx.lineTo(-11, 0);
    ctx.lineTo(-14, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private icon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, hoehe: number, winkel: number): void {
    const img = bild(name);
    if (!img) {
      ctx.fillStyle = "#c98b55";
      ctx.beginPath();
      ctx.arc(x, y, hoehe / 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const w = (img.naturalWidth / img.naturalHeight) * hoehe;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(winkel);
    ctx.drawImage(img, -w / 2, -hoehe / 2, w, hoehe);
    ctx.restore();
  }

  private zeichneEffekte(ctx: CanvasRenderingContext2D): void {
    for (const e of this.sim.effekte) {
      const p = e.zeit / e.dauer;
      if (e.art === "spritzer") {
        ctx.fillStyle = this.sim.karte.stimmung === "tag" ? `rgba(240, 247, 255, ${1 - p})` : `rgba(140, 92, 52, ${1 - p})`;
        for (let i = 0; i < 6; i++) {
          const w = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(w) * p * 22, e.y + Math.sin(w) * p * 12 - 6, 3 * (1 - p) + 1, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (e.art === "prall") {
        ctx.strokeStyle = `rgba(220, 225, 235, ${1 - p})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y - 10, 4 + p * 8, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.art === "beute") {
        // Gluehwuermchen fliegt zur Anzeige oben links
        const zx = 44;
        const zy = 34;
        const k = p * p;
        const x = e.x + (zx - e.x) * k;
        const y = e.y - 20 + (zy - (e.y - 20)) * k - Math.sin(p * Math.PI) * 40;
        ctx.globalAlpha = 1 - p * 0.3;
        this.icon(ctx, "icons/gluehwuermchen", x, y, 18, 0);
        if (p < 0.5) {
          ctx.fillStyle = "#ffe08a";
          ctx.font = `700 14px ${SANS}`;
          ctx.textAlign = "center";
          ctx.fillText(`+${e.menge}`, e.x, e.y - 30 - p * 20);
        }
        ctx.globalAlpha = 1;
      } else if (e.art === "flamme") {
        // Flamme verlaesst die Laterne und fliegt zur Flammen-Anzeige oben links
        const k = p * p * (3 - 2 * p);
        const fx = this.laterneX + (FLAMMEN_X - this.laterneX) * k;
        const fy = this.laterneY - 20 + (FLAMMEN_Y - (this.laterneY - 20)) * k - Math.sin(p * Math.PI) * 90;
        ctx.globalAlpha = p < 0.85 ? 1 : (1 - p) / 0.15;
        this.icon(ctx, "icons/flamme", fx, fy, 30 - p * 8, Math.sin(p * 20) * 0.2);
        ctx.globalAlpha = Math.max(0, 1 - p * 1.6);
        ctx.fillStyle = ROT;
        ctx.font = `700 22px ${SANS}`;
        ctx.textAlign = "center";
        ctx.fillText(`−${e.menge}`, this.laterneX + 30, this.laterneY - 46 - p * 30);
        ctx.globalAlpha = 1;
      } else if (e.art === "tod") {
        // Rauchwoelkchen und ein paar Funken
        const r = FELD * 0.35 * e.menge / 0.75;
        for (let i = 0; i < 7; i++) {
          const w = (i / 7) * Math.PI * 2 + e.x;
          ctx.fillStyle = `rgba(200, 205, 220, ${0.5 * (1 - p)})`;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(w) * r * (0.4 + p), e.y - 10 + Math.sin(w) * r * 0.5 * (0.4 + p) - p * 10, (5 + 4 * p) * (1 - p * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        this.glut(ctx, e.x, e.y - 10, 18 * (1 - p), 0.6 * (1 - p));
        ctx.restore();
      } else if (e.art === "quak") {
        // Schallringe und eine Sprechblase
        ctx.strokeStyle = `rgba(190, 215, 245, ${0.7 * (1 - p)})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 2; i++) {
          const q = Math.min(1, p * 1.4 + i * 0.25);
          ctx.beginPath();
          ctx.ellipse(e.x, e.y - 20, 10 + q * FELD * 1.4, (10 + q * FELD * 1.4) * 0.6, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (p < 0.8) {
          const text = e.menge ? "QUAAAK!" : "Quak!";
          ctx.font = `700 ${e.menge ? 16 : 13}px ${SANS}`;
          const w = ctx.measureText(text).width + 14;
          const bx = e.x + 6;
          const by = e.y - FELD * 1.75 - p * 10;
          ctx.globalAlpha = Math.min(1, (0.8 - p) * 5);
          ctx.fillStyle = "#f6f1e6";
          ctx.beginPath();
          ctx.roundRect(bx - w / 2, by - 12, w, 24, 10);
          ctx.moveTo(bx - 6, by + 11);
          ctx.lineTo(bx - 12, by + 20);
          ctx.lineTo(bx + 2, by + 11);
          ctx.fill();
          ctx.fillStyle = "#1b2638";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(text, bx, by + 1);
          ctx.globalAlpha = 1;
        }
      }
    }
  }

  // ---------------------------------------------------------- Oberflaeche

  private karte(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.fillStyle = KARTE_FARBE;
    ctx.strokeStyle = RAND_FARBE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
  }

  private zeichneHud(ctx: CanvasRenderingContext2D): void {
    const sim = this.sim;
    this.karte(ctx, 14, 10, 500, 58);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    // Gluehwuermchen
    this.icon(ctx, "icons/gluehwuermchen", 44, 32, 26, 0);
    ctx.font = `600 22px ${SERIF}`;
    ctx.fillStyle = TEXT;
    ctx.fillText(this.zeigeFps ? "∞" : String(sim.gluehwuermchen), 64, 32);
    // Flammen = Leben der Laterne; blinkt rot und zittert, wenn eine verloren geht
    const b = this.flammeBlitz;
    if (b > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const gr = ctx.createRadialGradient(FLAMMEN_X + 20, 38, 0, FLAMMEN_X + 20, 38, 70);
      gr.addColorStop(0, `rgba(255, 80, 60, ${0.55 * b})`);
      gr.addColorStop(1, "rgba(255, 80, 60, 0)");
      ctx.fillStyle = gr;
      ctx.fillRect(FLAMMEN_X - 50, 0, 140, 80);
      ctx.restore();
    }
    const zittern = b > 0 ? Math.sin(performance.now() / 25) * 3 * b : 0;
    const wenig = sim.flammen <= 5;
    const puls = wenig ? 1 + Math.sin(performance.now() / 160) * 0.08 : 1;
    this.icon(ctx, "icons/flamme", FLAMMEN_X + zittern, FLAMMEN_Y, 26 * puls, 0);
    ctx.font = `600 22px ${SERIF}`;
    ctx.fillStyle = wenig || b > 0.3 ? ROT : TEXT;
    ctx.fillText(this.zeigeFps ? "∞" : `${Math.max(0, sim.flammen)}`, FLAMMEN_X + 18 + zittern, 32);
    const breite = ctx.measureText(`${Math.max(0, sim.flammen)}`).width;
    ctx.font = `14px ${SERIF}`;
    ctx.fillStyle = TEXT_BLASS;
    ctx.fillText(`/ ${START_FLAMMEN}`, FLAMMEN_X + 24 + breite + zittern, 33);
    ctx.font = `600 22px ${SERIF}`;
    ctx.fillStyle = TEXT;
    ctx.fillText(`Welle ${sim.welle} / ${WELLEN.length}`, 372, 32);
    ctx.font = `11px ${SANS}`;
    ctx.fillStyle = TEXT_BLASS;
    ctx.fillText("Glühwürmchen", 30, 55);
    ctx.fillText("Flammen der Laterne = Leben", FLAMMEN_X - 14, 55);
    ctx.fillText(sim.phase === "bau" ? "Enter startet" : "läuft", 372, 55);

    const hilfe = this.zeigeFps
      ? `Leistungstest: ${sim.gegner.length} Gegner · ${this.fps} FPS`
      : `Rechtsklick: Licht · L: Lichtkarte · Q: Quak · M: Ton${this.ton.stumm ? " (aus)" : ""} · Leertaste: Pause`;
    ctx.font = `14px ${SANS}`;
    const w = ctx.measureText(hilfe).width + 32;
    this.karte(ctx, BREITE - 14 - w, 12, w, 46);
    ctx.fillStyle = TEXT_BLASS;
    ctx.textAlign = "right";
    ctx.fillText(hilfe, BREITE - 30, 36);

    // Grosser Quak mit Abklingbalken
    const q = this.quakKarte();
    if (q) {
      const bereit = sim.kannQuaken();
      const zeiger = this.zeiger();
      const ueber = zeiger.x >= q.x && zeiger.x < q.x + q.w && zeiger.y >= q.y && zeiger.y < q.y + q.h;
      this.karte(ctx, q.x, q.y, q.w, q.h);
      if (bereit && ueber) {
        ctx.fillStyle = "rgba(143, 179, 217, 0.15)";
        ctx.beginPath();
        ctx.roundRect(q.x, q.y, q.w, q.h, 12);
        ctx.fill();
      }
      const kopf = bild("enten/kommandant_unten");
      if (kopf) ctx.drawImage(kopf, q.x + 8, q.y + 3, 27, 34 * 1.1);
      ctx.textAlign = "left";
      ctx.font = `600 16px ${SERIF}`;
      ctx.fillStyle = bereit ? TEXT : TEXT_BLASS;
      ctx.fillText("Großer Quak", q.x + 44, q.y + 14);
      ctx.font = `12px ${SANS}`;
      ctx.fillStyle = TEXT_BLASS;
      ctx.fillText(bereit ? "Q oder Klick · Gegner erstarren" : `bereit in ${Math.ceil(sim.quakAbklingen)} s`, q.x + 44, q.y + 30);
      if (!bereit) {
        const k = sim.kommandant();
        const voll = k && k.ausbau2 === "schnell" ? 20 : 30;
        ctx.fillStyle = "rgba(143, 179, 217, 0.6)";
        ctx.fillRect(q.x + 44, q.y + q.h - 6, (q.w - 56) * (1 - sim.quakAbklingen / voll), 3);
      }
    }

    if (sim.welle === 0 && sim.phase === "bau" && !this.zeigeFps) this.zeichneEinfuehrung(ctx);
    const boss = sim.gegner.find((g) => g.typ.schlucktLicht > 0 && g.leben > 0);
    if (boss) {
      const bw = 320;
      const bx = (BREITE - bw) / 2;
      this.karte(ctx, bx, 76, bw, 40);
      ctx.textAlign = "center";
      ctx.font = `600 15px ${SERIF}`;
      ctx.fillStyle = TEXT;
      ctx.fillText(this.gegnerName(boss.typ), BREITE / 2, 89);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(bx + 16, 100, bw - 32, 6);
      ctx.fillStyle = "#a9bcdc";
      ctx.fillRect(bx + 16, 100, (bw - 32) * Math.max(0, boss.leben / boss.maxLeben), 6);
    }
    if (sim.aktiveStarts().length > 1 && sim.phase === "bau" && sim.welle + 1 === 15) {
      this.karte(ctx, 14, 124, 360, 34);
      ctx.fillStyle = ORANGE;
      ctx.textAlign = "left";
      ctx.font = `600 14px ${SANS}`;
      ctx.fillText(sim.karte.zweiterEingang, 30, 141);
    }
  }

  /** Vor der ersten Welle: worum es geht */
  private zeichneEinfuehrung(ctx: CanvasRenderingContext2D): void {
    const w = 560;
    const x = (BREITE - w) / 2;
    const y = 86;
    this.karte(ctx, x, y, w, 92);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 20px ${SERIF}`;
    ctx.fillStyle = TEXT;
    ctx.fillText(this.sim.karte.auftrag, BREITE / 2, y + 24);
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = TEXT_BLASS;
    ctx.fillText("Jeder Gegner, der das Nest erreicht, löscht Flammen der Laterne.", BREITE / 2, y + 50);
    ctx.fillText(`Sind alle ${START_FLAMMEN} Flammen aus, ist die Partie verloren. Bau Türme, dann Enter.`, BREITE / 2, y + 70);
    this.icon(ctx, "icons/flamme", x + 30, y + 46, 30, 0);
    this.icon(ctx, "icons/flamme", x + w - 30, y + 46, 30, 0);
  }

  /** Heller Wintertag: kein Dunkel, nur ein kuehler Hauch und sanfte Lichtkreise */
  private zeichneWintertag(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = "rgba(150, 190, 235, 0.08)";
    ctx.fillRect(0, 0, BREITE, KARTE_H);
    ctx.globalCompositeOperation = "lighter";
    const schein = (x: number, y: number, r: number, a: number) => {
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(255, 200, 120, ${a})`);
      gr.addColorStop(1, "rgba(255, 200, 120, 0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    const flamme = this.laternenFlackern();
    schein(this.laterneX, this.laterneY, 90 * flamme, 0.16 * flamme);
    for (const t of this.sim.turm) {
      if (!t || !this.sim.leuchtet(t)) continue;
      const m = mitte(t.zelle);
      schein(m.x, m.y, (this.sim.lichtRadius(t) + 0.6) * FELD, 0.07);
    }
    ctx.restore();
  }

  /** Stimmung: Gluehwuermchen ueber der Wiese, Enten auf dem See zwischen den Wellen */
  private zeichneStimmung(ctx: CanvasRenderingContext2D): void {
    const t = performance.now() / 1000;
    const tag = this.sim.karte.stimmung === "tag";
    ctx.save();
    if (tag) {
      // Schneeflocken treiben schraeg ueber das Feld
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      for (let i = 0; i < this.schwirrer.length * 3; i++) {
        const s = this.schwirrer[i % this.schwirrer.length]!;
        const k = Math.floor(i / this.schwirrer.length);
        const fall = 22 + 14 * s.tempo + k * 6;
        const x = (((s.x + k * 0.31) * BREITE + t * 9 + Math.sin(t * 0.8 + s.phase + k) * 22) % (BREITE + 20)) - 10;
        const y = (((s.y + k * 0.43) * KARTE_H + t * fall) % (KARTE_H + 20)) - 10;
        const r = 1.1 + ((i * 7) % 3) * 0.55;
        ctx.globalAlpha = 0.5 + 0.4 * ((i * 13) % 5) / 5;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else ctx.globalCompositeOperation = "lighter";
    for (const s of tag ? [] : this.schwirrer) {
      const x = ((s.x * BREITE + t * 12 * s.tempo + Math.sin(t * 0.7 + s.phase) * 30) % (BREITE + 40)) - 20;
      const y = 120 + s.y * (KARTE_H - 200) + Math.sin(t * s.tempo + s.phase) * 18;
      const a = 0.25 + 0.35 * Math.max(0, Math.sin(t * 2.3 * s.tempo + s.phase * 3));
      this.glut(ctx, x, y, 7, a);
      ctx.fillStyle = `rgba(255, 245, 190, ${a + 0.2})`;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    ctx.restore();

    // Enten schwimmen vor dem Steg, solange keine Welle laeuft
    const ziel = this.sim.phase === "bau" ? 1 : 0;
    this.seeEnten += (ziel - this.seeEnten) * 0.02;
    if (this.seeEnten < 0.02) return;
    ctx.save();
    ctx.globalAlpha = this.seeEnten;
    const see = this.sim.karte.seeEnten;
    const abstand = see.bahn < 60 ? 22 : 34;
    for (let i = 0; i < see.anzahl; i++) {
      const bahn = t * 0.05 + i * 0.37;
      const p = (Math.sin(bahn * Math.PI * 2) + 1) / 2;
      const nachRechts = Math.cos(bahn * Math.PI * 2) > 0;
      const x = see.x + i * abstand + p * see.bahn;
      const y = see.y + i * (see.bahn < 60 ? 6 : 34) + Math.sin(t * 1.3 + i) * 2;
      const img = bild(`enten/erpel_zwille_${nachRechts ? "rechts" : "links"}`);
      if (!img) continue;
      const w = img.naturalWidth * 0.42;
      const h = img.naturalHeight * 0.42;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - w, y - h, 2 * w, h * 0.78);
      ctx.clip();
      ctx.drawImage(img, x - w / 2, y - h * 0.95, w, h);
      ctx.restore();
      ctx.strokeStyle = "rgba(200, 220, 240, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.2, w * 0.55 + Math.sin(t * 2 + i) * 2, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private seeEnten = 1;

  private zeichneMeldung(ctx: CanvasRenderingContext2D): void {
    ctx.font = `600 16px ${SANS}`;
    const w = ctx.measureText(this.meldung).width + 40;
    const x = (BREITE - w) / 2;
    const y = KARTE_H - 60;
    ctx.globalAlpha = Math.min(1, this.meldungZeit * 2);
    this.karte(ctx, x, y, w, 38);
    ctx.fillStyle = TEXT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(this.meldung, BREITE / 2, y + 19);
    ctx.globalAlpha = 1;
  }

  private zeichneLeiste(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "#101a2c";
    ctx.fillRect(BREITE, 0, SEITE_W, KARTE_H);
    ctx.strokeStyle = RAND_FARBE;
    ctx.beginPath();
    ctx.moveTo(BREITE + 0.5, 0);
    ctx.lineTo(BREITE + 0.5, KARTE_H);
    ctx.stroke();
    const zeiger = this.zeiger();
    for (const k of this.knoepfe()) {
      const ueber = k.aktiv && zeiger.x >= k.x && zeiger.x < k.x + k.w && zeiger.y >= k.y && zeiger.y < k.y + k.h;
      ctx.fillStyle = k.gewaehlt ? "#2b3d5a" : ueber ? "#22324c" : "#172336";
      ctx.strokeStyle = k.gewaehlt ? ORANGE : "rgba(233, 179, 106, 0.18)";
      ctx.lineWidth = k.gewaehlt ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(k.x, k.y, k.w, k.h, 10);
      ctx.fill();
      ctx.stroke();
      let tx = k.x + 14;
      if (k.bild) {
        const img = bild(k.bild);
        if (img) {
          const h = k.h - 8;
          const w = (img.naturalWidth / img.naturalHeight) * h;
          ctx.drawImage(img, k.x + 10, k.y + 4, w, h);
          tx = k.x + 18 + w;
        }
      }
      const blass = !k.aktiv && !k.bild;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = blass ? TEXT_BLASS : TEXT;
      ctx.font = `600 17px ${SERIF}`;
      ctx.fillText(k.titel, tx, k.y + k.h * 0.36, k.w - (tx - k.x) - 8);
      ctx.font = `13px ${SANS}`;
      ctx.fillStyle = TEXT_BLASS;
      // Kosten mit Gluehwuermchen-Symbol, wenn der Untertext eine Zahl ist
      if (/^\d+$/.test(k.unter)) {
        this.icon(ctx, "icons/gluehwuermchen", tx + 8, k.y + k.h * 0.7, 16, 0);
        ctx.fillStyle = Number(k.unter) > this.sim.gluehwuermchen ? ROT : TEXT_BLASS;
        ctx.fillText(k.unter, tx + 20, k.y + k.h * 0.7);
      } else {
        ctx.fillText(k.unter, tx, k.y + k.h * 0.7, k.w - (tx - k.x) - 8);
      }
    }
  }

  private zeichneEnde(ctx: CanvasRenderingContext2D): void {
    const sim = this.sim;
    ctx.fillStyle = "rgba(6, 10, 18, 0.66)";
    ctx.fillRect(0, 0, BREITE, KARTE_H);
    ctx.fillStyle = TEXT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 48px ${SERIF}`;
    const ende = sim.phase === "sieg" || sim.phase === "niederlage";
    const titel = !ende ? "Pause" : sim.phase === "sieg" ? sim.karte.sieg : "Die Laterne ist erloschen";
    ctx.fillText(titel, BREITE / 2, KARTE_H / 2 - 24);
    ctx.font = `17px ${SANS}`;
    ctx.fillStyle = TEXT_BLASS;
    const zeile = !ende ? "Leertaste zum Weiterspielen" : `${sim.punkte} Punkte · Klick oder Enter für eine neue Partie`;
    ctx.fillText(zeile, BREITE / 2, KARTE_H / 2 + 24);
  }
}

