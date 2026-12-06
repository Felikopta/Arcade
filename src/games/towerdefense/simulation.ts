/**
 * Die Spiellogik von OpenTowerDefense, ohne Canvas, DOM und Eingabe.
 *
 * index.ts liest Klicks und Tasten, ruft die Methoden hier auf und zeichnet den
 * Zustand. Weil hier nichts vom Browser abhaengt, laesst sich eine ganze Partie
 * auch im Test durchrechnen (tests/laternenufer.test.ts, tests/leistung.test.ts).
 *
 * Kern: Tuerme sperren ihr Feld, ihr Licht macht die Felder rundherum teurer.
 * Jeder Gegnertyp hat eine eigene Wegkarte (Gelaende + Helligkeit x Lichtscheu),
 * die nur neu gerechnet wird, wenn sich Tuerme oder Lichter aendern.
 */

import { FELD, Gelaende, KARTE, SPALTEN, ZEILEN, bebaubar, feldVon, mitte, type Karte } from "./karte";
import { GESPERRT, UNERREICHBAR, baueWegkarte, naechstesFeld, wegVon, type Kostenfeld } from "./wegkarte";
import { berechneLicht, type Lichtquelle } from "./licht";
import { GEGNER, WEG_EIGENSCHAFTEN, type GegnerArt, type GegnerTyp, type WegArt } from "./gegner";
import {
  AURA_BONUS, AURA_BONUS_STARK, KETTE_ANTEIL, KETTE_SPRUENGE, KETTE_WEITE, QUAK_ABKLINGZEIT, QUAK_ABKLINGZEIT_SCHNELL,
  QUAK_STARRE, QUAK_STARRE_STARK,
  FACKEL_AUFLADEN, FACKEL_MAX, KOSTEN_STUFE2, KOSTEN_STUFE3, LAMPION_BREMSE, LAMPION_BREMSE_STARK,
  LICHT_ABKLINGZEIT, TUERME, VERKAUFS_ANTEIL, type TurmTyp,
} from "./tuerme";
import {
  PUNKTE_PRO_FLAMME, PUNKTE_PRO_WELLE, START_FLAMMEN, START_GLUEHWUERMCHEN, WELLEN,
  fruehstartBonus, lebenFaktor, wellenBonus, type Gruppe,
} from "./wellen";

export { FELD, SPALTEN, ZEILEN, feldVon, mitte };

export type Phase = "bau" | "welle" | "sieg" | "niederlage";
export type Richtung = "unten" | "oben" | "rechts" | "links";
export const WEG_ARTEN: readonly WegArt[] = ["wiesel", "molch", "kurz"];

export interface Turm {
  typ: TurmTyp;
  /** Index in TUERME */
  index: number;
  zelle: number;
  stufe: 1 | 2 | 3;
  ausbau2: string | null;
  spezial: string | null;
  investiert: number;
  lichtAn: boolean;
  lichtAbklingen: number;
  /** vom Nebel-Waechter verschluckt */
  verschluckt: boolean;
  abklingen: number;
  ziel: Gegner | null;
  /** Fackel: wie lange schon auf demselben Ziel */
  aufladung: number;
  /** Blickrichtung der Ente (Bogenmass, 0 = rechts) */
  blick: number;
  /** Rest der Wipp-Animation nach einem Schuss, Sekunden */
  wippen: number;
  /** Kettenstrahl: weitere Ziele hinter dem ersten */
  kette: Gegner[];
  /** Sekunden seit dem Bau (fuer die Bau-Animation) */
  alter: number;
  /** Rest der Quak-Animation, Sekunden */
  quak: number;
}

export interface Gegner {
  id: number;
  typ: GegnerTyp;
  x: number;
  y: number;
  vorherX: number;
  vorherY: number;
  /** Feld, auf das er gerade zulaeuft (Bodengegner) */
  nach: number;
  leben: number;
  maxLeben: number;
  bremse: number;
  bremsZeit: number;
  alter: number;
  richtung: Richtung;
  rueckwaerts: number;
  irrlicht: Set<number>;
  /** Falter: Lampion, den er gerade anfliegt oder umkreist (-1 = keiner) */
  lockt: number;
  kreisZeit: number;
  kreisWinkel: number;
  besucht: Set<number>;
  /** vom Grossen Quak erstarrt, Sekunden */
  starre: number;
  /** Rest des Treffer-Aufblitzens, Sekunden */
  blitz: number;
}

export interface Geschoss {
  art: "lehm" | "samen";
  x: number;
  y: number;
  vonX: number;
  vonY: number;
  ziel: Gegner;
  zielX: number;
  zielY: number;
  zeit: number;
  dauer: number;
  schaden: number;
  spritzer: number;
  turm: Turm;
}

export interface Effekt {
  art: "spritzer" | "prall" | "beute" | "flamme" | "tod" | "quak";
  x: number;
  y: number;
  zeit: number;
  dauer: number;
  menge: number;
}

export type Bauverbot = "gelaende" | "besetzt" | "geld" | "gegner" | "blockiert" | "einmalig" | null;

/** Was gerade passiert ist - fuer Ton und Effekte in index.ts */
export type Ereignis =
  | "schuss_lehm" | "schuss_samen" | "treffer" | "prall" | "tod" | "flamme" | "quak"
  | "bau" | "verkauf" | "ausbau" | "welle" | "licht" | "sieg" | "niederlage" | "wellenende" | "boss" | "bossTot";

export interface Wegnetz {
  licht: Uint8Array;
  kosten: Record<WegArt, Kostenfeld>;
  dist: Record<WegArt, Int32Array>;
}

/** Ziel und Eingaenge der ersten Karte (fuer Tests und Leistungstest) */
export const ZIEL = KARTE.ziel;
export const STARTS = KARTE.starts;
/** Ab dieser Welle kommen Gegner auch aus dem zweiten Eingang */
export const ZWEITER_EINGANG_AB = 15;

export class Simulation {
  readonly karte: Karte;
  readonly gelaende: Uint8Array;
  readonly ziel: number;
  readonly starts: number[];
  /** grosse Oeffnung (Felder), leer bei festen Eingaengen */
  readonly bereich: number[];
  /** einfacher, reproduzierbarer Zufall fuer den Startpunkt in der Oeffnung */
  private zufallsZustand = 12345;
  readonly turm: (Turm | null)[] = new Array(SPALTEN * ZEILEN).fill(null);
  netz!: Wegnetz;

  gegner: Gegner[] = [];
  geschosse: Geschoss[] = [];
  effekte: Effekt[] = [];

  phase: Phase = "bau";
  /** wie viele Wellen schon gestartet wurden */
  welle = 0;
  gluehwuermchen = START_GLUEHWUERMCHEN;
  flammen = START_FLAMMEN;
  punkte = 0;
  /** Flammen, die in der laufenden Welle verloren gingen (fuers Balancing) */
  verlorenInWelle = 0;
  /** hochgezaehlt bei jeder Neuberechnung der Wege (fuer Zeichen-Caches) */
  wegVersion = 0;
  zeit = 0;
  /** Grosser Quak: Sekunden bis er wieder geht */
  quakAbklingen = 0;
  /** wie viele Gegner der letzte Grosse Quak erstarren liess */
  letzterQuak = 0;
  /** Ereignisse seit dem letzten Abholen (index.ts leert die Liste) */
  ereignisse: Ereignis[] = [];

  private warteschlange: Gruppe[] = [];
  private bisZumNaechsten = 0;
  private wechsel = 0;
  private naechsteId = 1;

  /** Schwierigkeit: kommt ab Welle 15 ein zweiter Eingang dazu? */
  readonly zweiterEingang: boolean;

  constructor(karte: Karte = KARTE, optionen: { zweiterEingang?: boolean } = {}) {
    this.zweiterEingang = optionen.zweiterEingang ?? true;
    this.karte = karte;
    this.gelaende = karte.gelaende;
    this.ziel = karte.ziel;
    this.starts = karte.starts;
    this.bereich = karte.bereich;
    this.aktualisiereWege();
  }

  // ------------------------------------------------------------- Licht und Wege

  lichtRadius(t: Turm): number {
    return t.typ.licht + (t.typ.art === "lampion" && t.ausbau2 === "reichweite" ? 1 : 0);
  }

  leuchtet(t: Turm): boolean {
    return t.lichtAn && !t.verschluckt && this.lichtRadius(t) > 0;
  }

  private melde(e: Ereignis): void {
    if (this.ereignisse.length < 64) this.ereignisse.push(e);
  }

  reichweite(t: Turm): number {
    if (t.typ.art === "lampion") return this.lichtRadius(t);
    if (t.typ.art === "kommandant") return t.typ.reichweite + (t.ausbau2 === "reichweite" ? 1 : 0);
    return t.typ.reichweite + (t.ausbau2 === "reichweite" ? 0.75 : 0);
  }

  private lichtquellen(extra?: { zelle: number; radius: number }): Lichtquelle[] {
    const q: Lichtquelle[] = [];
    for (const t of this.turm) {
      if (t && this.leuchtet(t)) q.push({ x: t.zelle % SPALTEN, y: Math.floor(t.zelle / SPALTEN), radius: this.lichtRadius(t) });
    }
    if (extra && extra.radius > 0) q.push({ x: extra.zelle % SPALTEN, y: Math.floor(extra.zelle / SPALTEN), radius: extra.radius });
    return q;
  }

  /** Preis jedes Feldes fuer eine Wegkarte. */
  private kostenfeld(weg: WegArt, licht: Uint8Array | null, gesperrt: number): Kostenfeld {
    const { lichtscheu, schlammFrei, eis } = WEG_EIGENSCHAFTEN[weg];
    const preis = new Int32Array(SPALTEN * ZEILEN);
    for (let c = 0; c < preis.length; c++) {
      const g = this.gelaende[c]!;
      if (g === Gelaende.Gesperrt || this.turm[c] || c === gesperrt) {
        preis[c] = GESPERRT;
        continue;
      }
      const boden = g === Gelaende.Schlamm ? (schlammFrei ? 1 : 2) : g === Gelaende.Seicht ? 3 : g === Gelaende.Eis ? eis : 1;
      preis[c] = boden + (licht ? licht[c]! * lichtscheu : 0);
    }
    return { breite: SPALTEN, hoehe: ZEILEN, preis };
  }

  /** Wegkarten aller Typen - fuer den echten Zustand oder mit einem gedachten Turm. */
  berechneNetz(extra?: { zelle: number; radius: number }): Wegnetz {
    const licht = berechneLicht(SPALTEN, ZEILEN, this.lichtquellen(extra));
    const gesperrt = extra ? extra.zelle : -1;
    const kosten = {} as Record<WegArt, Kostenfeld>;
    const dist = {} as Record<WegArt, Int32Array>;
    for (const w of WEG_ARTEN) {
      kosten[w] = this.kostenfeld(w, licht, gesperrt);
      dist[w] = baueWegkarte(kosten[w], this.ziel);
    }
    return { licht, kosten, dist };
  }

  aktualisiereWege(): void {
    this.netz = this.berechneNetz();
    this.wegVersion++;
  }

  /** Eingaenge, aus denen die naechste (oder laufende) Welle kommt. */
  aktiveStarts(): number[] {
    const nummer = this.phase === "bau" ? this.welle + 1 : this.welle;
    return this.zweiterEingang && nummer >= ZWEITER_EINGANG_AB ? this.starts : [this.starts[0]!];
  }

  /** Startfelder fuer die Wegvorschau: bei grosser Oeffnung oben, Mitte und unten */
  vorschauStarts(): number[] {
    const st = this.aktiveStarts();
    const b = this.bereich;
    if (b.length === 0) return st;
    return [b[0]!, b[Math.floor(b.length / 2)]!, b[b.length - 1]!, ...st.slice(1)];
  }

  /** Zahl von 0 bis n-1, reproduzierbar */
  private zufall(n: number): number {
    this.zufallsZustand = (this.zufallsZustand * 1103515245 + 12345) & 0x7fffffff;
    return this.zufallsZustand % n;
  }

  /** Weg eines Typs von jedem aktiven Eingang zur Laterne. */
  pfade(netz: Wegnetz, weg: WegArt): number[][] {
    return this.vorschauStarts().map((s) => wegVon(netz.kosten[weg], netz.dist[weg], s));
  }

  /** Welche Gegnerarten kommen in der naechsten bzw. laufenden Welle? */
  artenDerWelle(): GegnerArt[] {
    const idx = this.phase === "bau" ? this.welle : this.welle - 1;
    const gruppen = WELLEN[Math.max(0, Math.min(WELLEN.length - 1, idx))]!;
    return [...new Set(gruppen.map((g) => g.art))];
  }

  // ------------------------------------------------------------- Bauen

  bauverbot(c: number, index: number): Bauverbot {
    if (c < 0 || !bebaubar(this.gelaende[c]!) || c === this.ziel) return "gelaende";
    if (this.turm[c]) return "besetzt";
    if (TUERME[index]!.art === "kommandant" && this.kommandant()) return "einmalig";
    if (this.gluehwuermchen < TUERME[index]!.kosten) return "geld";
    if (this.belegt(c)) return "gegner";
    if (this.wuerdeBlockieren(c)) return "blockiert";
    return null;
  }

  /** Bleibt mit einem Turm auf c fuer jeden Eingang und jeden Bodengegner ein Weg? */
  private wuerdeBlockieren(c: number): boolean {
    const probe = baueWegkarte(this.kostenfeld("kurz", null, c), this.ziel);
    for (const s of this.starts) if (probe[s] === UNERREICHBAR) return true;
    for (const s of this.bereich) if (probe[s] === UNERREICHBAR) return true;
    for (const g of this.gegner) {
      if (g.typ.fliegt) continue;
      const hier = feldVon(g.x, g.y);
      if (hier >= 0 && probe[hier] === UNERREICHBAR) return true;
      if (probe[g.nach] === UNERREICHBAR) return true;
    }
    return false;
  }

  private belegt(c: number): boolean {
    return this.gegner.some((g) => !g.typ.fliegt && (g.nach === c || feldVon(g.x, g.y) === c));
  }

  baue(c: number, index: number): Bauverbot {
    const verbot = this.bauverbot(c, index);
    if (verbot) return verbot;
    const typ = TUERME[index]!;
    this.gluehwuermchen -= typ.kosten;
    this.turm[c] = {
      typ, index, zelle: c, stufe: 1, ausbau2: null, spezial: null, investiert: typ.kosten,
      lichtAn: true, lichtAbklingen: 0, verschluckt: false, abklingen: 0, ziel: null, aufladung: 0,
      blick: Math.PI / 2, wippen: 0, kette: [], alter: 0, quak: 0,
    };
    this.aktualisiereWege();
    this.melde("bau");
    return null;
  }

  verkaufWert(t: Turm): number {
    return Math.floor(t.investiert * VERKAUFS_ANTEIL);
  }

  verkaufe(c: number): boolean {
    const t = this.turm[c];
    if (!t) return false;
    this.gluehwuermchen += this.verkaufWert(t);
    this.turm[c] = null;
    this.aktualisiereWege();
    this.melde("verkauf");
    return true;
  }

  /** Licht abdecken oder aufdecken. false, wenn der Turm kein Licht hat oder noch abklingt. */
  schalteLicht(c: number): boolean {
    const t = this.turm[c];
    if (!t || this.lichtRadius(t) <= 0 || t.lichtAbklingen > 0) return false;
    t.lichtAn = !t.lichtAn;
    t.lichtAbklingen = LICHT_ABKLINGZEIT;
    this.aktualisiereWege();
    this.melde("licht");
    return true;
  }

  ausbauKosten(t: Turm): number | null {
    if (t.stufe === 1) return Math.round(t.typ.kosten * KOSTEN_STUFE2);
    if (t.stufe === 2) return Math.round(t.typ.kosten * KOSTEN_STUFE3);
    return null;
  }

  ausbauen(c: number, wahl: 0 | 1): boolean {
    const t = this.turm[c];
    if (!t) return false;
    const kosten = this.ausbauKosten(t);
    if (kosten === null || this.gluehwuermchen < kosten) return false;
    this.gluehwuermchen -= kosten;
    t.investiert += kosten;
    if (t.stufe === 1) {
      t.ausbau2 = t.typ.stufe2[wahl].id;
      t.stufe = 2;
    } else {
      t.spezial = t.typ.stufe3[wahl].id;
      t.stufe = 3;
    }
    if (t.typ.art === "lampion") this.aktualisiereWege();
    t.alter = 0;
    this.melde("ausbau");
    return true;
  }

  // ------------------------------------------------------------- Kommandant

  kommandant(): Turm | null {
    for (const t of this.turm) if (t && t.typ.art === "kommandant") return t;
    return null;
  }

  /** Steht t in der Aura des Kommandanten? */
  inAura(t: Turm): boolean {
    const k = this.kommandant();
    if (!k || k === t) return false;
    const a = mitte(k.zelle);
    const b = mitte(t.zelle);
    return Math.hypot(a.x - b.x, a.y - b.y) <= this.reichweite(k) * FELD + 1;
  }

  /** Faktor auf die Feuerrate durch den Kommandanten */
  auraFaktor(t: Turm): number {
    if (!this.inAura(t)) return 1;
    return 1 + (this.kommandant()!.spezial === "schlachtruf" ? AURA_BONUS_STARK : AURA_BONUS);
  }

  kannQuaken(): boolean {
    return !!this.kommandant() && this.quakAbklingen <= 0 && this.phase !== "sieg" && this.phase !== "niederlage";
  }

  /** Grosser Quak: alle Enten in der Aura quaken, Gegner in ihrer Naehe erstarren. */
  grosserQuak(): boolean {
    const k = this.kommandant();
    if (!k || !this.kannQuaken()) return false;
    this.quakAbklingen = k.ausbau2 === "schnell" ? QUAK_ABKLINGZEIT_SCHNELL : QUAK_ABKLINGZEIT;
    const starre = k.spezial === "donnerquak" ? QUAK_STARRE_STARK : QUAK_STARRE;
    const enten = this.turm.filter((t): t is Turm => !!t && (t === k || this.inAura(t)));
    for (const t of enten) {
      t.quak = 0.9;
      const m = mitte(t.zelle);
      this.effekte.push({ art: "quak", x: m.x, y: m.y, zeit: 0, dauer: 0.9, menge: t === k ? 1 : 0 });
    }
    this.letzterQuak = 0;
    for (const g of this.gegner) {
      if (g.leben <= 0) continue;
      const nah = enten.some((t) => {
        const m = mitte(t.zelle);
        return Math.hypot(g.x - m.x, g.y - m.y) <= 1.6 * FELD;
      });
      if (nah) {
        g.starre = Math.max(g.starre, starre);
        this.letzterQuak++;
      }
    }
    this.melde("quak");
    return true;
  }

  // ------------------------------------------------------------- Wellen

  kannWelleStarten(): boolean {
    if (this.welle >= WELLEN.length) return false;
    if (this.phase === "bau") return true;
    return this.phase === "welle" && this.warteschlange.length === 0;
  }

  starteWelle(): boolean {
    if (!this.kannWelleStarten()) return false;
    if (this.phase === "welle") this.gluehwuermchen += fruehstartBonus(this.welle + 1);
    this.warteschlange.push(...WELLEN[this.welle]!.map((g) => ({ ...g })));
    this.bisZumNaechsten = 0;
    this.welle++;
    this.verlorenInWelle = 0;
    this.phase = "welle";
    this.aktualisiereWege(); // ab Welle 15 zaehlt der zweite Eingang
    this.melde("welle");
    return true;
  }

  spawne(art: GegnerArt, eingang = 0): Gegner {
    const typ = GEGNER[art];
    const start = eingang === 0 && this.bereich.length > 0 ? this.bereich[this.zufall(this.bereich.length)]! : this.starts[eingang] ?? this.starts[0]!;
    const { x, y } = mitte(start);
    const leben = Math.round(typ.leben * lebenFaktor(Math.max(1, this.welle)));
    const g: Gegner = {
      id: this.naechsteId++, typ, x, y, vorherX: x, vorherY: y, nach: start, leben, maxLeben: leben,
      bremse: 1, bremsZeit: 0, alter: 0, richtung: "rechts", rueckwaerts: 0, irrlicht: new Set(),
      lockt: -1, kreisZeit: 0, kreisWinkel: 0, besucht: new Set(), starre: 0, blitz: 0,
    };
    this.gegner.push(g);
    if (typ.schlucktLicht > 0) this.melde("boss");
    return g;
  }

  // ------------------------------------------------------------- Schritt

  schritt(dt: number): void {
    this.zeit += dt;
    for (const e of this.effekte) e.zeit += dt;
    if (this.effekte.length > 0) this.effekte = this.effekte.filter((e) => e.zeit < e.dauer);
    for (const t of this.turm) {
      if (!t) continue;
      t.lichtAbklingen = Math.max(0, t.lichtAbklingen - dt);
      t.wippen = Math.max(0, t.wippen - dt);
      t.quak = Math.max(0, t.quak - dt);
      t.alter += dt;
    }
    this.quakAbklingen = Math.max(0, this.quakAbklingen - dt);
    if (this.phase !== "welle") return;

    this.spawnen(dt);
    this.lichtSchlucken();
    this.bewegen(dt);
    if (this.phase !== "welle") return;
    this.tuermeHandeln(dt);
    this.geschosseFliegen(dt);
    if (this.gegner.some((g) => g.leben <= 0)) this.gegner = this.gegner.filter((g) => g.leben > 0);
    this.pruefeWellenende();
  }

  private spawnen(dt: number): void {
    this.bisZumNaechsten -= dt;
    while (this.bisZumNaechsten <= 0 && this.warteschlange.length > 0) {
      const gruppe = this.warteschlange[0]!;
      const eingang = gruppe.eingang === "wechsel" ? this.wechsel++ % 2 : gruppe.eingang ?? 0;
      this.spawne(gruppe.art, eingang);
      gruppe.anzahl--;
      this.bisZumNaechsten += gruppe.abstand;
      if (gruppe.anzahl <= 0) {
        this.warteschlange.shift();
        this.bisZumNaechsten += 1;
      }
    }
  }

  /** Der Nebel-Waechter verdunkelt Tuerme im Umkreis von einem Feld. */
  private lichtSchlucken(): void {
    const schlucker = this.gegner.filter((g) => g.typ.schlucktLicht > 0 && g.leben > 0);
    let geaendert = false;
    for (const t of this.turm) {
      if (!t) continue;
      let dunkel = false;
      const tx = t.zelle % SPALTEN;
      const ty = Math.floor(t.zelle / SPALTEN);
      for (const g of schlucker) {
        const gx = Math.floor(g.x / FELD);
        const gy = Math.floor(g.y / FELD);
        if (Math.abs(gx - tx) <= g.typ.schlucktLicht && Math.abs(gy - ty) <= g.typ.schlucktLicht) dunkel = true;
      }
      if (dunkel !== t.verschluckt) {
        t.verschluckt = dunkel;
        if (this.lichtRadius(t) > 0 && t.lichtAn) geaendert = true;
      }
    }
    if (geaendert) this.aktualisiereWege();
  }

  private aktiveLampions(): Turm[] {
    const l: Turm[] = [];
    for (const t of this.turm) if (t && t.typ.art === "lampion" && this.leuchtet(t)) l.push(t);
    return l;
  }

  private bewegen(dt: number): void {
    const lampions = this.aktiveLampions();
    const ziel = mitte(this.ziel);
    for (const g of this.gegner) {
      g.vorherX = g.x;
      g.vorherY = g.y;
      g.alter += dt;
      g.blitz = Math.max(0, g.blitz - dt);
      if (g.starre > 0) {
        g.starre = Math.max(0, g.starre - dt);
        continue;
      }
      if (g.bremsZeit > 0) {
        g.bremsZeit = Math.max(0, g.bremsZeit - dt);
        if (g.bremsZeit === 0) g.bremse = 1;
      }

      // Lampion-Licht bremst, Irrlicht schickt kurz zurueck
      let faktor = g.bremse;
      for (const t of lampions) {
        const m = mitte(t.zelle);
        if (Math.hypot(g.x - m.x, g.y - m.y) > this.lichtRadius(t) * FELD) continue;
        faktor = Math.min(faktor, t.ausbau2 === "bremse" ? LAMPION_BREMSE_STARK : LAMPION_BREMSE);
        if (t.spezial === "irrlicht" && !g.typ.fliegt && !g.irrlicht.has(t.zelle) && g.typ.schlucktLicht === 0) {
          g.irrlicht.add(t.zelle);
          g.rueckwaerts = 0.6;
        }
      }

      if (g.typ.fliegt) {
        this.fliegen(g, dt, faktor, lampions, ziel);
        continue;
      }

      const hier = feldVon(g.x, g.y);
      const boden = hier >= 0 ? this.gelaende[hier]! : Gelaende.Wiese;
      if (boden === Gelaende.Schlamm && !g.typ.schlammFrei) faktor *= 0.7;
      if (boden === Gelaende.Seicht) faktor *= 0.6;
      if (boden === Gelaende.Eis && g.typ.weg) faktor *= WEG_EIGENSCHAFTEN[g.typ.weg].eisTempo;

      let rest = g.typ.tempo * faktor * FELD * dt;
      const z0 = mitte(g.nach);
      if (g.rueckwaerts > 0) {
        g.rueckwaerts -= dt;
        const dx = g.x - z0.x;
        const dy = g.y - z0.y;
        const d = Math.hypot(dx, dy) || 1;
        const schritt = rest * 0.5;
        const nx = g.x + (dx / d) * schritt;
        const ny = g.y + (dy / d) * schritt;
        const zelle = feldVon(nx, ny);
        if (zelle >= 0 && this.netz.kosten.kurz.preis[zelle] !== GESPERRT) {
          g.x = nx;
          g.y = ny;
        }
        this.richtungAus(g, -dx, -dy);
        continue;
      }

      const dist = this.netz.dist[g.typ.weg!];
      const kosten = this.netz.kosten[g.typ.weg!];
      while (rest > 0) {
        const z = mitte(g.nach);
        const dx = z.x - g.x;
        const dy = z.y - g.y;
        const weg = Math.hypot(dx, dy);
        if (weg > rest) {
          g.x += (dx / weg) * rest;
          g.y += (dy / weg) * rest;
          this.richtungAus(g, dx, dy);
          break;
        }
        g.x = z.x;
        g.y = z.y;
        rest -= weg;
        if (g.nach === this.ziel) {
          this.erreichtLaterne(g);
          break;
        }
        const weiter = naechstesFeld(kosten, dist, g.nach);
        if (weiter === UNERREICHBAR || weiter === g.nach) break;
        g.nach = weiter;
      }
    }
    if (this.flammen <= 0) this.ende("niederlage");
  }

  /** Falter fliegen ueber alles hinweg - aber jeder leuchtende Lampion lockt sie an. */
  private fliegen(g: Gegner, dt: number, faktor: number, lampions: Turm[], ziel: { x: number; y: number }): void {
    const tempo = g.typ.tempo * faktor * FELD;
    const kreisRadius = FELD * (0.62 + (g.id % 4) * 0.12);
    if (g.lockt >= 0 && !(this.turm[g.lockt] && this.leuchtet(this.turm[g.lockt]!))) {
      g.lockt = -1; // Licht aus: der Zauber ist vorbei
      g.kreisZeit = 0;
    }
    if (g.lockt < 0) {
      for (const t of lampions) {
        if (g.besucht.has(t.zelle)) continue;
        const m = mitte(t.zelle);
        if (Math.hypot(g.x - m.x, g.y - m.y) <= this.lichtRadius(t) * FELD) {
          g.lockt = t.zelle;
          g.besucht.add(t.zelle);
          g.kreisZeit = 0;
          break;
        }
      }
    }
    if (g.lockt >= 0) {
      const m = mitte(g.lockt);
      const d = Math.hypot(g.x - m.x, g.y - m.y);
      if (g.kreisZeit === 0 && d > kreisRadius + 2) {
        // Anflug
        g.x += ((m.x - g.x) / d) * Math.min(d, tempo * dt);
        g.y += ((m.y - g.y) / d) * Math.min(d, tempo * dt);
        this.richtungAus(g, m.x - g.x, m.y - g.y);
        return;
      }
      if (g.kreisZeit === 0) g.kreisWinkel = Math.atan2(g.y - m.y, g.x - m.x);
      g.kreisZeit += dt;
      g.kreisWinkel += (tempo / kreisRadius) * dt;
      const nx = m.x + Math.cos(g.kreisWinkel) * kreisRadius;
      const ny = m.y + Math.sin(g.kreisWinkel) * kreisRadius;
      this.richtungAus(g, nx - g.x, ny - g.y);
      g.x = nx;
      g.y = ny;
      if (g.kreisZeit >= 2) {
        g.lockt = -1;
        g.kreisZeit = 0;
      }
      return;
    }
    const dx = ziel.x - g.x;
    const dy = ziel.y - g.y;
    const d = Math.hypot(dx, dy);
    if (d <= tempo * dt + 1) {
      this.erreichtLaterne(g);
      return;
    }
    g.x += (dx / d) * tempo * dt;
    g.y += (dy / d) * tempo * dt;
    this.richtungAus(g, dx, dy);
  }

  private richtungAus(g: Gegner, dx: number, dy: number): void {
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
    g.richtung = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "rechts" : "links") : dy > 0 ? "unten" : "oben";
  }

  private erreichtLaterne(g: Gegner): void {
    if (g.leben <= 0) return;
    g.leben = 0;
    this.flammen -= g.typ.loescht;
    this.verlorenInWelle += g.typ.loescht;
    const m = mitte(this.ziel);
    this.effekte.push({ art: "flamme", x: m.x, y: m.y, zeit: 0, dauer: 1.2, menge: g.typ.loescht });
    this.melde("flamme");
  }

  // ------------------------------------------------------------- Tuerme

  /** Gegner in Reichweite, der der Laterne am naechsten ist. */
  private zielSuchen(t: Turm, ausser?: ReadonlySet<Gegner>): Gegner | null {
    const m = mitte(t.zelle);
    const r = this.reichweite(t) * FELD;
    const ziel = mitte(this.ziel);
    let bester: Gegner | null = null;
    let besterRest = Infinity;
    for (const g of this.gegner) {
      if (g.leben <= 0 || (g.typ.fliegt && !t.typ.trifftFlieger) || ausser?.has(g)) continue;
      if (Math.hypot(g.x - m.x, g.y - m.y) > r) continue;
      const rest = Math.hypot(g.x - ziel.x, g.y - ziel.y);
      if (rest < besterRest) {
        besterRest = rest;
        bester = g;
      }
    }
    return bester;
  }

  private schaden(t: Turm): number {
    return t.typ.schaden * (t.ausbau2 === "schaden" ? 1.5 : 1);
  }

  private tuermeHandeln(dt: number): void {
    for (const t of this.turm) {
      if (!t) continue;
      const m = mitte(t.zelle);
      if (t.typ.art === "lampion") {
        if (t.spezial === "glutkranz" && this.leuchtet(t)) {
          const r = this.lichtRadius(t) * FELD;
          for (const g of this.gegner) {
            if (g.leben > 0 && Math.hypot(g.x - m.x, g.y - m.y) <= r) this.treffe(g, 4 * dt, t, true);
          }
        } else if (t.typ.glut && this.leuchtet(t)) {
          const r = this.lichtRadius(t) * FELD;
          for (const g of this.gegner) {
            if (g.leben > 0 && Math.hypot(g.x - m.x, g.y - m.y) <= r) this.treffe(g, t.typ.glut * dt, t, true);
          }
        }
        continue;
      }

      if (t.typ.art === "kommandant") continue;

      if (t.typ.art === "fackel") {
        const r = this.reichweite(t) * FELD;
        const aura = this.auraFaktor(t);
        const kette = t.spezial === "kettenstrahl";
        if (!t.ziel || t.ziel.leben <= 0 || Math.hypot(t.ziel.x - m.x, t.ziel.y - m.y) > r) {
          t.ziel = this.zielSuchen(t);
          // Kettenstrahl behaelt beim Zielwechsel die halbe Ladung
          t.aufladung = kette ? t.aufladung * 0.5 : 0;
        }
        t.kette = [];
        if (!t.ziel) continue;
        t.aufladung = Math.min(FACKEL_MAX, t.aufladung + FACKEL_AUFLADEN * (t.typ.aufladen ?? 1) * aura * dt);
        const dps = this.schaden(t) * (1 + t.aufladung) * aura;
        t.blick = Math.atan2(t.ziel.y - m.y, t.ziel.x - m.x);
        this.treffe(t.ziel, dps * dt, t, true);
        if (kette) {
          // springt von Ziel zu Ziel, jedes Mal etwas schwaecher
          const schon = new Set<Gegner>([t.ziel]);
          let von = t.ziel;
          let anteil = 1;
          for (let i = 0; i < KETTE_SPRUENGE; i++) {
            const naechster = this.naechsterBei(von, KETTE_WEITE * FELD, t.typ.trifftFlieger, schon);
            if (!naechster) break;
            anteil *= KETTE_ANTEIL;
            this.treffe(naechster, dps * anteil * dt, t, true);
            t.kette.push(naechster);
            schon.add(naechster);
            von = naechster;
          }
        }
        continue;
      }

      t.abklingen = Math.max(0, t.abklingen - dt);
      // Geschuetz folgt dem Ziel auch zwischen den Schuessen
      if (t.ziel && t.ziel.leben > 0 && Math.hypot(t.ziel.x - m.x, t.ziel.y - m.y) <= this.reichweite(t) * FELD) {
        t.blick = Math.atan2(t.ziel.y - m.y, t.ziel.x - m.x);
      }
      if (t.abklingen > 0) continue;
      const ziel = this.zielSuchen(t);
      t.ziel = ziel;
      if (!ziel) continue;
      t.abklingen = 1 / (t.typ.takt * this.auraFaktor(t));
      t.blick = Math.atan2(ziel.y - m.y, ziel.x - m.x);
      t.wippen = 0.18;
      const ziele = [ziel];
      if (t.spezial === "streuschuss") {
        const schon = new Set(ziele);
        for (let i = 0; i < 2; i++) {
          const weiteres = this.zielSuchen(t, schon);
          if (!weiteres) break;
          ziele.push(weiteres);
          schon.add(weiteres);
        }
      }
      if (t.spezial === "doppelwurf") ziele.push(this.zielSuchen(t, new Set([ziel])) ?? ziel);
      ziele.forEach((z, i) => this.feuere(t, z, i));
      this.melde(t.typ.geschoss === "lehm" ? "schuss_lehm" : "schuss_samen");
    }
  }

  private feuere(t: Turm, ziel: Gegner, nummer: number): void {
    const m = mitte(t.zelle);
    const mu = t.typ.muendung;
    const winkel = Math.atan2(ziel.y - m.y, ziel.x - m.x);
    // Wurfarm / Armbrust: Start am Ende des Geschuetzes, sonst oben vom Sockel
    const vonX = mu ? m.x + mu.x + Math.cos(winkel) * mu.r : m.x;
    const vonY = mu ? m.y + mu.y + Math.sin(winkel) * mu.r * 0.6 : m.y - FELD * 0.9;
    const lehm = t.typ.geschoss === "lehm";
    this.geschosse.push({
      art: lehm ? "lehm" : "samen", x: vonX, y: vonY, vonX, vonY, ziel, zielX: ziel.x, zielY: ziel.y,
      zeit: -0.12 * nummer, dauer: lehm ? 0.55 : 0, schaden: this.schaden(t), spritzer: t.typ.spritzer, turm: t,
    });
  }

  private geschosseFliegen(dt: number): void {
    const bleiben: Geschoss[] = [];
    for (const s of this.geschosse) {
      s.zeit += dt;
      if (s.zeit < 0) {
        bleiben.push(s);
        continue;
      }
      if (s.ziel.leben > 0) {
        s.zielX = s.ziel.x;
        s.zielY = s.ziel.y;
      }
      if (s.art === "lehm") {
        const p = Math.min(1, s.zeit / s.dauer);
        s.x = s.vonX + (s.zielX - s.vonX) * p;
        s.y = s.vonY + (s.zielY - s.vonY) * p;
        if (p < 1) {
          bleiben.push(s);
          continue;
        }
        this.einschlag(s);
        continue;
      }
      const tempo = 9 * FELD;
      const dx = s.zielX - s.x;
      const dy = s.zielY - s.y;
      const d = Math.hypot(dx, dy);
      if (d > tempo * dt) {
        s.x += (dx / d) * tempo * dt;
        s.y += (dy / d) * tempo * dt;
        bleiben.push(s);
        continue;
      }
      if (s.ziel.leben > 0) {
        this.treffe(s.ziel, s.schaden, s.turm, false);
        if (s.turm.spezial === "durchschlag") {
          const zweites = this.naechsterBei(s.ziel, FELD, true);
          if (zweites) this.treffe(zweites, s.schaden, s.turm, false);
        }
      }
    }
    this.geschosse = bleiben;
  }

  private einschlag(s: Geschoss): void {
    const r = s.spritzer * FELD;
    this.effekte.push({ art: "spritzer", x: s.zielX, y: s.zielY, zeit: 0, dauer: 0.35, menge: 0 });
    for (const g of this.gegner) {
      if (g.leben <= 0 || g.typ.fliegt) continue;
      if (g !== s.ziel && Math.hypot(g.x - s.zielX, g.y - s.zielY) > r) continue;
      if (g === s.ziel && Math.hypot(g.x - s.zielX, g.y - s.zielY) > FELD) continue;
      this.treffe(g, s.schaden, s.turm, false);
      if (s.turm.spezial === "klebelehm" && g.leben > 0) {
        g.bremse = Math.min(g.bremse, 0.6);
        g.bremsZeit = 1.5;
      } else if (s.turm.typ.bremstTreffer && g.leben > 0) {
        g.bremse = Math.min(g.bremse, 0.75);
        g.bremsZeit = Math.max(g.bremsZeit, s.turm.typ.bremstTreffer);
      }
    }
  }

  private naechsterBei(g: Gegner, r: number, flieger: boolean, ausser?: ReadonlySet<Gegner>): Gegner | null {
    let bester: Gegner | null = null;
    let besteD = r;
    for (const o of this.gegner) {
      if (o === g || o.leben <= 0 || (o.typ.fliegt && !flieger) || ausser?.has(o)) continue;
      const d = Math.hypot(o.x - g.x, o.y - g.y);
      if (d <= besteD) {
        besteD = d;
        bester = o;
      }
    }
    return bester;
  }

  /** Schaden anwenden. Strahl und Glut ignorieren den Panzer, Nebel halbiert (ausser Klarer Linse). */
  private treffe(g: Gegner, menge: number, t: Turm, durchPanzer: boolean): void {
    if (g.leben <= 0) return;
    let d = durchPanzer ? menge : Math.max(0, menge - g.typ.panzer);
    if (!durchPanzer && d === 0) {
      this.effekte.push({ art: "prall", x: g.x, y: g.y, zeit: 0, dauer: 0.3, menge: 0 });
      this.melde("prall");
      return;
    }
    if (g.typ.nebel < 1 && t.spezial !== "klarelinse") d *= g.typ.nebel;
    g.leben -= d;
    if (!durchPanzer) g.blitz = 0.12;
    if (g.leben <= 0) {
      this.gluehwuermchen += g.typ.beute;
      this.effekte.push({ art: "beute", x: g.x, y: g.y, zeit: 0, dauer: 0.8, menge: g.typ.beute });
      this.effekte.push({ art: "tod", x: g.x, y: g.y, zeit: 0, dauer: 0.5, menge: g.typ.groesse });
      this.melde("tod");
      if (g.typ.art === "waechter") this.melde("bossTot");
    } else if (!durchPanzer) this.melde("treffer");
  }

  // ------------------------------------------------------------- Ende

  private pruefeWellenende(): void {
    if (this.warteschlange.length > 0 || this.gegner.length > 0) return;
    this.gluehwuermchen += wellenBonus(this.welle);
    this.geschosse = [];
    this.melde("wellenende");
    if (this.welle >= WELLEN.length) this.ende("sieg");
    else {
      this.phase = "bau";
      this.aktualisiereWege();
    }
  }

  private ende(phase: "sieg" | "niederlage"): void {
    this.phase = phase;
    this.melde(phase);
    const geschafft = phase === "sieg" ? this.welle : this.welle - 1;
    this.punkte = geschafft * PUNKTE_PRO_WELLE + Math.max(0, this.flammen) * PUNKTE_PRO_FLAMME;
  }
}
