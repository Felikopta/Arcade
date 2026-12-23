import { describe, expect, it, vi } from "vitest";
import sql from "../supabase/rangliste.sql?raw";
import {
  RANGLISTEN_SPIELE,
  besteEintraege,
  eintragen,
  entfernen,
  entferneTafeln,
  formatWert,
  identitaetsSpeicher,
  meineIdentitaet,
  nameGueltig,
  ranglisteAktiv,
  tafeln,
  trageTafelnEin,
  umbenennen,
  zusammenfassung,
  type Verbindung,
} from "../src/shell/leaderboard";
import type { StorageLike } from "../src/shell/save";

function memory(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function verbindung(antwort: unknown, status = 200) {
  const f = vi.fn(async () => new Response(JSON.stringify(antwort), { status }));
  const v: Verbindung = { url: "https://x.supabase.co", key: "pub", fetch: f as unknown as typeof fetch };
  return { v, f };
}

const ICH = { name: "Felix", token: "a".repeat(48) };

describe("Namen", () => {
  it("erlaubt 3 bis 16 Buchstaben, Ziffern, Unterstrich und Umlaute", () => {
    expect(nameGueltig("Felix")).toBe(true);
    expect(nameGueltig("Jürgen_07")).toBe(true);
    expect(nameGueltig("ab")).toBe(false);
    expect(nameGueltig("a".repeat(17))).toBe(false);
    expect(nameGueltig("<script>")).toBe(false);
    expect(nameGueltig("mit leer")).toBe(false);
  });
});

describe("Identitaet", () => {
  it("legt beim ersten Mal einen langen Schluessel an und behaelt ihn", () => {
    const store = identitaetsSpeicher(memory());
    const erst = meineIdentitaet(store);
    expect(erst.token).toMatch(/^[0-9a-f]{48}$/);
    expect(meineIdentitaet(store).token).toBe(erst.token);
  });
});

describe("Server", () => {
  it("ist aus, solange keine URL eingetragen ist", async () => {
    const aus: Verbindung = { url: "", key: "" };
    expect(ranglisteAktiv(aus)).toBe(false);
    expect(await besteEintraege("tetris", 10, aus)).toBeNull();
  });

  it("fragt die besten Eintraege sortiert ab", async () => {
    const { v, f } = verbindung([{ name: "Felix", score: 900 }, { name: "kaputt" }]);
    expect(await besteEintraege("tetris", 10, v)).toEqual([{ name: "Felix", score: 900 }]);
    const url = String((f.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("/rest/v1/scores?");
    expect(url).toContain("game=eq.tetris");
    expect(url).toContain("order=score.desc");
  });

  it("liefert null statt zu werfen, wenn das Netz weg ist", async () => {
    const v: Verbindung = { url: "https://x", key: "k", fetch: (async () => { throw new TypeError("offline"); }) as typeof fetch };
    expect(await besteEintraege("tetris", 10, v)).toBeNull();
    expect(await eintragen("tetris", 5, ICH, v)).toEqual({ ok: false, fehler: "netz" });
  });

  it("schickt Spiel, Name, Schluessel und Wert an submit_score", async () => {
    const { v, f } = verbindung({ ok: true, rang: 2, bestwert: 500 });
    expect(await eintragen("breakout", 500, ICH, v)).toEqual({ ok: true, rang: 2, bestwert: 500 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/submit_score");
    expect(JSON.parse(String(init.body))).toEqual({ p_game: "breakout", p_name: "Felix", p_token: ICH.token, p_score: 500 });
  });

  it("gibt Fehlercodes des Servers weiter", async () => {
    const { v } = verbindung({ ok: false, fehler: "name_vergeben" });
    expect(await eintragen("breakout", 500, ICH, v)).toEqual({ ok: false, fehler: "name_vergeben" });
  });

  it("prueft Name und Wert schon vor dem Senden", async () => {
    const { v, f } = verbindung({ ok: true, rang: 1, bestwert: 1 });
    expect(await eintragen("tetris", 0, ICH, v)).toEqual({ ok: false, fehler: "wert" });
    expect(await eintragen("tetris", 10, { ...ICH, name: "x" }, v)).toEqual({ ok: false, fehler: "name" });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("formatWert", () => {
  it("zeigt Arcade-Punkte mit Tausender-Trennung", () => {
    expect(formatWert("tetris", 12345)).toMatch(/^12\s345$/);
  });

  it("zeigt EconomySim in Dollar, grosse Werte kompakt", () => {
    expect(formatWert("marketsim", 950)).toBe("950 $");
    expect(formatWert("marketsim", 2_500_000_000)).toBe("2,5 B $");
    expect(formatWert("marketsim", 2.5e17)).toBe("250 Qa $");
    expect(formatWert("marketsim", 1.23e21)).toBe("1,2 Sx $");
  });
});

describe("Eigene Eintraege verwalten", () => {
  it("entfernt den Eintrag eines Spiels mit Name und Schluessel", async () => {
    const { v, f } = verbindung({ ok: true, geloescht: 1 });
    expect(await entfernen(ICH, "tetris", v)).toEqual({ ok: true, geloescht: 1 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/eintrag_entfernen");
    expect(JSON.parse(String(init.body))).toEqual({ p_name: "Felix", p_token: ICH.token, p_game: "tetris" });
  });

  it("schickt null, wenn alles geloescht werden soll", async () => {
    const { v, f } = verbindung({ ok: true, geloescht: 3 });
    await entfernen(ICH, null, v);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).p_game).toBeNull();
  });

  it("benennt ueber name_aendern um und prueft den neuen Namen vorher", async () => {
    const { v, f } = verbindung({ ok: true, name: "Neu_1" });
    expect(await umbenennen(ICH, " Neu_1 ", v)).toEqual({ ok: true, name: "Neu_1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/name_aendern");
    expect(JSON.parse(String(init.body))).toEqual({ p_name: "Felix", p_token: ICH.token, p_neu: "Neu_1" });
    expect(await umbenennen(ICH, "x", v)).toEqual({ ok: false, fehler: "name" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("gibt Fehlercodes weiter und faengt Netzfehler ab", async () => {
    const { v } = verbindung({ ok: false, fehler: "nicht_deins" });
    expect(await entfernen(ICH, "tetris", v)).toEqual({ ok: false, fehler: "nicht_deins" });
    const kaputt = verbindung({}, 500).v;
    expect(await umbenennen(ICH, "Anders", kaputt)).toEqual({ ok: false, fehler: "netz" });
  });
});

/** Antwortet je nach p_game verschieden, wie der echte Server. */
function serverJeTafel(antworten: Record<string, unknown>) {
  const spiele: string[] = [];
  const f = async (_url: unknown, init?: RequestInit) => {
    const id = JSON.parse(String(init?.body)).p_game as string;
    spiele.push(id);
    return new Response(JSON.stringify(antworten[id]));
  };
  const v: Verbindung = { url: "https://x.supabase.co", key: "pub", fetch: f as unknown as typeof fetch };
  return { v, spiele };
}

describe("Tafeln", () => {
  it("gibt Steingarten zwei Tafeln, den anderen Spielen eine", () => {
    expect(tafeln("sudoku").map((t) => t.titel)).toEqual(["Gesamt gelöst", "Längste Serie"]);
    expect(tafeln("tetris").map((t) => t.id)).toEqual(["tetris"]);
  });

  it("kennt der Server jede Tafel", () => {
    for (const spiel of RANGLISTEN_SPIELE) {
      for (const t of tafeln(spiel)) expect(sql, t.id).toContain(`('${t.id}',`);
    }
  });

  it("zeigt Rätsel und Tage mit richtiger Einzahl", () => {
    expect(formatWert("sudoku", 12)).toBe("12 Rätsel");
    expect(formatWert("sudoku.serie", 1)).toBe("1 Tag");
    expect(formatWert("sudoku.serie", 5)).toBe("5 Tage");
  });

  it("traegt mit einem Aufruf beide Werte ein", async () => {
    const { v, f } = verbindung({ ok: true, rang: 1, bestwert: 1 });
    await trageTafelnEin([{ id: "sudoku", wert: 12 }, { id: "sudoku.serie", wert: 5 }], ICH, v);
    const gesendet = f.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)));
    expect(gesendet.map((b) => [b.p_game, b.p_score])).toEqual([["sudoku", 12], ["sudoku.serie", 5]]);
  });

  it("laesst Tafeln ohne Wert weg (nur Freies Spiel, noch keine Serie)", async () => {
    const { v, spiele } = serverJeTafel({ sudoku: { ok: true, rang: 1, bestwert: 3 } });
    await trageTafelnEin([{ id: "sudoku", wert: 3 }, { id: "sudoku.serie", wert: 0 }], ICH, v);
    expect(spiele).toEqual(["sudoku"]);
  });

  it("versucht die zweite Tafel auch, wenn die erste den Wert ablehnt", async () => {
    const gut = { ok: true, rang: 1, bestwert: 3 };
    const { v } = serverJeTafel({ sudoku: { ok: false, fehler: "wert" }, "sudoku.serie": gut });
    expect(await trageTafelnEin([{ id: "sudoku", wert: 9999 }, { id: "sudoku.serie", wert: 3 }], ICH, v)).toEqual([
      { id: "sudoku", antwort: { ok: false, fehler: "wert" } },
      { id: "sudoku.serie", antwort: gut },
    ]);
  });

  it("hoert nach einem Namensfehler auf, der betrifft alle Tafeln", async () => {
    const { v, spiele } = serverJeTafel({ sudoku: { ok: false, fehler: "name_vergeben" } });
    await trageTafelnEin([{ id: "sudoku", wert: 3 }, { id: "sudoku.serie", wert: 3 }], ICH, v);
    expect(spiele).toEqual(["sudoku"]);
  });

  it("loescht in einem Spiel alle Tafeln und zaehlt zusammen", async () => {
    const { v, spiele } = serverJeTafel({ sudoku: { ok: true, geloescht: 1 }, "sudoku.serie": { ok: true, geloescht: 1 } });
    expect(await entferneTafeln(ICH, "sudoku", v)).toEqual({ ok: true, geloescht: 2 });
    expect(spiele).toEqual(["sudoku", "sudoku.serie"]);
  });

  it("meldet einen Fehler beim Loeschen, statt ihn zu verschlucken", async () => {
    const { v } = serverJeTafel({ sudoku: { ok: true, geloescht: 1 }, "sudoku.serie": { ok: false, fehler: "nicht_deins" } });
    expect(await entferneTafeln(ICH, "sudoku", v)).toEqual({ ok: false, fehler: "nicht_deins" });
  });
});

describe("zusammenfassung", () => {
  const ok = (rang: number) => ({ ok: true as const, rang, bestwert: 5 });

  it("nennt bei einer Tafel nur den Platz", () => {
    expect(zusammenfassung("tetris", [{ id: "tetris", antwort: ok(3) }])).toBe("Eingetragen. Du bist auf Platz 3.");
  });

  it("nennt bei zwei Tafeln beide Plaetze", () => {
    expect(zusammenfassung("sudoku", [{ id: "sudoku", antwort: ok(2) }, { id: "sudoku.serie", antwort: ok(1) }])).toBe(
      "Eingetragen. Gesamt gelöst: Platz 2. Längste Serie: Platz 1.",
    );
  });

  it("sagt, welche Tafel nicht geklappt hat", () => {
    expect(
      zusammenfassung("sudoku", [{ id: "sudoku", antwort: ok(2) }, { id: "sudoku.serie", antwort: { ok: false, fehler: "wert" } }]),
    ).toBe("Gesamt gelöst: Platz 2. Längste Serie: Dieser Wert ist nicht möglich.");
  });

  it("nennt einen gemeinsamen Fehler nur einmal", () => {
    const antwort = { ok: false as const, fehler: "zu_schnell" };
    expect(zusammenfassung("sudoku", [{ id: "sudoku", antwort }, { id: "sudoku.serie", antwort }])).toBe("Kurz warten, dann nochmal.");
  });

  it("erklaert die Sprungbremse", () => {
    expect(zusammenfassung("marketsim", [{ id: "marketsim", antwort: { ...ok(4), bestwert: 1e9, gebremst: true } }])).toMatch(
      /^Eingetragen mit 1 B \$, Platz 4\. Große Sprünge/,
    );
  });
});
