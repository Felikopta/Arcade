import { describe, expect, it } from "vitest";
import { nameGueltig } from "../src/shell/leaderboard";
import {
  GESPERRT_GANZ,
  GESPERRT_TEIL,
  nameFormen,
  nameGesperrt,
  zufallsname,
  zufallsnamenListe,
} from "../src/shell/namen";
import sql from "../supabase/rangliste.sql?raw";

describe("Sperrliste", () => {
  it.each([
    "Fick", "xFickx", "F1ck3r", "f_u_c_k", "Fiiiick", "FUCK", "Sh1t", "B1tch", "N1gg3r", "Nigga",
    "H1tl3r", "Hitler88", "Sch3iss3", "Scheiß", "Arschloch", "Hurensohn", "Wichser", "W1xxer",
    "Arsch", "Arsch99", "a55", "Admin", "TheAdmin", "Moderator", "Mod", "Führer", "Schlampe",
  ])("sperrt %s", (name) => {
    expect(nameGesperrt(name)).toBe(true);
  });

  it.each([
    "Felix", "Barsch", "MutigerBarsch", "Knight", "Nightwolf", "Klasse", "Kanal", "Analyse",
    "Bergführer", "Peacock", "Schwank", "Passat", "Sussex", "Assassin", "Spieler_1", "Glühwürmchen",
  ])("laesst %s durch", (name) => {
    expect(nameGesperrt(name)).toBe(false);
  });

  it("schreibt Leetspeak, Umlaute und doppelte Buchstaben um", () => {
    expect(nameFormen("Sch3iß_1")).toEqual(["scheissi", "scheissl", "scheisi", "scheisl"]);
  });

  it("steht genauso in supabase/rangliste.sql", () => {
    for (const w of GESPERRT_TEIL) expect(sql, w).toContain(`('${w}', false)`);
    for (const w of GESPERRT_GANZ) expect(sql, w).toContain(`('${w}', true)`);
  });

  it("enthaelt nur kleine Woerter ohne Umlaute", () => {
    for (const w of [...GESPERRT_TEIL, ...GESPERRT_GANZ]) expect(w).toMatch(/^[a-z]+$/);
  });
});

describe("Zufallsnamen", () => {
  it("bietet viele Namen, alle gueltig und keiner gesperrt", () => {
    const namen = zufallsnamenListe();
    expect(namen.length).toBeGreaterThan(5000);
    expect(new Set(namen).size).toBe(namen.length);
    for (const n of namen) {
      expect(nameGueltig(n), n).toBe(true);
      expect(nameGesperrt(n), n).toBe(false);
    }
  });

  it("passt die Endung ans Tier an", () => {
    const namen = zufallsnamenListe();
    expect(namen).toContain("FlinkerFuchs");
    expect(namen).toContain("FlinkeEnte");
    expect(namen).toContain("FlinkesReh");
  });

  it("haengt manchmal eine Zahl an und bleibt gueltig", () => {
    const folge = [0, 0.1, 0.5];
    let i = 0;
    const name = zufallsname(() => folge[i++ % folge.length]!);
    expect(name).toMatch(/^[A-ZÄÖÜ][a-zäöüß]+[A-ZÄÖÜ][a-zäöüß]+\d{2}$/);
    for (let k = 0; k < 500; k++) {
      const n = zufallsname();
      expect(nameGueltig(n), n).toBe(true);
      expect(nameGesperrt(n), n).toBe(false);
    }
  });
});
