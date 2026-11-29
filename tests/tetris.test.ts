import { describe, expect, it } from "vitest";
import { ARTEN, Beutel, kicksFuer, zellenVon, type Art } from "../src/games/tetris/steine";
import {
  LOCK_DELAY_MS,
  MAX_LOCK_RESETS,
  REIHEN,
  SPALTEN,
  TetrisLogik,
  fallzeit,
  landeplatz,
  leeresFeld,
  passt,
  zellenAufFeld,
  type Feld,
} from "../src/games/tetris/logik";
import { ARR_MS, DAS_MS, Seitwaerts } from "../src/games/tetris/steuerung";

/** Zufall, der immer dieselbe Zahl liefert -> Beutel kommt in fester Reihenfolge */
const fest = (wert: number) => () => wert;

/** Feld aus Text: "#" = belegt, "." = leer. Die Zeilen fuellen das Feld von unten. */
function feldAus(zeilen: string[]): Feld {
  const feld = leeresFeld();
  zeilen.forEach((zeile, i) => {
    const y = REIHEN - zeilen.length + i;
    [...zeile].forEach((c, x) => {
      if (c === "#") feld[y]![x] = "Z";
    });
  });
  return feld;
}

/** Logik, deren aktueller Stein garantiert diese Art ist */
function mitStein(art: Art, feld?: Feld): TetrisLogik {
  const logik = new TetrisLogik({ zufall: fest(0), feld });
  logik.stein = { art, drehung: 0, x: art === "O" ? 4 : 3, y: art === "I" ? 0 : 1 };
  return logik;
}

function sortiert(zellen: readonly (readonly [number, number])[]) {
  return [...zellen].map(([x, y]) => `${x},${y}`).sort();
}

describe("Steine und Drehung", () => {
  it("jeder Stein hat in jeder Lage genau vier Zellen", () => {
    for (const art of ARTEN) {
      for (const d of [0, 1, 2, 3] as const) expect(zellenVon(art, d)).toHaveLength(4);
    }
  });

  it("viermal drehen ergibt wieder die Startlage", () => {
    const logik = mitStein("T");
    const vorher = sortiert(zellenAufFeld(logik.stein));
    for (let i = 0; i < 4; i++) expect(logik.drehen(1)).toBe(true);
    expect(sortiert(zellenAufFeld(logik.stein))).toEqual(vorher);
  });

  it("T nach rechts gedreht zeigt mit der Spitze nach rechts", () => {
    expect(sortiert(zellenVon("T", 1))).toEqual(sortiert([[1, 0], [1, 1], [2, 1], [1, 2]]));
  });

  it("I dreht in Spalte 2 seiner Box, wie im SRS", () => {
    expect(zellenVon("I", 1).every(([x]) => x === 2)).toBe(true);
    expect(zellenVon("I", 2).every(([, y]) => y === 2)).toBe(true);
  });

  it("das O hat keine Kicks und bleibt beim Drehen an seinem Platz", () => {
    expect(kicksFuer("O", 0, 1)).toEqual([[0, 0]]);
    const logik = mitStein("O");
    const vorher = sortiert(zellenAufFeld(logik.stein));
    logik.drehen(1);
    expect(sortiert(zellenAufFeld(logik.stein))).toEqual(vorher);
  });

  it("jede Drehrichtung hat fuenf Kick-Tests, der erste ist immer (0, 0)", () => {
    for (const art of ["I", "T"] as const) {
      for (const [von, nach] of [[0, 1], [1, 0], [1, 2], [2, 1], [2, 3], [3, 2], [3, 0], [0, 3]] as const) {
        const kicks = kicksFuer(art, von, nach);
        expect(kicks).toHaveLength(5);
        expect(kicks[0]).toEqual([0, 0]);
      }
    }
  });

  it("Kicks hin und zurueck heben sich auf", () => {
    for (const art of ["I", "J"] as const) {
      const hin = kicksFuer(art, 0, 1);
      const zurueck = kicksFuer(art, 1, 0);
      hin.forEach(([x, y], i) => expect(zurueck[i]).toEqual([-x || 0, -y || 0]));
    }
  });

  it("Wall-Kick: ein senkrechtes I an der rechten Wand kann sich trotzdem hinlegen", () => {
    const logik = mitStein("I");
    logik.drehen(1); // senkrecht
    while (logik.schieben(1));
    expect(Math.max(...zellenAufFeld(logik.stein).map(([x]) => x))).toBe(SPALTEN - 1);
    expect(logik.drehen(1)).toBe(true);
    const xs = zellenAufFeld(logik.stein).map(([x]) => x);
    expect(Math.max(...xs)).toBeLessThan(SPALTEN);
    expect(new Set(zellenAufFeld(logik.stein).map(([, y]) => y)).size).toBe(1); // liegt flach
  });

  it("Drehung, die nirgends hinpasst, wird verweigert", () => {
    // Ein senkrechtes I in einem 1 breiten Schacht kann sich nicht hinlegen
    const zeilen = Array.from({ length: 6 }, () => "####.#####");
    const logik = mitStein("I", feldAus(zeilen));
    logik.drehen(1);
    // in den Schacht schieben und fallen lassen bis knapp ueber den Boden
    while (logik.stein.x + 2 > 4) logik.schieben(-1);
    while (logik.stein.x + 2 < 4) logik.schieben(1);
    logik.stein = { ...logik.stein, y: REIHEN - 4 };
    expect(passt(logik.feld, logik.stein)).toBe(true);
    const vorher = { ...logik.stein };
    expect(logik.drehen(1)).toBe(false);
    expect(logik.stein).toEqual(vorher);
  });
});

describe("7-Bag", () => {
  it("jeder Siebener-Block enthaelt jeden Stein genau einmal", () => {
    let seed = 12345;
    const zufall = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const beutel = new Beutel(zufall);
    for (let block = 0; block < 20; block++) {
      const gezogen = Array.from({ length: 7 }, () => beutel.ziehe());
      expect([...gezogen].sort()).toEqual([...ARTEN].sort());
    }
  });

  it("die Vorschau zeigt genau, was danach gezogen wird", () => {
    const beutel = new Beutel(Math.random);
    const vorschau = beutel.vorschau(10);
    expect(Array.from({ length: 10 }, () => beutel.ziehe())).toEqual(vorschau);
  });
});

describe("Fallen, Lock-Delay, Einrasten", () => {
  it("die Fallzeit wird mit jedem Level kuerzer", () => {
    expect(fallzeit(1)).toBeCloseTo(1);
    for (let l = 2; l <= 20; l++) expect(fallzeit(l)).toBeLessThan(fallzeit(l - 1));
  });

  it("neue Steine erscheinen ganz oben in der Mitte", () => {
    const logik = new TetrisLogik({ zufall: fest(0) });
    const xs = zellenAufFeld(logik.stein).map(([x]) => x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...xs)).toBeLessThanOrEqual(6);
    expect(Math.max(...zellenAufFeld(logik.stein).map(([, y]) => y))).toBeLessThanOrEqual(2);
  });

  it("ein Stein am Boden rastet erst nach dem Lock-Delay ein", () => {
    const logik = mitStein("O");
    logik.stein = landeplatz(logik.feld, logik.stein);
    logik.schritt(LOCK_DELAY_MS - 10);
    expect(logik.feld[REIHEN - 1]!.some((z) => z !== null)).toBe(false);
    logik.schritt(20);
    expect(logik.feld[REIHEN - 1]!.filter((z) => z !== null)).toHaveLength(2);
  });

  it("Bewegen am Boden setzt den Lock-Delay zurueck, aber hoechstens 15-mal", () => {
    const logik = mitStein("O");
    logik.stein = landeplatz(logik.feld, logik.stein);
    const ersteArt = logik.stein.art;
    let resets = 0;
    // hin und her schieben, jedes Mal kurz vor Ablauf
    for (let i = 0; i < 40 && logik.stein.art === ersteArt && logik.feld[REIHEN - 1]!.every((z) => z === null); i++) {
      logik.schritt(LOCK_DELAY_MS - 50);
      if (logik.feld[REIHEN - 1]!.some((z) => z !== null)) break;
      logik.schieben(i % 2 === 0 ? 1 : -1);
      resets++;
    }
    expect(logik.feld[REIHEN - 1]!.some((z) => z !== null)).toBe(true);
    expect(resets).toBeLessThanOrEqual(MAX_LOCK_RESETS + 1);
    expect(resets).toBeGreaterThanOrEqual(MAX_LOCK_RESETS);
  });

  it("Hard Drop rastet sofort ein und gibt 2 Punkte pro Reihe", () => {
    const logik = mitStein("O");
    const strecke = landeplatz(logik.feld, logik.stein).y - logik.stein.y;
    logik.fallenlassen();
    expect(logik.punkte).toBe(strecke * 2);
    expect(logik.feld[REIHEN - 1]!.filter((z) => z !== null)).toHaveLength(2);
    expect(logik.ereignisse.some((e) => e.art === "eingerastet" && e.hardDrop === strecke)).toBe(true);
  });

  it("Soft Drop faellt schneller und gibt 1 Punkt pro Reihe", () => {
    const langsam = mitStein("O");
    const schnell = mitStein("O");
    for (let i = 0; i < 30; i++) {
      langsam.schritt(10);
      schnell.schritt(10, true);
    }
    // 300 ms: langsam noch keine Reihe (1 s pro Reihe), schnell sechs (50 ms pro Reihe)
    expect(schnell.stein.y - langsam.stein.y).toBe(6);
    expect(schnell.punkte).toBeGreaterThan(0);
    expect(langsam.punkte).toBe(0);
  });
});

describe("Reihen und Punkte", () => {
  it("eine volle Reihe verschwindet, alles darueber rutscht nach", () => {
    // unten fehlen nur die zwei Felder, die das O fuellt; darueber ein einzelner Block
    const logik = mitStein("O", feldAus(["#.........", "####..####"]));
    logik.fallenlassen();
    expect(logik.reihen).toBe(1);
    // die verbliebenen Bloecke: der alte Einzelblock und die obere O-Haelfte
    const unten = logik.feld[REIHEN - 1]!;
    expect(unten[0]).not.toBeNull();
    expect(unten[4]).not.toBeNull();
    expect(unten[5]).not.toBeNull();
    expect(logik.feld[REIHEN - 2]!.every((z) => z === null)).toBe(true);
  });

  it("ein Tetris gibt 800 x Level und meldet sich als Ereignis", () => {
    const zeilen = Array.from({ length: 4 }, () => "#########.");
    const logik = mitStein("I", feldAus(zeilen));
    logik.drehen(1);
    while (logik.schieben(1));
    logik.fallenlassen();
    const reihen = logik.ereignisse.find((e) => e.art === "reihen");
    expect(reihen && reihen.art === "reihen" && reihen.reihen.length).toBe(4);
    expect(logik.reihen).toBe(4);
    // Feld ist danach leer -> Perfect Clear obendrauf
    expect(reihen && reihen.art === "reihen" && reihen.perfekt).toBe(true);
    const harddrop = logik.punkte - (reihen && reihen.art === "reihen" ? reihen.punkte : 0);
    expect(reihen && reihen.art === "reihen" && reihen.punkte).toBe(800 + 2000);
    expect(harddrop).toBeGreaterThan(0);
  });

  it("zwei Tetris hintereinander: Back-to-Back x1,5", () => {
    const zeilen = Array.from({ length: 8 }, () => "#########.");
    const logik = mitStein("I", feldAus(zeilen));
    for (let runde = 0; runde < 2; runde++) {
      logik.stein = { art: "I", drehung: 0, x: 3, y: 0 };
      logik.drehen(1);
      while (logik.schieben(1));
      logik.fallenlassen();
    }
    const tetris = logik.ereignisse.filter((e) => e.art === "reihen");
    expect(tetris).toHaveLength(2);
    const zweiter = tetris[1]!;
    expect(zweiter.art === "reihen" && zweiter.backToBack).toBe(true);
    // 800 * 1,5 + Combo 1 (50) + Perfect Clear (2000)
    expect(zweiter.art === "reihen" && zweiter.punkte).toBe(1200 + 50 + 2000);
  });

  it("alle 10 Reihen steigt das Level", () => {
    const logik = new TetrisLogik({ zufall: fest(0) });
    for (let i = 0; i < 10; i++) {
      logik.feld = feldAus(["#########."]);
      logik.stein = { art: "I", drehung: 1, x: 7, y: 2 };
      logik.fallenlassen();
    }
    expect(logik.reihen).toBe(10);
    expect(logik.level).toBe(2);
    expect(logik.ereignisse.some((e) => e.art === "level" && e.level === 2)).toBe(true);
  });

  it("T-Spin Double wird erkannt (3-Ecken-Regel)", () => {
    // Klassische T-Spin-Double-Luecke
    const feld = feldAus([
      "##........",
      "#...######",
      "##.#######",
    ]);
    // Annahme fuer den Test: das T ist schon vor dem Loch und dreht sich hinein
    const logik = mitStein("T", feld);
    logik.stein = { art: "T", drehung: 1, x: 1, y: REIHEN - 4 };
    expect(passt(logik.feld, logik.stein)).toBe(true);
    // ganz nach unten und dann eindrehen
    logik.stein = landeplatz(logik.feld, logik.stein);
    expect(logik.drehen(1)).toBe(true);
    logik.fallenlassen();
    const reihen = logik.ereignisse.find((e) => e.art === "reihen");
    expect(reihen?.art === "reihen" && reihen.tspin).toBe("voll");
    expect(reihen?.art === "reihen" && reihen.reihen.length).toBe(2);
  });

  it("Halten tauscht den Stein und geht nur einmal pro Stein", () => {
    const logik = new TetrisLogik({ zufall: fest(0) });
    const erste = logik.stein.art;
    const zweite = logik.naechste[0];
    expect(logik.halte()).toBe(true);
    expect(logik.halten).toBe(erste);
    expect(logik.stein.art).toBe(zweite);
    expect(logik.halte()).toBe(false);
    logik.fallenlassen();
    expect(logik.halte()).toBe(true);
    expect(logik.stein.art).toBe(erste);
  });

  it("Game Over, wenn ein neuer Stein keinen Platz mehr hat", () => {
    const logik = new TetrisLogik({ zufall: fest(0) });
    for (let i = 0; i < 40 && !logik.vorbei; i++) logik.fallenlassen();
    expect(logik.vorbei).toBe(true);
    expect(logik.ereignisse.at(-1)).toEqual({ art: "gameOver" });
    // danach passiert nichts mehr
    const punkte = logik.punkte;
    logik.fallenlassen();
    logik.schritt(5000);
    expect(logik.punkte).toBe(punkte);
  });
});

describe("Seitwaerts (DAS/ARR)", () => {
  it("antippen bewegt genau ein Feld", () => {
    const s = new Seitwaerts();
    expect(s.schritt(8, true, false)).toBe(-1);
    expect(s.schritt(8, false, false)).toBe(0);
  });

  it("halten: erst die DAS-Pause, dann im ARR-Takt", () => {
    const s = new Seitwaerts();
    let felder = s.schritt(0, false, true);
    expect(felder).toBe(1);
    felder += s.schritt(DAS_MS - 1, false, true);
    expect(felder).toBe(1);
    felder += s.schritt(1, false, true);
    expect(felder).toBe(2);
    felder += s.schritt(ARR_MS * 3, false, true);
    expect(felder).toBe(5);
  });

  it("beide Richtungen gehalten: die zuletzt gedrueckte gewinnt", () => {
    const s = new Seitwaerts();
    s.schritt(8, true, false);
    expect(s.schritt(8, true, true)).toBe(1);
    // rechts los -> zurueck nach links, mit neuer DAS-Pause
    expect(s.schritt(8, true, false)).toBe(-1);
    expect(s.schritt(8, true, false)).toBe(0);
  });
});
