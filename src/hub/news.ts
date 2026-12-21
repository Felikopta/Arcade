/**
 * Neuigkeiten auf der Startseite. Neueste zuerst; der Hub zeigt die ersten vier.
 * Neue Meldung: oben eine Zeile dazu.
 */

export type NewsTag = "Neues Spiel" | "Werkstatt" | "Rangliste";

export interface NewsEntry {
  /** ISO-Datum, z. B. "2026-11-29" */
  date: string;
  tag: NewsTag;
  title: string;
  text: string;
  /** Spiel, zu dem die Meldung gehoert (faerbt die Marke ein) */
  game?: string;
}

export const NEWS: NewsEntry[] = [
  {
    date: "2026-12-21",
    tag: "Rangliste",
    title: "Steingarten kommt in die Rangliste",
    text: "Gleich mit zwei Wertungen: alle gelösten Rätsel und deine längste Serie. Was du bisher gelöst hast, zählt mit.",
    game: "sudoku",
  },
  {
    date: "2026-12-19",
    tag: "Neues Spiel",
    title: "Steingarten ist da",
    text: "Jeden Tag ein Sudoku, vom leichten Montag bis zum kniffligen Sonntag. Jeder gelöste Tag lässt deinen Zen-Garten wachsen, mit Laterne, Ahorn und später Bambusbrunnen, Holzbrücke und Teepavillon. Eine Harke fängt einen verpassten Tag auf.",
    game: "sudoku",
  },
  {
    date: "2026-12-13",
    tag: "Neues Spiel",
    title: "Wabenwerk ist als Beta spielbar",
    text: "Minesweeper auf Bienenwaben, mit einer Tageswabe für alle. Jede Wabe ist ohne Raten lösbar, und der Tipp-Knopf zeigt dir, warum. Noch eine Beta: Rangliste und Feinschliff kommen.",
    game: "minesweeper",
  },
  {
    date: "2026-12-05",
    tag: "Werkstatt",
    title: "OpenTowerDefense bekommt noch ein Update",
    text: "Die Enten am Laternenufer sind bald spielbar, und danach kommt noch ein größeres Update mit mehr Inhalt.",
    game: "towerdefense",
  },
  {
    date: "2026-11-29",
    tag: "Rangliste",
    title: "Die weltweite Rangliste ist da",
    text: "Für Breakout und Tetris. Ein Name genügt, keine Anmeldung.",
  },
  {
    date: "2026-11-29",
    tag: "Neues Spiel",
    title: "Tetris ist online",
    text: "Drehen nach SRS, Steine aus dem 7-Bag, und mit C legst du einen Stein zur Seite.",
    game: "tetris",
  },
  {
    date: "2026-11-29",
    tag: "Werkstatt",
    title: "Als Nächstes: Enten verteidigen ihr Nest",
    text: "Tower Defense, bei dem die Gegner per Flow-Field in acht Richtungen den kürzesten Weg suchen.",
    game: "towerdefense",
  },
  {
    date: "2026-11-22",
    tag: "Neues Spiel",
    title: "EconomySim läuft im Browser",
    text: "Ein ganzes Unity-Spiel, das auch weiterrechnet, wenn du weg bist.",
    game: "marketsim",
  },
  {
    date: "2026-11-15",
    tag: "Neues Spiel",
    title: "Breakout",
    text: "Ein Ball, eine Wand, und die Frage, wo genau er aufkommt.",
    game: "breakout",
  },
];
