/**
 * Was im Garten steht und wann es dazukommt.
 *
 * Zwei Wege fuehren hin: die Serie (Tage in Folge, kurzer Atem) und die
 * Gesamtzahl geloester Raetsel (langer Atem, sinkt nie). Ein Element, das
 * einmal steht, bleibt stehen - auch wenn die Serie reisst.
 */

export type ElementId =
  | "stein"
  | "moos"
  | "steingruppe"
  | "laterne"
  | "ahorn"
  | "bambusbrunnen"
  | "bruecke"
  | "teepavillon";

export interface GartenElement {
  id: ElementId;
  name: string;
  /** "serie": Tage in Folge, "gesamt": insgesamt geloeste Raetsel */
  art: "serie" | "gesamt";
  ab: number;
  /** im Dativ, steht hinter "bis": "Noch 3 Tage bis zum Ahorn." */
  bis: string;
  /** der Satz im Sieg-Overlay */
  neu: string;
  /** zwei, drei Worte unter dem Bild */
  kurz: string;
}

export const ELEMENTE: readonly GartenElement[] = [
  { id: "stein", name: "Erster Stein", art: "serie", ab: 1, bis: "zum ersten Stein", neu: "Ein erster Stein ruht im Sand.", kurz: "erster Stein" },
  { id: "moos", name: "Moos", art: "serie", ab: 3, bis: "zum Moos", neu: "Moos setzt sich an den Steinen fest.", kurz: "Moos setzt an" },
  { id: "steingruppe", name: "Steingruppe", art: "serie", ab: 7, bis: "zur Steingruppe", neu: "Eine Steingruppe ordnet deinen Garten.", kurz: "Steingruppe" },
  { id: "laterne", name: "Steinlaterne", art: "serie", ab: 14, bis: "zur Steinlaterne", neu: "Eine neue Laterne erhellt deinen Garten.", kurz: "Steinlaterne" },
  { id: "ahorn", name: "Ahorn", art: "serie", ab: 30, bis: "zum Ahorn", neu: "Ein Ahorn färbt deinen Garten rot.", kurz: "der Ahorn" },
  { id: "bambusbrunnen", name: "Bambusbrunnen", art: "gesamt", ab: 20, bis: "zum Bambusbrunnen", neu: "Ein Bambusbrunnen plätschert in deinem Garten.", kurz: "Bambusbrunnen" },
  { id: "bruecke", name: "Holzbrücke", art: "gesamt", ab: 50, bis: "zur Holzbrücke", neu: "Eine Holzbrücke führt über den Bach.", kurz: "Holzbrücke" },
  { id: "teepavillon", name: "Teepavillon", art: "gesamt", ab: 100, bis: "zum Teepavillon", neu: "Ein Teepavillon öffnet seine Türen.", kurz: "Teepavillon" },
];

export function element(id: ElementId): GartenElement {
  return ELEMENTE.find((e) => e.id === id)!;
}

export function istElementId(wert: unknown): wert is ElementId {
  return typeof wert === "string" && ELEMENTE.some((e) => e.id === wert);
}

/** Wie weit ist der naechste Schritt noch weg? */
export interface Ziel {
  element: GartenElement;
  /** so viele Tage (art "serie") oder Raetsel (art "gesamt") fehlen noch */
  fehlt: number;
  /** 0..1, vom letzten erreichten Schwellenwert dieser Art bis zu diesem */
  anteil: number;
}

/** Das naechste noch nicht gebaute Element der Art, mit Abstand zum Schwellenwert. */
export function naechstesZiel(art: "serie" | "gesamt", stand: number, gebaut: readonly string[]): Ziel | null {
  const gleicheArt = ELEMENTE.filter((e) => e.art === art);
  const offen = gleicheArt.find((e) => !gebaut.includes(e.id) && e.ab > stand);
  if (!offen) return null;
  const davor = gleicheArt.filter((e) => e.ab <= stand).map((e) => e.ab);
  const start = davor.length > 0 ? Math.max(...davor) : 0;
  return { element: offen, fehlt: offen.ab - stand, anteil: Math.max(0, Math.min(1, (stand - start) / (offen.ab - start))) };
}

export function zielText(ziel: Ziel): string {
  const einheit = ziel.element.art === "serie" ? (ziel.fehlt === 1 ? "Tag" : "Tage") : "Rätsel";
  return `Noch ${ziel.fehlt} ${einheit} bis ${ziel.element.bis}.`;
}
