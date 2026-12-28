/**
 * Der Katalog. Eine Zeile pro Spiel - der Hub baut daraus die Karten,
 * der Router weiss daraus, was er laden darf.
 *
 * Neues Spiel fertig? status auf "ready" setzen und in loaders unten eintragen -
 * oder, als fertige Seite, nach public/games/<build>/ legen.
 */

import type { Game } from "../shell/loop";

export type GameStatus = "ready" | "next" | "soon";
/** "ts" laeuft auf der Game-Shell, "unity" und "html" sind fertige Seiten im iframe. */
export type GameKind = "ts" | "unity" | "html";

export interface GameEntry {
  id: string;
  title: string;
  /** "KW46", "Ferien", "Jän" */
  week: string;
  dates: string;
  status: GameStatus;
  kind: GameKind;
  /** ein Satz, der neugierig macht */
  tagline: string;
  /** was daran technisch neu war */
  tech: string;
  /** Akzentfarbe der Karte, passend zur Seepalette */
  accent: string;
  /** nur fuer kind "unity" und "html": Ordner unter public/games/ */
  build?: string;
  /**
   * Fuer Spiele im iframe, die ihren eigenen Spielstand fuehren: liest daraus
   * die Zahl, die auf der Karte als Highscore steht.
   */
  readScore?: () => number;
  /** Teaservideo unter public/teaser/ (ohne Endung, .mp4 und .jpg als Standbild). */
  teaser?: string;
  /**
   * Noch nicht fertig, aber per Direktlink (#id) schon zum Testen offen. Der Hub
   * zeigt das Spiel weiter unter "Kommt noch".
   */
  testlevel?: boolean;
  /** Spielbar, aber noch nicht fertig: Hub und Buehne zeigen ein "Beta"-Schild. */
  beta?: boolean;
}

export const GAMES: GameEntry[] = [
  {
    id: "cookieclicker",
    title: "Cookie Clicker",
    week: "KW45",
    dates: "2.–8. Nov",
    status: "ready",
    kind: "html",
    tagline: "Ein Klick, dann zehn, dann rechnet die Zeit für dich weiter.",
    tech: "Offline-Fortschritt, Zahlen die sehr groß werden",
    accent: "#d98b3f",
    build: "cookieclicker",
    // Insgesamt gebackene Kekse - die einzige Zahl, die nie wieder sinkt.
    readScore: () => readSaveNumber("cookieClicker.save.v1", "totalBaked"),
  },
  {
    id: "breakout",
    title: "Breakout",
    week: "KW46",
    dates: "9.–15. Nov",
    status: "ready",
    kind: "ts",
    tagline: "Ein Ball, eine Wand, und die Frage, wo genau er aufkommt.",
    tech: "Kreis-Rechteck-Kollision",
    accent: "#e07a4f",
  },
  {
    // id und build bleiben "marketsim" - daran haengen Spielstand-Highscore und Erfolge.
    id: "marketsim",
    title: "EconomySim",
    week: "KW47",
    dates: "16.–22. Nov",
    status: "ready",
    kind: "unity",
    tagline: "Vom Taschengeld an die Spitze der Reichenliste – und das Geld arbeitet weiter, während du weg bist.",
    tech: "Unity 6 im Browser, Spielstand in IndexedDB, Offline-Einkommen",
    accent: "#7d6aa8",
    build: "marketsim",
    // Net Worth in Dollar - schreibt das Spiel bei jedem Speichern (WebPlatform.cs).
    readScore: () => readSaveNumber("economySim.stats.v1", "netWorth"),
  },
  {
    id: "tetris",
    title: "Tetris",
    week: "KW48",
    dates: "23.–29. Nov",
    status: "ready",
    kind: "ts",
    tagline: "Sieben Steine, die nie zufällig kommen, auch wenn es so wirkt.",
    tech: "SRS, 7-Bag, Lock-Delay",
    accent: "#4a7fb5",
  },
  {
    id: "towerdefense",
    title: "OpenTowerDefense",
    week: "KW49",
    dates: "30. Nov–6. Dez",
    status: "ready",
    kind: "ts",
    tagline: "Enten verteidigen die Laterne am Steg – und ihr Licht lenkt, welchen Weg die Gegner nehmen.",
    tech: "Dijkstra mit Lichtkosten, eine Wegkarte pro Gegnertyp",
    accent: "#4e8f6d",
    teaser: "towerdefense",
  },
  {
    // id bleibt "minesweeper" - daran haengen Rekord (geloeste Waben) und Erfolge.
    id: "minesweeper",
    title: "Wabenwerk",
    week: "KW50",
    dates: "7.–13. Dez",
    status: "ready",
    beta: true,
    kind: "ts",
    tagline: "Minesweeper auf Bienenwaben: sechs Nachbarn statt acht, und Raten ist nie nötig.",
    tech: "Hex-Gitter, Constraint-Solver, Seed-Zufall",
    accent: "#e9a23b",
    teaser: "wabenwerk",
  },
  {
    id: "sudoku",
    title: "Steingarten",
    week: "KW51",
    dates: "14.–20. Dez",
    status: "ready",
    kind: "ts",
    tagline: "Jeden Tag ein Sudoku – und jeder gelöste Tag lässt deinen Zen-Garten wachsen.",
    tech: "Sudoku-Generator mit eindeutiger Lösung, Daily-Streak",
    accent: "#7a8b5a",
  },
  {
    id: "verlet",
    title: "Verlet-Puzzle",
    week: "KW2",
    dates: "11.–17. Jän",
    status: "next",
    kind: "ts",
    tagline: "Seile und Tücher, die sich bewegen wie echte — aus einer Formel.",
    tech: "Verlet-Integration, Strecken-Schnitt",
    accent: "#d9a94a",
  },
  {
    id: "raycaster",
    title: "Tiefenrausch",
    week: "Ferien",
    dates: "24. Dez–6. Jän",
    status: "soon",
    testlevel: true,
    kind: "ts",
    tagline: "Mit dem Tauchboot durchs Korallenlabyrinth, und Licht ist deine einzige Waffe.",
    tech: "Raycasting per DDA, Licht pro Spalte",
    accent: "#29b8a8",
  },
  {
    id: "rts",
    title: "RTS + Ultimate Tic-Tac-Toe",
    week: "Jän",
    dates: "ab 18. Jänner",
    status: "soon",
    kind: "unity",
    tagline: "Eine KI, die drei Züge weiter denkt als sie müsste.",
    tech: "Unity-WebGL mit Flow-Field, Minimax mit Alpha-Beta",
    accent: "#8a6a4a",
    build: "rts",
  },
];

/** Liest ein Zahlenfeld aus dem localStorage-Spielstand eines eingebetteten Spiels. */
function readSaveNumber(key: string, field: string): number {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null")?.[field];
    return typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

export function byId(id: string): GameEntry | undefined {
  return GAMES.find((g) => g.id === id);
}

/**
 * Hier landen die fertigen TypeScript-Spiele. Der Hub laedt sie erst,
 * wenn jemand die Karte anklickt - die Startseite bleibt dadurch leicht,
 * auch wenn hier spaeter neun Eintraege stehen.
 *
 * Neues Spiel eintragen, zum Beispiel:
 *   tetris: () => import("../games/tetris"),
 */
export const loaders: Record<string, () => Promise<{ default: new () => Game }>> = {
  breakout: () => import("../games/breakout"),
  tetris: () => import("../games/tetris"),
  towerdefense: () => import("../games/towerdefense"),
  minesweeper: () => import("../games/wabenwerk"),
  sudoku: () => import("../games/steingarten"),
  raycaster: () => import("../games/tiefenrausch"),
};
