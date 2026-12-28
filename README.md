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
Spielstände und Highscores bleiben im Browser. Einzige Ausnahme ist die
freiwillige Rangliste: Wer will, trägt seinen Bestwert unter einem Namen ein.

## Rangliste einrichten

Die weltweite Rangliste läuft über ein kostenloses
[Supabase](https://supabase.com)-Projekt. Solange keines eingetragen ist,
taucht sie auf der Seite gar nicht auf.

1. Supabase-Account anlegen, neues Projekt erstellen (Region Frankfurt).
2. Im Dashboard unter *SQL Editor* den Inhalt von
   [`supabase/rangliste.sql`](supabase/rangliste.sql) einfügen und ausführen.
3. Unter *Project Settings → API Keys* die Projekt-URL und den öffentlichen
   Schlüssel (publishable bzw. anon key) kopieren und in
   [`src/shell/leaderboard.ts`](src/shell/leaderboard.ts) bei `RANGLISTE_URL`
   und `RANGLISTE_KEY` eintragen. Beide dürfen öffentlich sein, den geheimen
   Schlüssel (secret bzw. service_role) **nie** eintragen.
4. Damit das Gratis-Projekt nicht nach einer Woche ohne Besucher pausiert: im
   Repo unter *Settings → Secrets and variables → Actions → Variables* die
   Variablen `RANGLISTE_URL` und `RANGLISTE_KEY` mit denselben Werten anlegen.
   Die Action „Rangliste wach halten" fragt dann einmal am Tag die Liste ab.

Schummler und unpassende Namen löscht man im *Table Editor* (Tabelle
`spieler`, die Einträge in `scores` verschwinden mit). Gesperrte Wörter stehen
in der Tabelle `gesperrte_woerter`, die Obergrenze pro Spiel in
`spiel_grenzen`. Ein neues Spiel bekommt eine Rangliste, indem es dort eine
Zeile bekommt und in `RANGLISTEN_SPIELE` eingetragen wird.

Steingarten hat zwei Tafeln: `sudoku` (alle gelösten Rätsel) und `sudoku.serie`
(längste Serie in Tagen). Ihre Obergrenze wächst mit der Zeit: `start_tag` ist
der Tag, an dem das Spiel online ging, `pro_tag` der höchste Zuwachs pro Tag.
Die Serie kann so nie länger sein, als es Steingarten gibt.

Das SQL lässt sich mit [`supabase/rangliste.test.sql`](supabase/rangliste.test.sql)
gegen ein leeres lokales Postgres prüfen, die Anleitung steht oben in der Datei.

EconomySim ist dabei, obwohl sein Net Worth im Browser leicht zu fälschen ist.
Weil der Net Worth ohne Ende wächst, hat es keine echte Obergrenze, sondern
eine Sprungbremse in `spiel_grenzen`: Ein neuer Name startet bei höchstens
einer Milliarde Dollar, danach wächst der erlaubte Wert um höchstens ×10 pro
Stunde. Wer mehr einreicht, wird nicht abgelehnt, sondern gedeckelt und kann
später nochmal eintragen. Das hält niemanden auf, der sich Mühe gibt, aber
niemand landet in einer Sekunde auf Platz 1.

## Die Spiele

| Spiel | Die Technik dahinter | |
|---|---|---|
| Cookie Clicker | Offline-Fortschritt, sehr große Zahlen | spielbar |
| Breakout | Kreis-Rechteck-Kollision | spielbar |
| EconomySim | Unity 6 im Browser, Offline-Einkommen, Spielstand in IndexedDB | spielbar |
| Tetris | SRS, 7-Bag, Lock-Delay | spielbar |
| OpenTowerDefense (Tower Defense) | Dijkstra mit Lichtkosten, eine Wegkarte pro Gegnertyp | spielbar |
| Minesweeper | Constraint-Solver, immer lösbar ohne Raten | geplant |
| Verlet-Puzzle | Verlet-Integration, Seile und Tücher | geplant |
| Tiefenrausch (Raycaster) | DDA und Projektion, Licht pro Spalte, 3D ohne 3D-Engine | Testlevel |
| RTS + Ultimate Tic-Tac-Toe | Unity-WebGL mit Flow-Field, Minimax mit Alpha-Beta-Pruning | geplant |

## Technik

TypeScript · Canvas 2D · Unity WebGL · Vite · Vitest · GitHub Pages
