/**
 * Oeffentliche Rangliste ueber Supabase - ohne Bibliothek, nur fetch.
 *
 * Gegenstueck auf dem Server: supabase/rangliste.sql. Der Browser liest die
 * Tabelle "scores" direkt und schreibt nur ueber die Funktionen submit_score,
 * eintrag_entfernen und name_aendern, die jeden Aufruf pruefen (Schluessel, Name).
 *
 * Ist RANGLISTE_URL leer, ist die Rangliste einfach aus - alles andere laeuft
 * wie bisher nur lokal.
 */

import { Store, type StorageLike } from "./save";

/**
 * Aus dem Supabase-Dashboard: Project Settings -> API (bzw. "API Keys").
 * Beide Werte duerfen oeffentlich im Code stehen - die Rechte regelt die Datenbank.
 */
export const RANGLISTE_URL = "https://lkvhsniygcbywtvkgiks.supabase.co";
export const RANGLISTE_KEY = "sb_publishable_yrhcp-DhSYgI-SQ6q4WhvA_hfLSO8ya";

/** Spiele mit Rangliste, ein Reiter pro Spiel. */
export const RANGLISTEN_SPIELE = ["breakout", "tetris", "marketsim", "sudoku"] as const;

/** Eine Tafel ist eine Top 10. id = "game" auf dem Server, muss zu spiel_grenzen in supabase/rangliste.sql passen. */
export interface Tafel {
  id: string;
  /** Steht am Umschalter, wenn ein Spiel mehrere Tafeln hat. */
  titel: string;
}

/** Spiele mit mehr als einer Tafel. Alle anderen haben genau eine, die heisst wie das Spiel. */
const MEHRERE_TAFELN: Record<string, readonly Tafel[]> = {
  sudoku: [
    { id: "sudoku", titel: "Gesamt gelöst" },
    { id: "sudoku.serie", titel: "Längste Serie" },
  ],
};

export function tafeln(gameId: string): readonly Tafel[] {
  return MEHRERE_TAFELN[gameId] ?? [{ id: gameId, titel: "" }];
}

export interface Eintrag {
  name: string;
  score: number;
}

export type Antwort =
  /** gebremst: Der Server hat einen grossen Sprung gedeckelt (EconomySim), spaeter geht mehr. */
  | { ok: true; rang: number; bestwert: number; gebremst?: boolean }
  | { ok: false; fehler: string };

/** Die Codes aus submit_score, fuer Menschen. */
export const FEHLERTEXT: Record<string, string> = {
  spiel: "Für dieses Spiel gibt es keine Rangliste.",
  wert: "Dieser Wert ist nicht möglich.",
  name: "Name: 3 bis 16 Zeichen, nur Buchstaben, Ziffern und _.",
  name_gesperrt: "Diesen Namen bitte nicht. Der Würfel hat freundliche Vorschläge.",
  name_vergeben: "Der Name gehört schon jemand anderem. Probier einen anderen oder würfle einen.",
  token: "Etwas stimmt mit deinem Browser-Schlüssel nicht.",
  zu_schnell: "Kurz warten, dann nochmal.",
  unbekannt: "Unter diesem Namen steht nichts in der Rangliste.",
  nicht_deins: "Dieser Name gehört nicht zu diesem Browser.",
  netz: "Die Rangliste ist gerade nicht erreichbar.",
};

/** Dieselben Kuerzel wie im Spiel selbst, damit "250 Qa $" hier auch so aussieht. */
const KUERZEL = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];

/** Wie ein Wert auf einer Tafel steht. EconomySim zaehlt Dollar, die sehr gross werden. */
export function formatWert(tafelId: string, wert: number): string {
  if (tafelId === "sudoku") return `${wert.toLocaleString("de-AT")} Rätsel`;
  if (tafelId === "sudoku.serie") return `${wert.toLocaleString("de-AT")} ${wert === 1 ? "Tag" : "Tage"}`;
  if (tafelId === "marketsim") {
    if (wert < 1_000_000) return `${wert.toLocaleString("de-AT")} $`;
    const stufe = Math.min(Math.floor(Math.log10(wert) / 3), KUERZEL.length - 1);
    const zahl = wert / 10 ** (stufe * 3);
    const text = zahl.toLocaleString("de-AT", { maximumFractionDigits: zahl < 100 ? 1 : 0 });
    return `${text} ${KUERZEL[stufe]} $`;
  }
  return wert.toLocaleString("de-AT");
}

const NAME_MUSTER = /^[A-Za-z0-9_ÄÖÜäöüß]{3,16}$/;

/** Gleiche Regel wie auf dem Server, damit der Spieler den Fehler sofort sieht. */
export function nameGueltig(name: string): boolean {
  return NAME_MUSTER.test(name.trim());
}

// --------------------------------------------------------------- Identitaet

/** Name und geheimer Schluessel dieses Browsers. Der Schluessel verlaesst ihn nur zur Pruefung. */
export interface Identitaet {
  name: string;
  token: string;
}

function neuerToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function istIdentitaet(value: unknown): value is Identitaet {
  const v = value as Identitaet;
  return typeof v === "object" && v !== null && typeof v.name === "string" && typeof v.token === "string";
}

export function identitaetsSpeicher(storage?: StorageLike) {
  return new Store<Identitaet>({
    key: "arcade.rangliste",
    version: 1,
    defaults: { name: "", token: "" },
    validate: istIdentitaet,
    storage,
  });
}

const identitaet = identitaetsSpeicher();

/** Liefert die gespeicherte Identitaet; legt beim ersten Mal einen Schluessel an. */
export function meineIdentitaet(store = identitaet): Identitaet {
  const ich = store.load();
  if (ich.token.length >= 32) return ich;
  const neu = { ...ich, token: neuerToken() };
  store.save(neu);
  return neu;
}

// --------------------------------------------------------------- Server

export interface Verbindung {
  url: string;
  key: string;
  fetch?: typeof fetch;
}

const STANDARD: Verbindung = { url: RANGLISTE_URL, key: RANGLISTE_KEY };

export function ranglisteAktiv(v: Verbindung = STANDARD): boolean {
  return v.url !== "" && v.key !== "";
}

function kopf(v: Verbindung): Record<string, string> {
  return { apikey: v.key, "Content-Type": "application/json" };
}

/** Die besten Eintraege eines Spiels. Bei Netzfehlern: leere Liste statt Absturz. */
export async function besteEintraege(gameId: string, anzahl = 10, v: Verbindung = STANDARD): Promise<Eintrag[] | null> {
  if (!ranglisteAktiv(v)) return null;
  const f = v.fetch ?? fetch;
  const query = new URLSearchParams({
    game: `eq.${gameId}`,
    select: "name,score",
    order: "score.desc,aktualisiert.asc",
    limit: String(anzahl),
  });
  try {
    const res = await f(`${v.url}/rest/v1/scores?${query}`, { headers: kopf(v) });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return null;
    return data
      .filter((e): e is Eintrag => typeof e?.name === "string" && typeof e?.score === "number")
      .map((e) => ({ name: e.name, score: e.score }));
  } catch {
    return null;
  }
}

/** Traegt einen Wert ein. Der Server behaelt nur den besten pro Name und Spiel. */
export async function eintragen(
  gameId: string,
  score: number,
  ich: Identitaet,
  v: Verbindung = STANDARD,
): Promise<Antwort> {
  if (!ranglisteAktiv(v)) return { ok: false, fehler: "netz" };
  if (!nameGueltig(ich.name)) return { ok: false, fehler: "name" };
  if (!Number.isInteger(score) || score <= 0) return { ok: false, fehler: "wert" };

  const f = v.fetch ?? fetch;
  try {
    const res = await f(`${v.url}/rest/v1/rpc/submit_score`, {
      method: "POST",
      headers: kopf(v),
      body: JSON.stringify({ p_game: gameId, p_name: ich.name.trim(), p_token: ich.token, p_score: score }),
    });
    if (!res.ok) return { ok: false, fehler: "netz" };
    const data = (await res.json()) as Antwort;
    if (typeof data?.ok !== "boolean") return { ok: false, fehler: "netz" };
    return data;
  } catch {
    return { ok: false, fehler: "netz" };
  }
}

export interface TafelAntwort {
  id: string;
  antwort: Antwort;
}

/** Diese Fehler gelten fuer jede Tafel gleich, ein zweiter Versuch waere sinnlos. */
const FEHLER_FUER_ALLE = new Set(["name", "name_gesperrt", "name_vergeben", "token", "netz"]);

/**
 * Traegt mehrere Tafeln eines Spiels nacheinander ein. Tafeln ohne Wert fallen weg.
 * Lehnt der Server eine ab, kommt die naechste trotzdem dran.
 */
export async function trageTafelnEin(
  werte: readonly { id: string; wert: number }[],
  ich: Identitaet,
  v: Verbindung = STANDARD,
): Promise<TafelAntwort[]> {
  const antworten: TafelAntwort[] = [];
  for (const { id, wert } of werte) {
    if (wert <= 0) continue;
    const antwort = await eintragen(id, wert, ich, v);
    antworten.push({ id, antwort });
    if (!antwort.ok && FEHLER_FUER_ALLE.has(antwort.fehler)) break;
  }
  return antworten;
}

function fehlertext(code: string): string {
  return FEHLERTEXT[code] ?? FEHLERTEXT.netz ?? "";
}

/** Was nach dem Eintragen unter dem Knopf steht. */
export function zusammenfassung(gameId: string, antworten: readonly TafelAntwort[]): string {
  const [erste] = antworten;
  if (!erste) return "";
  const { antwort } = erste;

  // Ein Fehler, der alle betrifft, steht nur einmal da.
  if (!antwort.ok && antworten.every((a) => !a.antwort.ok && a.antwort.fehler === antwort.fehler)) {
    return fehlertext(antwort.fehler);
  }
  const mehrere = tafeln(gameId);
  if (mehrere.length === 1 && antwort.ok) {
    return antwort.gebremst
      ? `Eingetragen mit ${formatWert(erste.id, antwort.bestwert)}, Platz ${antwort.rang}. ` +
          "Große Sprünge schaltet die Rangliste nach und nach frei (höchstens ×10 pro Stunde). Trag später einfach nochmal ein."
      : `Eingetragen. Du bist auf Platz ${antwort.rang}.`;
  }
  const teile = antworten.map(({ id, antwort: a }) => {
    const titel = mehrere.find((t) => t.id === id)?.titel ?? id;
    return `${titel}: ${a.ok ? `Platz ${a.rang}.` : fehlertext(a.fehler)}`;
  });
  if (antworten.every((a) => a.antwort.ok)) teile.unshift("Eingetragen.");
  return teile.join(" ");
}

// --------------------------------------------------------------- Eigene Eintraege verwalten

export type Verwaltung =
  | { ok: true; geloescht?: number; name?: string }
  | { ok: false; fehler: string };

async function rpc(funktion: string, body: object, v: Verbindung): Promise<Verwaltung> {
  if (!ranglisteAktiv(v)) return { ok: false, fehler: "netz" };
  const f = v.fetch ?? fetch;
  try {
    const res = await f(`${v.url}/rest/v1/rpc/${funktion}`, {
      method: "POST",
      headers: kopf(v),
      body: JSON.stringify(body),
    });
    if (!res.ok) return { ok: false, fehler: "netz" };
    const data = (await res.json()) as Verwaltung;
    if (typeof data?.ok !== "boolean") return { ok: false, fehler: "netz" };
    return data;
  } catch {
    return { ok: false, fehler: "netz" };
  }
}

/**
 * Loescht eigene Eintraege. Mit gameId nur den auf dieser Tafel, ohne (null) alle -
 * dann ist auch der Name wieder frei. Der Server prueft den Schluessel.
 */
export function entfernen(ich: Identitaet, gameId: string | null, v: Verbindung = STANDARD): Promise<Verwaltung> {
  return rpc("eintrag_entfernen", { p_name: ich.name.trim(), p_token: ich.token, p_game: gameId }, v);
}

/** Loescht die eigenen Eintraege eines Spiels auf allen seinen Tafeln. Beim ersten Fehler ist Schluss. */
export async function entferneTafeln(ich: Identitaet, gameId: string, v: Verbindung = STANDARD): Promise<Verwaltung> {
  let geloescht = 0;
  for (const { id } of tafeln(gameId)) {
    const antwort = await entfernen(ich, id, v);
    if (!antwort.ok) return antwort;
    geloescht += antwort.geloescht ?? 0;
  }
  return { ok: true, geloescht };
}

/** Benennt den eigenen Namen um; alle Eintraege wandern mit, der alte Name wird frei. */
export async function umbenennen(ich: Identitaet, neu: string, v: Verbindung = STANDARD): Promise<Verwaltung> {
  if (!nameGueltig(neu)) return { ok: false, fehler: "name" };
  return rpc("name_aendern", { p_name: ich.name.trim(), p_token: ich.token, p_neu: neu.trim() }, v);
}
