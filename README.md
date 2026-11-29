# Arcade

Eine Spielhalle im Browser mit selbst gebauten Spielen, direkt spielbar und
ohne Installation. Drei sind schon fertig, sechs weitere folgen bis Jänner.

**→ [felikopta.github.io/Arcade](https://felikopta.github.io/Arcade/)**

## Worum es geht

Jede Woche kommt ein Spiel dazu, und jedes bringt eine Technik mit, die im
vorigen noch nicht nötig war — Kollisionserkennung, Wegfindung, Physik,
Spielbaum-Suche, Rendering ohne 3D-Bibliothek.

Gebaut ohne Engine und ohne Framework: Canvas 2D und TypeScript, der Cookie
Clicker als schlichte HTML-Seite. Einzige Ausnahme ist EconomySim, ein
Wirtschaftsspiel in Unity, das als WebGL-Build im iframe läuft. Die Canvas-Spiele teilen sich dieselbe
Game-Shell mit festem Zeitschritt — die Logik läuft deshalb auf jedem Gerät
exakt gleich schnell, egal ob der Bildschirm 30 oder 144 Bilder pro Sekunde
zeichnet.

Die Seite ist statisch und kommt ohne Server und ohne Datenbank aus. Sie setzt
keine Cookies, lädt nichts von fremden Servern und zeichnet nichts auf.
Spielstände und Highscores bleiben im Browser.

## Die Spiele

| Spiel | Die Technik dahinter | |
|---|---|---|
| Cookie Clicker | Offline-Fortschritt, sehr große Zahlen | spielbar |
| Breakout | Kreis-Rechteck-Kollision | spielbar |
| EconomySim | Unity 6 im Browser, Offline-Einkommen, Spielstand in IndexedDB | spielbar |
| Tetris | SRS, 7-Bag, Lock-Delay | spielbar |
| Laternenufer (Tower Defense) | Dijkstra mit Lichtkosten, eine Wegkarte pro Gegnertyp | spielbar |
| Minesweeper | Constraint-Solver, immer lösbar ohne Raten | geplant |
| Verlet-Puzzle | Verlet-Integration, Seile und Tücher | geplant |
| Raycaster | DDA und Projektion, 3D ohne 3D-Engine | geplant |
| RTS + Ultimate Tic-Tac-Toe | Unity-WebGL mit Flow-Field, Minimax mit Alpha-Beta-Pruning | geplant |

## Technik

TypeScript · Canvas 2D · Unity WebGL · Vite · Vitest · GitHub Pages
