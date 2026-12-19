/**
 * Serie, Harken und Gesamtzaehler - reine Rechnung ohne Speicher und Canvas.
 *
 * Regeln:
 *  - Jeden Tag mit gelostem Tagesraetsel waechst die Serie um 1.
 *  - Alle 7 Tage in Folge gibt es eine Harke, hoechstens 2 im Vorrat.
 *  - Fehlt ein Tag, wird fuer jeden fehlenden Tag eine Harke von selbst
 *    verbraucht und die Serie laeuft weiter. Reichen die Harken nicht,
 *    beginnt die Serie neu (die Harken bleiben, der Garten sowieso).
 *  - Freie Raetsel zaehlen zur Gesamtzahl, nicht zur Serie.
 */

import { tageZwischen, tagPlus } from "./datum";
import { ELEMENTE, type ElementId } from "./garten";

export const HARKE_ALLE = 7;
export const HARKEN_MAX = 2;
/** So viele Tage hebt der Speicher fuer die Wochenanzeige auf. */
const MERKTAGE = 21;

export interface Fortschritt {
  serie: number;
  beste: number;
  /** Tag des zuletzt geloesten Tagesraetsels */
  letzterTag: string | null;
  harken: number;
  /** alle geloesten Raetsel, Tages- und freie */
  gesamt: number;
  /** geloeste Tage der letzten Wochen */
  tage: string[];
  /** Tage, die eine Harke gerettet hat */
  geharkt: string[];
  /** Elemente im Garten - bleiben stehen, auch wenn die Serie reisst */
  garten: ElementId[];
}

export const STANDARD_FORTSCHRITT: Fortschritt = {
  serie: 0,
  beste: 0,
  letzterTag: null,
  harken: 0,
  gesamt: 0,
  tage: [],
  geharkt: [],
  garten: [],
};

export function istFortschritt(wert: unknown): wert is Fortschritt {
  if (typeof wert !== "object" || wert === null) return false;
  const f = wert as Fortschritt;
  return (
    Number.isInteger(f.serie) && f.serie >= 0 &&
    Number.isInteger(f.beste) && Number.isInteger(f.harken) && Number.isInteger(f.gesamt) &&
    (f.letzterTag === null || typeof f.letzterTag === "string") &&
    Array.isArray(f.tage) && Array.isArray(f.geharkt) && Array.isArray(f.garten)
  );
}

/** Wie viele Tage sind zwischen dem letzten gelosten Tag und heute ausgefallen? */
function verpasst(f: Fortschritt, heute: string): number {
  if (f.letzterTag === null) return 0;
  return Math.max(0, tageZwischen(f.letzterTag, heute) - 1);
}

/**
 * Die Serie, wie sie heute angezeigt wird: Heute noch nichts geloest zaehlt
 * nicht als Bruch, solange die Harken die Luecke fuellen koennen.
 */
export function anzeigeSerie(f: Fortschritt, heute: string): number {
  if (f.serie === 0) return 0;
  return verpasst(f, heute) <= f.harken ? f.serie : 0;
}

export function heuteGeloest(f: Fortschritt, heute: string): boolean {
  return f.letzterTag === heute;
}

/** Elemente, deren Schwelle erreicht ist und die noch nicht stehen. */
function neueElemente(f: Fortschritt): ElementId[] {
  return ELEMENTE.filter((e) => !f.garten.includes(e.id) && (e.art === "serie" ? f.serie : f.gesamt) >= e.ab).map((e) => e.id);
}

export interface Ergebnis {
  fortschritt: Fortschritt;
  /** Serie, die man vor dem Loesen sah, und die neue */
  serieVorher: number;
  serieNachher: number;
  /** wie viele Harken diesmal verbraucht wurden */
  harkenVerbraucht: number;
  /** gab es diesmal eine neue Harke? */
  harkeNeu: boolean;
  /** riss die Serie und fing neu an? */
  serieGerissen: boolean;
  /** neu im Garten, in der Reihenfolge des Katalogs */
  neu: ElementId[];
  /** war das Tagesraetsel heute schon gezaehlt? Dann hat sich nichts geaendert. */
  schonGezaehlt: boolean;
}

/** Das Tagesraetsel von `heute` ist geloest. */
export function loeseTag(alt: Fortschritt, heute: string): Ergebnis {
  const serieVorher = anzeigeSerie(alt, heute);
  // Heute schon gezaehlt - oder die Uhr steht vor dem letzten Tag: dann gibt es nichts mehr gutzuschreiben.
  if (alt.letzterTag !== null && tageZwischen(alt.letzterTag, heute) <= 0) {
    return { fortschritt: alt, serieVorher, serieNachher: alt.serie, harkenVerbraucht: 0, harkeNeu: false, serieGerissen: false, neu: [], schonGezaehlt: true };
  }

  const f: Fortschritt = { ...alt, tage: [...alt.tage], geharkt: [...alt.geharkt], garten: [...alt.garten] };
  const fehlend = verpasst(f, heute);
  let verbraucht = 0;
  let gerissen = false;

  if (f.letzterTag !== null && fehlend > 0) {
    if (fehlend <= f.harken) {
      verbraucht = fehlend;
      f.harken -= fehlend;
      for (let k = 1; k <= fehlend; k++) f.geharkt.push(tagPlus(f.letzterTag, k));
      f.serie += 1;
    } else {
      gerissen = f.serie > 0;
      f.serie = 1;
    }
  } else {
    f.serie += 1;
  }

  let harkeNeu = false;
  if (f.serie % HARKE_ALLE === 0 && f.harken < HARKEN_MAX) {
    f.harken += 1;
    harkeNeu = true;
  }

  f.beste = Math.max(f.beste, f.serie);
  f.letzterTag = heute;
  f.gesamt += 1;
  f.tage = [...f.tage, heute].slice(-MERKTAGE);
  f.geharkt = f.geharkt.slice(-MERKTAGE);

  const neu = neueElemente(f);
  f.garten = [...f.garten, ...neu];
  return { fortschritt: f, serieVorher, serieNachher: f.serie, harkenVerbraucht: verbraucht, harkeNeu, serieGerissen: gerissen, neu, schonGezaehlt: false };
}

/** Ein freies Raetsel ist geloest: nur die Gesamtzahl zaehlt. */
export function loeseFrei(alt: Fortschritt, heute: string): Ergebnis {
  const f: Fortschritt = { ...alt, garten: [...alt.garten], tage: [...alt.tage], geharkt: [...alt.geharkt], gesamt: alt.gesamt + 1 };
  const neu = neueElemente(f);
  f.garten = [...f.garten, ...neu];
  const sicht = anzeigeSerie(alt, heute);
  return { fortschritt: f, serieVorher: sicht, serieNachher: sicht, harkenVerbraucht: 0, harkeNeu: false, serieGerissen: false, neu, schonGezaehlt: false };
}
