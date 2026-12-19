/** Fuenf Farben aus dem Design-Entwurf, dazu die abgeleiteten Toene fuer die Zustaende. */
export const FARBEN = {
  kies: "#EDE4CF",
  sand: "#E6DCC4",
  moos: "#7A8B5A",
  moosDunkel: "#4F5E35",
  stein: "#9A958C",
  steinDunkel: "#86817A",
  steinHell: "#B5B0A6",
  ahorn: "#C8472F",
  ahornDunkel: "#B23C25",
  tusche: "#2B2A28",
  zelle: "#F7F2E6",
  linieDuenn: "#CFC8B8",
  rille: "rgba(43,42,40,0.07)",
  bereich: "#E6E3CE",
  auswahl: "#C3C9A6",
  gleicheZahl: "#D8D2C2",
  vorgabe: "#2B2A28",
  eigene: "#4F5E35",
  notiz: "#5E5A52",
  text: "#3E3B36",
  fehlerGrund: "#F3D9CF",
  fehlerAuswahl: "#EBC3B5",
  fehlerZahl: "#B23C25",
  /** das warme Licht der Laterne */
  licht: "#E9B44C",
  wasser: "#AFC0BC",
  wasserHell: "#D3DFDB",
  holz: "#8B6B4A",
  holzDunkel: "#6E533A",
  bambus: "#8FA05F",
  bambusDunkel: "#6C7C42",
  erledigt: "#E2DACA",
  erledigtText: "#6B675F",
} as const;

export const SCHRIFT = {
  titel: "Fraunces, Georgia, serif",
  text: "Inter, system-ui, 'Segoe UI', sans-serif",
} as const;

/** Mischt zwei #rrggbb-Farben, f = 0 ergibt a, f = 1 ergibt b. Das Ergebnis ist wieder #rrggbb. */
export function mische(a: string, b: string, f: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const k = Math.max(0, Math.min(1, f));
  const kanal = (s: number) => Math.round(((x >> s) & 255) * (1 - k) + ((y >> s) & 255) * k);
  return "#" + ((1 << 24) | (kanal(16) << 16) | (kanal(8) << 8) | kanal(0)).toString(16).slice(1);
}
