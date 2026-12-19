/**
 * Spieluebergreifende Erfolge.
 *
 * Jedes Spiel meldet nur "das ist passiert" (unlock), der Hub zeigt den Rest.
 * Die Liste waechst mit jedem Spiel mit - der Zaehler im Hub rechnet
 * automatisch gegen die Gesamtzahl.
 */

import { Store } from "./save";

export interface Achievement {
  id: string;
  /** zu welchem Spiel es gehoert, oder "arcade" fuer seitenweite Erfolge */
  game: string;
  title: string;
  hint: string;
  /** versteckte Erfolge zeigt der Hub erst nach dem Freischalten an */
  secret?: boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: "arcade.first-visit", game: "arcade", title: "Angekommen", hint: "Den Hub zum ersten Mal geöffnet" },
  { id: "arcade.first-play", game: "arcade", title: "Erster Zug", hint: "Irgendein Spiel gestartet" },
  { id: "arcade.three-games", game: "arcade", title: "Spielhalle", hint: "Drei verschiedene Spiele gespielt" },
  { id: "arcade.all-games", game: "arcade", title: "Komplettist", hint: "Jedes Spiel der Arcade einmal gespielt" },
  { id: "arcade.night-owl", game: "arcade", title: "Nachtschicht", hint: "Zwischen 2 und 5 Uhr gespielt", secret: true },
  { id: "arcade.duck-whisperer", game: "arcade", title: "Entenflüsterer", hint: "Eine Ente am See angeklickt", secret: true },

  { id: "breakout.first-level", game: "breakout", title: "Durchbruch", hint: "Das erste Level in Breakout geschafft" },
  { id: "breakout.flawless", game: "breakout", title: "Ohne Kratzer", hint: "Ein Breakout-Level ohne Lebensverlust geschafft" },
  { id: "breakout.all-levels", game: "breakout", title: "Abgeräumt", hint: "Alle Level in Breakout geschafft" },

  { id: "tetris.tetris", game: "tetris", title: "Vierer", hint: "In Tetris vier Reihen auf einmal abgeräumt" },
  { id: "tetris.t-spin", game: "tetris", title: "Drehwurm", hint: "Mit einem T-Spin Reihen abgeräumt" },
  { id: "tetris.level-10", game: "tetris", title: "Überschall", hint: "In Tetris Level 10 erreicht" },
  { id: "tetris.perfect-clear", game: "tetris", title: "Tabula rasa", hint: "Das ganze Tetris-Feld leer geräumt", secret: true },

  { id: "towerdefense.first-wave", game: "towerdefense", title: "Erste Nacht", hint: "In OpenTowerDefense die erste Welle überstanden" },
  { id: "towerdefense.boss", game: "towerdefense", title: "Der Nebel lichtet sich", hint: "Den Nebel-Wächter besiegt" },
  { id: "towerdefense.win", game: "towerdefense", title: "Das Ufer ist sicher", hint: "Alle 20 Wellen in OpenTowerDefense geschafft" },
  { id: "towerdefense.big-quak", game: "towerdefense", title: "Großer Quak", hint: "Mit einem Quak zehn Gegner erstarren lassen" },
  { id: "minesweeper.first", game: "minesweeper", title: "Erste Wabe", hint: "Eine Wabe in Wabenwerk gelöst" },
  { id: "minesweeper.daily", game: "minesweeper", title: "Tagwerk", hint: "Die Tageswabe gelöst" },
  { id: "minesweeper.fast", game: "minesweeper", title: "Flinke Biene", hint: "Eine mittlere Wabe in unter zwei Minuten gelöst" },
  { id: "minesweeper.gross", game: "minesweeper", title: "Ganzer Stock", hint: "Eine große Wabe gelöst" },
  { id: "minesweeper.pure", game: "minesweeper", title: "Reine Logik", hint: "Eine große Wabe ohne Tipp gelöst" },
  { id: "minesweeper.no-flags", game: "minesweeper", title: "Fahnenlos", hint: "Eine Wabe gelöst, ohne eine einzige Fahne zu setzen", secret: true },

  { id: "sudoku.first", game: "sudoku", title: "Erster Stein", hint: "Ein Rätsel im Steingarten gelöst" },
  { id: "sudoku.week", game: "sudoku", title: "Eine Woche im Sand", hint: "Das Tagesrätsel sieben Tage in Folge gelöst" },
  { id: "sudoku.lantern", game: "sudoku", title: "Laternenlicht", hint: "14 Tage in Folge: die Steinlaterne leuchtet" },
  { id: "sudoku.maple", game: "sudoku", title: "Ahornrot", hint: "30 Tage in Folge gelöst" },
  { id: "sudoku.flawless", game: "sudoku", title: "Ohne Fehl", hint: "Ein Steingarten-Rätsel ohne einen einzigen Fehler gelöst" },
  { id: "sudoku.hard", game: "sudoku", title: "Harte Nuss", hint: "Ein knifflig-schweres Rätsel gelöst" },
  { id: "sudoku.garden", game: "sudoku", title: "Gartenmeister", hint: "Jedes Stück im Garten gebaut" },
  { id: "sudoku.rake", game: "sudoku", title: "Frisch geharkt", hint: "Eine Harke hat deine Serie gerettet", secret: true },

  { id: "towerdefense.flawless", game: "towerdefense", title: "Kein Flackern", hint: "OpenTowerDefense gewonnen, ohne eine Flamme zu verlieren", secret: true },
];

interface AchievementState {
  unlocked: Record<string, number>; // id -> Zeitstempel
  played: string[]; // Spiel-ids, die schon gestartet wurden
}

export const achievementStore = new Store<AchievementState>({
  key: "arcade.achievements",
  version: 1,
  defaults: { unlocked: {}, played: [] },
});

type Listener = (achievement: Achievement) => void;
const listeners = new Set<Listener>();

/** Der Hub haengt sich hier ein, um die Toast-Meldung zu zeigen. */
export function onUnlock(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function byId(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

export function isUnlocked(id: string): boolean {
  return id in achievementStore.load().unlocked;
}

export function unlockedIds(): string[] {
  return Object.keys(achievementStore.load().unlocked);
}

export function progress(): { done: number; total: number } {
  const unlocked = new Set(unlockedIds());
  const known = ACHIEVEMENTS.filter((a) => unlocked.has(a.id));
  return { done: known.length, total: ACHIEVEMENTS.length };
}

/** Schaltet frei. Gibt zurueck, ob es neu war (nur dann feiert der Hub). */
export function unlock(id: string): boolean {
  if (isUnlocked(id)) return false;

  const achievement = byId(id);
  if (!achievement) return false;

  achievementStore.update((state) => ({
    ...state,
    unlocked: { ...state.unlocked, [id]: Date.now() },
  }));

  for (const listener of listeners) listener(achievement);
  return true;
}

/** Merkt sich, dass ein Spiel gestartet wurde, und zieht die Meilensteine nach. */
export function markPlayed(gameId: string, totalGames: number): void {
  const state = achievementStore.update((current) =>
    current.played.includes(gameId)
      ? current
      : { ...current, played: [...current.played, gameId] },
  );

  unlock("arcade.first-play");
  if (state.played.length >= 3) unlock("arcade.three-games");
  if (totalGames > 0 && state.played.length >= totalGames) {
    unlock("arcade.all-games");
  }

  const hour = new Date().getHours();
  if (hour >= 2 && hour < 5) unlock("arcade.night-owl");
}

export function playedGames(): string[] {
  return achievementStore.load().played;
}
