/**
 * Alle Bilder aus bilder/ - verkleinerte Kopien von Felix' Assets (Ordner Assets/).
 * Gespeichert in doppelter Groesse fuer scharfe Retina-Displays, gezeichnet
 * wird also mit der halben Pixelgroesse.
 *
 * Skins: Eine Karte kann einen Unterordner mitbringen (z.B. bilder/winter/).
 * bild("gegner/wiesel_rechts") nimmt dann zuerst winter/gegner/wiesel_rechts
 * und nur, wenn es das nicht gibt, das normale Bild.
 *
 * Die Bilder laden im Hintergrund. Solange eins fehlt, zeichnet index.ts
 * einen einfachen Kreis als Ersatz.
 */

const URLS = import.meta.glob("./bilder/**/*.{png,jpg,webp}", { eager: true, query: "?url", import: "default" }) as Record<
  string,
  string
>;

const cache = new Map<string, HTMLImageElement>();

for (const [pfad, url] of Object.entries(URLS)) {
  if (typeof Image === "undefined") break;
  const name = pfad.replace("./bilder/", "").replace(/\.(png|jpg|webp)$/, "");
  const img = new Image();
  img.src = url;
  cache.set(name, img);
}

let skin: string | null = null;

/** Skin der aktuellen Karte setzen (null = Grundbilder). */
export function setzeSkin(name: string | null): void {
  skin = name;
}

function fertig(img: HTMLImageElement | undefined): HTMLImageElement | null {
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

/** z.B. bild("gegner/wiesel_rechts"), bild("spielfeld") */
export function bild(name: string): HTMLImageElement | null {
  if (skin) {
    const eigenes = cache.get(`${skin}/${name}`);
    if (eigenes) return fertig(eigenes);
  }
  return fertig(cache.get(name));
}

/** Bild ohne Skin-Suche, z.B. bildRoh("winter/spielfeld") fuer Vorschauen */
export function bildRoh(name: string): HTMLImageElement | null {
  return fertig(cache.get(name));
}

/** Hoehe in Feldern, in der die Gegner-Bilder gespeichert sind (siehe Skalierung im Asset-Skript). */
export const GESPEICHERTE_GROESSE: Record<string, number> = {
  wiesel: 0.75,
  molch: 0.75,
  falter: 0.65,
  nebelwaechter: 1.7,
};
