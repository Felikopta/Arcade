/**
 * Der gespeicherte Fortschritt. Eigene Datei, damit die Rangliste im Hub ihn lesen
 * kann, ohne das ganze Spiel zu laden.
 */

import { Store, type StorageLike } from "../../shell/save";
import { istFortschritt, STANDARD_FORTSCHRITT, type Fortschritt } from "./serie";

export function fortschrittSpeicher(storage?: StorageLike): Store<Fortschritt> {
  return new Store<Fortschritt>({
    key: "steingarten.fortschritt",
    version: 1,
    defaults: STANDARD_FORTSCHRITT,
    validate: istFortschritt,
    storage,
  });
}

/** Wert fuer eine der beiden Tafeln: "sudoku" = alle geloesten Raetsel, "sudoku.serie" = laengste Serie. */
export function ranglistenWert(tafel: "sudoku" | "sudoku.serie", storage?: StorageLike): number {
  const f = fortschrittSpeicher(storage).load();
  return tafel === "sudoku" ? f.gesamt : f.beste;
}
