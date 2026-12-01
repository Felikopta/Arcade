/**
 * Die Nachtwesen. Tempo in Feldern pro Sekunde, Leben in Welle 1.
 *
 * lichtscheu: so viel teurer wird ein Feld pro Helligkeitsstufe. Das Wiesel
 * (4) macht weite Umwege, der Molch (1) kaum, Falter und Boss gar nicht.
 */

export type GegnerArt = "wiesel" | "molch" | "falter" | "waechterKlein" | "waechter";

/** Welche Wegkarte ein Gegner benutzt. Falter fliegen und brauchen keine. */
export type WegArt = "wiesel" | "molch" | "kurz";

export interface GegnerTyp {
  art: GegnerArt;
  name: string;
  /** Dateiname der Sprites in bilder/gegner (ohne _richtung.png) */
  bild: string;
  tempo: number;
  leben: number;
  lichtscheu: number;
  /** wird von jedem Treffer abgezogen (nicht vom Fackelstrahl) */
  panzer: number;
  /** Schlamm kostet und bremst ihn nicht */
  schlammFrei: boolean;
  fliegt: boolean;
  weg: WegArt | null;
  beute: number;
  /** so viele Flammen loescht er an der Laterne */
  loescht: number;
  /** Nebel: Schaden wird mit diesem Faktor genommen (1 = normal) */
  nebel: number;
  /** verschluckt Licht von Tuermen in diesem Umkreis (Felder), 0 = nein */
  schlucktLicht: number;
  /** Sprite-Hoehe in Feldern */
  groesse: number;
  /** Farbe der Wegvorschau */
  farbe: string;
}

export const GEGNER: Record<GegnerArt, GegnerTyp> = {
  wiesel: {
    art: "wiesel", name: "Schatten-Wiesel", bild: "wiesel", tempo: 2.3, leben: 14, lichtscheu: 4, panzer: 0,
    schlammFrei: false, fliegt: false, weg: "wiesel", beute: 5, loescht: 1, nebel: 1, schlucktLicht: 0,
    groesse: 0.75, farbe: "#dfe4ec",
  },
  molch: {
    art: "molch", name: "Panzer-Molch", bild: "molch", tempo: 0.8, leben: 40, lichtscheu: 1, panzer: 3,
    schlammFrei: true, fliegt: false, weg: "molch", beute: 10, loescht: 1, nebel: 1, schlucktLicht: 0,
    groesse: 0.75, farbe: "#7fd18b",
  },
  falter: {
    art: "falter", name: "Dämmerungs-Nachtfalter", bild: "falter", tempo: 1.4, leben: 18, lichtscheu: 0, panzer: 0,
    schlammFrei: false, fliegt: true, weg: null, beute: 6, loescht: 1, nebel: 1, schlucktLicht: 0,
    groesse: 0.65, farbe: "#b9a2e3",
  },
  waechterKlein: {
    art: "waechterKlein", name: "Kleiner Nebel-Wächter", bild: "nebelwaechter", tempo: 0.5, leben: 260, lichtscheu: 0,
    panzer: 0, schlammFrei: false, fliegt: false, weg: "kurz", beute: 30, loescht: 3, nebel: 0.5, schlucktLicht: 1,
    groesse: 1.15, farbe: "#a9bcdc",
  },
  waechter: {
    art: "waechter", name: "Nebel-Wächter", bild: "nebelwaechter", tempo: 0.42, leben: 900, lichtscheu: 0,
    panzer: 0, schlammFrei: false, fliegt: false, weg: "kurz", beute: 80, loescht: 5, nebel: 0.5, schlucktLicht: 1,
    groesse: 1.7, farbe: "#a9bcdc",
  },
};

/** Lichtscheu und Schlamm je Wegkarte */
/**
 * Duennes Eis (Karte Eisloch): eis = Preis des Feldes, eisTempo = Faktor aufs Tempo.
 * Das leichte Wiesel rutscht schnell drueber, der schwere Molch bricht fast ein
 * und meidet es, der Waechter stapft langsam hinueber.
 */
export const WEG_EIGENSCHAFTEN: Record<WegArt, { lichtscheu: number; schlammFrei: boolean; eis: number; eisTempo: number }> = {
  wiesel: { lichtscheu: 4, schlammFrei: false, eis: 1, eisTempo: 1.35 },
  molch: { lichtscheu: 1, schlammFrei: true, eis: 4, eisTempo: 0.5 },
  kurz: { lichtscheu: 0, schlammFrei: false, eis: 2, eisTempo: 0.8 },
};
