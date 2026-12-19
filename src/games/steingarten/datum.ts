/**
 * Kalendertage als Text ("2026-12-19"), in Ortszeit. Alles, was die Serie
 * braucht, rechnet mit diesen Schluesseln - nie mit Uhrzeiten, damit Zeitumstellung
 * und Zeitzonen keinen Tag verschlucken.
 */

export { tagesSchluessel } from "../wabenwerk/zufall";

export const WOCHENTAGE_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
export const WOCHENTAGE_LANG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] as const;
const MONATE = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"] as const;

function teile(schluessel: string): [number, number, number] {
  const [j, m, t] = schluessel.split("-").map(Number);
  return [j ?? 1970, m ?? 1, t ?? 1];
}

function utc(schluessel: string): number {
  const [j, m, t] = teile(schluessel);
  return Date.UTC(j, m - 1, t);
}

/** Wie viele Tage liegen von a bis b? (b spaeter als a: positiv) */
export function tageZwischen(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

export function tagPlus(schluessel: string, tage: number): string {
  const d = new Date(utc(schluessel) + tage * 86_400_000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

/** 0 = Montag ... 6 = Sonntag */
export function wochentag(schluessel: string): number {
  return (new Date(utc(schluessel)).getUTCDay() + 6) % 7;
}

/** "Samstag, 19. Dezember" */
export function langesDatum(schluessel: string): string {
  const [, m, t] = teile(schluessel);
  return `${WOCHENTAGE_LANG[wochentag(schluessel)]}, ${t}. ${MONATE[m - 1]}`;
}

/** Montag bis Sonntag der Woche, in der der Tag liegt. */
export function wochenTage(schluessel: string): string[] {
  const montag = tagPlus(schluessel, -wochentag(schluessel));
  return Array.from({ length: 7 }, (_, i) => tagPlus(montag, i));
}
