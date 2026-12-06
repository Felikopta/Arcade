/**
 * Die Tuerme und ihre Besatzung. Reichweite und Licht in Feldern,
 * Takt = Schuesse pro Sekunde. Startwerte, noch nicht ausbalanciert.
 */

export type TurmArt = "katapult" | "blasrohr" | "lampion" | "fackel" | "kommandant";

export interface Ausbau {
  id: string;
  name: string;
  text: string;
}

export type TurmSatz = "ufer" | "winter";

export interface TurmTyp {
  /** eindeutiger Schluessel */
  id: string;
  /** Mechanik: Wintertuerme nutzen dieselben fuenf Arten wie die Ufertuerme */
  art: TurmArt;
  /** zu welchem Turmsatz er gehoert (Leiste unten) */
  satz: TurmSatz;
  name: string;
  /** Sockel-Sprite in bilder/tuerme */
  sockel: string;
  /** Enten-Sprite in bilder/enten (ohne _richtung.png), null = Turm ohne Ente */
  ente: string | null;
  /** Ente steht neben dem Turm statt darauf */
  enteDaneben?: boolean;
  /** Geschuetz wird im Code gezeichnet und dreht sich zum Ziel */
  geschuetz?: "wurfarm" | "armbrust" | "schuessel";
  /** Bild fuer die Leiste (Sockel samt Geschuetz) */
  ikone?: string;
  /** Wo das Geschoss startet: Drehpunkt relativ zur Feldmitte und Armlaenge (Spielfeld-Pixel) */
  muendung?: { x: number; y: number; r: number };
  kosten: number;
  reichweite: number;
  schaden: number;
  takt: number;
  /** Spritzschaden im Umkreis (Felder) um den Einschlag, 0 = nur das Ziel */
  spritzer: number;
  /** Lichtradius in Feldern, 0 = dunkel */
  licht: number;
  trifftFlieger: boolean;
  geschoss: "lehm" | "samen" | "strahl" | null;
  /** Stufe 2: eine von zwei Verstaerkungen */
  stufe2: [Ausbau, Ausbau];
  /** Stufe 3: Spezialisierung */
  stufe3: [Ausbau, Ausbau];
  farbe: string;
  rolle: string;
  /** Treffer bremsen immer so viele Sekunden (Schneeball) */
  bremstTreffer?: number;
  /** Schaden pro Sekunde im ganzen Lichtkreis (Glut-Laterne) */
  glut?: number;
  /** schnelleres Aufladen des Strahls (Waerme-Strahler) */
  aufladen?: number;
}

const SCHADEN: Ausbau = { id: "schaden", name: "Mehr Schaden", text: "+50 % Schaden" };
const WEITE: Ausbau = { id: "reichweite", name: "Mehr Reichweite", text: "+0,75 Felder" };

export const TUERME: TurmTyp[] = [
  {
    id: "katapult", art: "katapult", satz: "ufer", name: "Schilf-Katapult", sockel: "sockel_katapult", ente: "erpel_zwille",
    kosten: 50, reichweite: 2.5, schaden: 10, takt: 0.8, spritzer: 0.7, licht: 1, trifftFlieger: false, geschoss: "lehm",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "klebelehm", name: "Klebelehm", text: "Treffer bremsen 1,5 s" },
      { id: "doppelwurf", name: "Doppelwurf", text: "zwei Kugeln pro Wurf" },
    ],
    farbe: "#c98b55", rolle: "Allrounder, Spritzschaden, trifft keine Flieger",
  },
  {
    id: "blasrohr", art: "blasrohr", satz: "ufer", name: "Binsen-Blasrohr", sockel: "sockel_blasrohr", ente: "erpel_blasrohr",
    kosten: 40, reichweite: 3, schaden: 3, takt: 2.5, spritzer: 0, licht: 0, trifftFlieger: true, geschoss: "samen",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "durchschlag", name: "Durchschlag", text: "trifft zwei hintereinander" },
      { id: "streuschuss", name: "Streuschuss", text: "drei Körner im Fächer" },
    ],
    farbe: "#e8d9a8", rolle: "schnell, trifft Flieger, dunkel",
  },
  {
    id: "lampion", art: "lampion", satz: "ufer", name: "Lampion-Bremse", sockel: "sockel_lampion", ente: "ente_laterne",
    kosten: 60, reichweite: 3, schaden: 0, takt: 0, spritzer: 0, licht: 3, trifftFlieger: true, geschoss: null,
    stufe2: [
      { id: "reichweite", name: "Größeres Licht", text: "+1 Feld Lichtradius" },
      { id: "bremse", name: "Stärker bremsen", text: "45 % statt 30 %" },
    ],
    stufe3: [
      { id: "irrlicht", name: "Irrlicht", text: "Gegner laufen kurz rückwärts" },
      { id: "glutkranz", name: "Glutkranz", text: "Schaden im ganzen Lichtkreis" },
    ],
    farbe: "#f2a34a", rolle: "kein Schaden, bremst im Licht, lenkt Wege",
  },
  {
    id: "fackel", art: "fackel", satz: "ufer", name: "Fackel-Fokus", sockel: "sockel_fackel", ente: "ente_linse",
    kosten: 120, reichweite: 2.5, schaden: 5, takt: 0, spritzer: 0, licht: 2, trifftFlieger: true, geschoss: "strahl",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "kettenstrahl", name: "Kettenstrahl", text: "springt auf 2 weitere Ziele" },
      { id: "klarelinse", name: "Klare Linse", text: "voller Schaden durch Nebel" },
    ],
    farbe: "#ffcf6b", rolle: "Dauerstrahl, wird stärker auf einem Ziel",
  },
  {
    id: "kommandant", art: "kommandant", satz: "ufer", name: "Kommandant-Erpel", sockel: "sockel_kommandant", ente: "kommandant",
    kosten: 150, reichweite: 2, schaden: 0, takt: 0, spritzer: 0, licht: 0, trifftFlieger: false, geschoss: null,
    stufe2: [
      { id: "reichweite", name: "Weite Aura", text: "+1 Feld Aura" },
      { id: "schnell", name: "Schneller Quak", text: "Quak alle 20 s" },
    ],
    stufe3: [
      { id: "schlachtruf", name: "Schlachtruf", text: "+35 % Feuerrate" },
      { id: "donnerquak", name: "Donnerquak", text: "Gegner erstarren 2 s" },
    ],
    farbe: "#8fb3d9", rolle: "schießt nicht, +20 % Feuerrate in der Aura, Großer Quak, nur einmal",
  },
  // ---- Wintertuerme (Eisloch): Schneebauten, warmes Orange nur von Glut ----
  {
    id: "schneeball", art: "katapult", satz: "winter", name: "Schneeball-Werfer", sockel: "sockel_schneeball", ente: "erpel_zwille", geschuetz: "wurfarm", ikone: "ikone_schneeball",
    muendung: { x: 16, y: -11, r: 20 },
    kosten: 55, reichweite: 2.5, schaden: 9, takt: 0.8, spritzer: 0.8, licht: 0, trifftFlieger: false, geschoss: "lehm",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "klebelehm", name: "Pappschnee", text: "Treffer bremsen 1,5 s stärker" },
      { id: "doppelwurf", name: "Doppelwurf", text: "zwei Schneebälle pro Wurf" },
    ],
    farbe: "#eef4fb", rolle: "Spritzschaden, Treffer bremsen kurz, trifft keine Flieger", bremstTreffer: 0.8,
  },
  {
    id: "eiszapfen", art: "blasrohr", satz: "winter", name: "Eiszapfen-Turm", sockel: "sockel_eiszapfen", ente: null, geschuetz: "armbrust", ikone: "ikone_eiszapfen",
    muendung: { x: 0, y: -35, r: 12 },
    kosten: 50, reichweite: 3.5, schaden: 6, takt: 1.4, spritzer: 0, licht: 0, trifftFlieger: true, geschoss: "samen",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "durchschlag", name: "Langer Zapfen", text: "durchbohrt zwei hintereinander" },
      { id: "streuschuss", name: "Splitterhagel", text: "drei Zapfen im Fächer" },
    ],
    farbe: "#bfe3f5", rolle: "weit, harte Einzelschüsse, trifft Flieger",
  },
  {
    id: "glut", art: "lampion", satz: "winter", name: "Glut-Laterne", sockel: "sockel_glut", ente: "ente_laterne",
    kosten: 70, reichweite: 3, schaden: 0, takt: 0, spritzer: 0, licht: 3, trifftFlieger: true, geschoss: null,
    stufe2: [
      { id: "reichweite", name: "Größere Glut", text: "+1 Feld Lichtradius" },
      { id: "bremse", name: "Stärker bremsen", text: "45 % statt 30 %" },
    ],
    stufe3: [
      { id: "irrlicht", name: "Irrlicht", text: "Gegner laufen kurz rückwärts" },
      { id: "glutkranz", name: "Glutkranz", text: "viel mehr Hitze im Lichtkreis" },
    ],
    farbe: "#f2a34a", rolle: "bremst im Licht, wärmt leicht (1 Schaden/s), lenkt Wege", glut: 1,
  },
  {
    id: "waerme", art: "fackel", satz: "winter", name: "Wärme-Strahler", sockel: "sockel_waerme", ente: "ente_linse", enteDaneben: true, geschuetz: "schuessel", ikone: "ikone_waerme",
    kosten: 120, reichweite: 3, schaden: 4, takt: 0, spritzer: 0, licht: 1, trifftFlieger: true, geschoss: "strahl",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "kettenstrahl", name: "Hitzewelle", text: "springt auf 2 weitere Ziele" },
      { id: "klarelinse", name: "Klarer Spiegel", text: "voller Schaden durch Nebel" },
    ],
    farbe: "#ff9a4d", rolle: "Dauerstrahl, lädt 50 % schneller auf", aufladen: 1.5,
  },
];

/** Indizes der Tuerme eines Satzes; der Kommandant gehoert zu beiden */
export function turmSatz(satz: TurmSatz): number[] {
  const r: number[] = [];
  TUERME.forEach((t, i) => {
    if (t.satz === satz && t.art !== "kommandant") r.push(i);
  });
  r.push(TUERME.findIndex((t) => t.art === "kommandant"));
  return r;
}

/** Anteil der investierten Gluehwuermchen beim Verkaufen */
export const VERKAUFS_ANTEIL = 0.7;
/** Ausbaukosten als Anteil der Baukosten */
export const KOSTEN_STUFE2 = 0.6;
export const KOSTEN_STUFE3 = 1.0;
/** Abklingzeit nach dem Licht-Abdecken, Sekunden */
export const LICHT_ABKLINGZEIT = 5;
/** Lampion: so stark werden Gegner im Licht gebremst (Faktor aufs Tempo) */
export const LAMPION_BREMSE = 0.7;
export const LAMPION_BREMSE_STARK = 0.55;
/** Fackel: Strahl wird pro Sekunde auf demselben Ziel um so viel staerker, bis x4 */
export const FACKEL_AUFLADEN = 1;
export const FACKEL_MAX = 3;
/** Kettenstrahl: Spruenge, Sprungweite (Felder) und Schadensanteil pro Sprung */
export const KETTE_SPRUENGE = 2;
export const KETTE_WEITE = 2;
export const KETTE_ANTEIL = 0.7;
/** Kommandant: Feuerrate in der Aura, Grosser Quak */
export const AURA_BONUS = 0.2;
export const AURA_BONUS_STARK = 0.35;
export const QUAK_ABKLINGZEIT = 30;
export const QUAK_ABKLINGZEIT_SCHNELL = 20;
export const QUAK_STARRE = 1;
export const QUAK_STARRE_STARK = 2;
