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

export interface TurmTyp {
  art: TurmArt;
  name: string;
  /** Sockel-Sprite in bilder/tuerme */
  sockel: string;
  /** Enten-Sprite in bilder/enten (ohne _richtung.png) */
  ente: string;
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
}

const SCHADEN: Ausbau = { id: "schaden", name: "Mehr Schaden", text: "+50 % Schaden" };
const WEITE: Ausbau = { id: "reichweite", name: "Mehr Reichweite", text: "+0,75 Felder" };

export const TUERME: TurmTyp[] = [
  {
    art: "katapult", name: "Schilf-Katapult", sockel: "sockel_katapult", ente: "erpel_zwille",
    kosten: 50, reichweite: 2.5, schaden: 10, takt: 0.8, spritzer: 0.7, licht: 1, trifftFlieger: false, geschoss: "lehm",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "klebelehm", name: "Klebelehm", text: "Treffer bremsen 1,5 s" },
      { id: "doppelwurf", name: "Doppelwurf", text: "zwei Kugeln pro Wurf" },
    ],
    farbe: "#c98b55", rolle: "Allrounder, Spritzschaden, trifft keine Flieger",
  },
  {
    art: "blasrohr", name: "Binsen-Blasrohr", sockel: "sockel_blasrohr", ente: "erpel_blasrohr",
    kosten: 40, reichweite: 3, schaden: 3, takt: 2.5, spritzer: 0, licht: 0, trifftFlieger: true, geschoss: "samen",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "durchschlag", name: "Durchschlag", text: "trifft zwei hintereinander" },
      { id: "streuschuss", name: "Streuschuss", text: "drei Körner im Fächer" },
    ],
    farbe: "#e8d9a8", rolle: "schnell, trifft Flieger, dunkel",
  },
  {
    art: "lampion", name: "Lampion-Bremse", sockel: "sockel_lampion", ente: "ente_laterne",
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
    art: "fackel", name: "Fackel-Fokus", sockel: "sockel_fackel", ente: "ente_linse",
    kosten: 120, reichweite: 2.5, schaden: 5, takt: 0, spritzer: 0, licht: 2, trifftFlieger: true, geschoss: "strahl",
    stufe2: [SCHADEN, WEITE],
    stufe3: [
      { id: "kettenstrahl", name: "Kettenstrahl", text: "springt auf 2 weitere Ziele" },
      { id: "klarelinse", name: "Klare Linse", text: "voller Schaden durch Nebel" },
    ],
    farbe: "#ffcf6b", rolle: "Dauerstrahl, wird stärker auf einem Ziel",
  },
  {
    art: "kommandant", name: "Kommandant-Erpel", sockel: "sockel_kommandant", ente: "kommandant",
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
];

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
