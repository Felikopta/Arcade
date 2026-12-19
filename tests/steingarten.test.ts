import { describe, expect, test } from "vitest";
import { langesDatum, tagPlus, tageZwischen, wochenTage, wochentag } from "../src/games/steingarten/datum";
import { erzeuge, FREIE_STUFEN, freiesRaetsel, TAGES_STUFEN, tagesRaetsel } from "../src/games/steingarten/erzeuger";
import { ELEMENTE, naechstesZiel, zielText } from "../src/games/steingarten/garten";
import { loese, loesbarMitEinzelnen, zaehleLoesungen } from "../src/games/steingarten/loeser";
import { Partie } from "../src/games/steingarten/partie";
import { EINHEITEN, lies } from "../src/games/steingarten/raster";
import { anzeigeSerie, loeseFrei, loeseTag, STANDARD_FORTSCHRITT, type Fortschritt } from "../src/games/steingarten/serie";
import { zufall } from "../src/games/wabenwerk/zufall";

function gueltigesVollraster(r: number[]): boolean {
  return EINHEITEN.every((e) => new Set(e.map((i) => r[i])).size === 9 && e.every((i) => r[i]! >= 1 && r[i]! <= 9));
}

describe("Kalender", () => {
  test("Tage zaehlen ueber Monats- und Jahresgrenzen und die Zeitumstellung", () => {
    expect(tageZwischen("2026-12-31", "2027-01-01")).toBe(1);
    expect(tageZwischen("2026-03-28", "2026-03-30")).toBe(2);
    expect(tageZwischen("2026-10-24", "2026-10-26")).toBe(2);
    expect(tagPlus("2026-12-31", 1)).toBe("2027-01-01");
    expect(tagPlus("2026-03-01", -1)).toBe("2026-02-28");
  });

  test("Wochentage: 19. Dezember 2026 ist ein Samstag", () => {
    expect(wochentag("2026-12-19")).toBe(5);
    expect(wochentag("2026-12-21")).toBe(0);
    expect(langesDatum("2026-12-19")).toBe("Samstag, 19. Dezember");
    expect(wochenTage("2026-12-19")).toEqual([
      "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20",
    ]);
  });
});

describe("Loeser und Erzeuger", () => {
  test("loese() findet die bekannte Loesung", () => {
    const r = lies("530070000600195000098000060800060003400803001700020006060000280000419005000080079");
    expect(zaehleLoesungen([...r], 2)).toBe(1);
    expect(loese(r)).toBe(true);
    expect(r.join("")).toBe("534678912672195348198342567859761423426853791713924856961537284287419635345286179");
  });

  test("zwei Loesungen werden erkannt", () => {
    expect(zaehleLoesungen(new Array(81).fill(0), 2)).toBe(2);
  });

  test("jede Tagesstufe: gueltige Loesung, eindeutiges Raetsel, Vorgaben stimmen mit der Loesung", () => {
    for (const [i, stufe] of TAGES_STUFEN.entries()) {
      const { raetsel, loesung } = erzeuge(zufall(100 + i), stufe);
      expect(gueltigesVollraster(loesung)).toBe(true);
      expect(raetsel.every((n, k) => n === 0 || n === loesung[k])).toBe(true);
      expect(zaehleLoesungen([...raetsel], 2)).toBe(1);
      const vorgaben = raetsel.filter((n) => n !== 0).length;
      expect(vorgaben).toBeGreaterThanOrEqual(stufe.vorgaben);
      expect(vorgaben).toBeLessThanOrEqual(stufe.vorgaben + 8);
      if (stufe.ohneRaten) expect(loesbarMitEinzelnen(raetsel)).toBe(true);
    }
  });

  test("schwerere Tage haben weniger Vorgaben", () => {
    const zahl = (i: number) => tagesRaetsel(tagPlus("2026-12-14", i)).raetsel.filter((n) => n !== 0).length;
    expect(zahl(0)).toBeGreaterThan(zahl(6));
  });

  test("das Tagesraetsel ist fuer alle gleich und wechselt am naechsten Tag", () => {
    const a = tagesRaetsel("2026-12-19");
    const b = tagesRaetsel("2026-12-19");
    const c = tagesRaetsel("2026-12-20");
    expect(a.raetsel).toEqual(b.raetsel);
    expect(a.raetsel).not.toEqual(c.raetsel);
    expect(a.stufe.name).toBe("Knifflig"); // Samstag
    expect(c.stufeIndex).toBe(6);
  });

  test("freie Raetsel gibt es in drei Stufen und mit Seed wiederholbar", () => {
    expect(FREIE_STUFEN).toHaveLength(3);
    expect(freiesRaetsel(7, 0).raetsel).toEqual(freiesRaetsel(7, 0).raetsel);
    expect(freiesRaetsel(7, 0).raetsel).not.toEqual(freiesRaetsel(8, 0).raetsel);
  });
});

describe("Partie", () => {
  const { raetsel, loesung } = freiesRaetsel(3, 0);
  const leer = raetsel.findIndex((n) => n === 0);

  test("Vorgaben sind gesperrt", () => {
    const p = new Partie(raetsel, loesung);
    const vorgabe = raetsel.findIndex((n) => n !== 0);
    expect(p.setze(vorgabe, 1, false)).toBe("nichts");
    expect(p.loesche(vorgabe)).toBe(false);
  });

  test("falsche Zahl zaehlt einen Fehler, dieselbe nochmal nicht", () => {
    const p = new Partie(raetsel, loesung);
    const falsch = (loesung[leer]! % 9) + 1;
    expect(p.setze(leer, falsch, false)).toBe("falsch");
    expect(p.falsch(leer)).toBe(true);
    expect(p.setze(leer, falsch, false)).toBe("nichts");
    expect(p.fehler).toBe(1);
    expect(p.setze(leer, loesung[leer]!, false)).toBe("richtig");
    expect(p.falsch(leer)).toBe(false);
  });

  test("richtige Zahl streicht die Notiz bei den Nachbarn", () => {
    const p = new Partie(raetsel, loesung);
    const n = loesung[leer]!;
    const nachbar = raetsel.findIndex((w, k) => w === 0 && k !== leer && Math.floor(k / 9) === Math.floor(leer / 9));
    p.setze(nachbar, n, true);
    expect(p.hatNotiz(nachbar, n)).toBe(true);
    p.setze(leer, n, false);
    expect(p.hatNotiz(nachbar, n)).toBe(false);
  });

  test("Notizen nur in leeren Feldern, Radieren raeumt beides", () => {
    const p = new Partie(raetsel, loesung);
    p.setze(leer, 5, true);
    expect(p.hatNotiz(leer, 5)).toBe(true);
    p.setze(leer, 5, true);
    expect(p.hatNotiz(leer, 5)).toBe(false);
    p.setze(leer, loesung[leer]!, false);
    expect(p.setze(leer, 2, true)).toBe("nichts");
    expect(p.loesche(leer)).toBe(true);
    expect(p.werte[leer]).toBe(0);
  });

  test("geloest, wenn alles stimmt, und die Zaehlung je Zahl", () => {
    const p = new Partie(raetsel, loesung);
    expect(p.geloest()).toBe(false);
    raetsel.forEach((w, i) => {
      if (w === 0) p.setze(i, loesung[i]!, false);
    });
    expect(p.geloest()).toBe(true);
    expect(p.anzahlRichtig(4)).toBe(9);
  });

  test("Speicherstand wird uebernommen, Muell nicht", () => {
    const p = new Partie(raetsel, loesung);
    p.setze(leer, loesung[leer]!, false);
    const q = new Partie(raetsel, loesung);
    q.uebernimm([...p.werte], [...p.notizen], 2);
    expect(q.werte[leer]).toBe(loesung[leer]);
    expect(q.fehler).toBe(2);
    const r = new Partie(raetsel, loesung);
    r.uebernimm("kaputt", null, -4);
    expect(r.werte).toEqual(raetsel);
    expect(r.fehler).toBe(0);
  });
});

describe("Serie und Harken", () => {
  function tageLang(start: string, tage: number, f: Fortschritt = STANDARD_FORTSCHRITT): Fortschritt {
    let x = f;
    for (let i = 0; i < tage; i++) x = loeseTag(x, tagPlus(start, i)).fortschritt;
    return x;
  }

  test("jeder Tag in Folge zaehlt eins, derselbe Tag nur einmal", () => {
    const a = loeseTag(STANDARD_FORTSCHRITT, "2026-12-01");
    expect(a.serieNachher).toBe(1);
    expect(a.fortschritt.gesamt).toBe(1);
    const nochmal = loeseTag(a.fortschritt, "2026-12-01");
    expect(nochmal.schonGezaehlt).toBe(true);
    expect(nochmal.fortschritt.gesamt).toBe(1);
    expect(loeseTag(a.fortschritt, "2026-12-02").serieNachher).toBe(2);
  });

  test("alle 7 Tage eine Harke, hoechstens zwei", () => {
    const f7 = tageLang("2026-12-01", 7);
    expect(f7.serie).toBe(7);
    expect(f7.harken).toBe(1);
    expect(tageLang("2026-12-01", 14).harken).toBe(2);
    const f21 = tageLang("2026-12-01", 21);
    expect(f21.serie).toBe(21);
    expect(f21.harken).toBe(2);
    expect(loeseTag(tageLang("2026-12-01", 6), "2026-12-07").harkeNeu).toBe(true);
  });

  test("ein verpasster Tag verbraucht eine Harke, die Serie laeuft weiter", () => {
    const f = tageLang("2026-12-01", 7); // Serie 7, 1 Harke, letzter Tag 07.12.
    expect(anzeigeSerie(f, "2026-12-09")).toBe(7);
    const e = loeseTag(f, "2026-12-09"); // 08.12. fehlt
    expect(e.harkenVerbraucht).toBe(1);
    expect(e.serieNachher).toBe(8);
    expect(e.fortschritt.harken).toBe(0);
    expect(e.fortschritt.geharkt).toEqual(["2026-12-08"]);
    expect(e.serieGerissen).toBe(false);
  });

  test("ohne passende Harke beginnt die Serie neu, der Garten bleibt", () => {
    const f = tageLang("2026-12-01", 14); // Serie 14, 2 Harken, Laterne steht
    expect(f.garten).toContain("laterne");
    expect(anzeigeSerie(f, "2026-12-20")).toBe(0); // 6 Tage fehlen
    const e = loeseTag(f, "2026-12-20");
    expect(e.serieGerissen).toBe(true);
    expect(e.serieNachher).toBe(1);
    expect(e.fortschritt.harken).toBe(2);
    expect(e.fortschritt.beste).toBe(14);
    expect(e.fortschritt.garten).toContain("laterne");
    expect(e.neu).toEqual([]);
  });

  test("zwei fehlende Tage brauchen zwei Harken", () => {
    const f = tageLang("2026-12-01", 14);
    expect(anzeigeSerie(f, "2026-12-17")).toBe(14); // 15., 16. fehlen
    expect(loeseTag(f, "2026-12-17").harkenVerbraucht).toBe(2);
    expect(anzeigeSerie(f, "2026-12-18")).toBe(0);
  });

  test("Elemente kommen zum Schwellenwert und nur einmal", () => {
    expect(tageLang("2026-12-01", 1).garten).toEqual(["stein"]);
    expect(tageLang("2026-12-01", 3).garten).toEqual(["stein", "moos"]);
    const f13 = tageLang("2026-12-01", 13);
    expect(f13.garten).toEqual(["stein", "moos", "steingruppe"]);
    const e = loeseTag(f13, "2026-12-14");
    expect(e.serieNachher).toBe(14);
    expect(e.neu).toEqual(["laterne"]);
    expect(e.harkeNeu).toBe(true);
    expect(loeseTag(e.fortschritt, "2026-12-15").neu).toEqual([]);
  });

  test("Gesamtzahl: freie Raetsel zaehlen mit, Serie nicht, Bambusbrunnen ab 20", () => {
    let f = tageLang("2026-12-01", 2);
    for (let i = 0; i < 17; i++) f = loeseFrei(f, "2026-12-02").fortschritt;
    expect(f.gesamt).toBe(19);
    expect(f.serie).toBe(2);
    const e = loeseFrei(f, "2026-12-02");
    expect(e.neu).toEqual(["bambusbrunnen"]);
    expect(e.serieNachher).toBe(2);
  });

  test("naechstes Ziel und Text", () => {
    const f = tageLang("2026-12-01", 13);
    const z = naechstesZiel("serie", f.serie, f.garten)!;
    expect(z.element.id).toBe("laterne");
    expect(z.fehlt).toBe(1);
    expect(zielText(z)).toBe("Noch 1 Tag bis zur Steinlaterne.");
    const z2 = naechstesZiel("serie", 14, ["stein", "moos", "steingruppe", "laterne"])!;
    expect(zielText(z2)).toBe("Noch 16 Tage bis zum Ahorn.");
    expect(naechstesZiel("serie", 30, ELEMENTE.map((e) => e.id))).toBeNull();
    expect(zielText(naechstesZiel("gesamt", 13, [])!)).toBe("Noch 7 Rätsel bis zum Bambusbrunnen.");
  });
});
