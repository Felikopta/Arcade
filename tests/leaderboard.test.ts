import { describe, expect, it, vi } from "vitest";
import {
  besteEintraege,
  eintragen,
  entfernen,
  formatWert,
  identitaetsSpeicher,
  meineIdentitaet,
  nameGueltig,
  ranglisteAktiv,
  umbenennen,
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
