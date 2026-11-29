/**
 * Alle Bilder aus bilder/ - verkleinerte Kopien von Felix' Assets (Ordner Assets/).
 * Gespeichert in doppelter Groesse fuer scharfe Retina-Displays, gezeichnet
 * wird also mit der halben Pixelgroesse.
 *
 * Die Bilder laden im Hintergrund. Solange eins fehlt, zeichnet index.ts
 * einen einfachen Kreis als Ersatz.
 */

const URLS = import.meta.glob("./bilder/**/*.{png,jpg}", { eager: true, query: "?url", import: "default" }) as Record<
  string,
  string
>;

const cache = new Map<string, HTMLImageElement>();

for (const [pfad, url] of Object.entries(URLS)) {
  if (typeof Image === "undefined") break;
  const name = pfad.replace("./bilder/", "").replace(/\.(png|jpg)$/, "");
  const img = new Image();
  img.src = url;
  cache.set(name, img);
}

/** z.B. bild("gegner/wiesel_rechts"), bild("spielfeld") */
export function bild(name: string): HTMLImageElement | null {
  const img = cache.get(name);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

/** Hoehe in Feldern, in der die Gegner-Bilder gespeichert sind (siehe Skalierung im Asset-Skript). */
export const GESPEICHERTE_GROESSE: Record<string, number> = {
  wiesel: 0.75,
  molch: 0.75,
  falter: 0.65,
  nebelwaechter: 1.7,
};
