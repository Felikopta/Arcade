/**
 * Billboards: flache Bilder, die sich immer zum Spieler drehen. Jedes hat zwei
 * Ebenen - "farbe" braucht Licht, "glut" leuchtet von selbst (Biolumineszenz).
 */

export interface Sprite {
  b: number;
  h: number;
  farbe: Uint8ClampedArray;
  glut: Uint8ClampedArray;
}

type Maler = (c: CanvasRenderingContext2D) => void;

const TUERKIS = "#29e0c8";
const LIMETTE = "#b6ff6e";
const PINK = "#ff5fa2";

function baue(b: number, h: number, farbe: Maler, glut: Maler): Sprite {
  const ebene = (maler: Maler) => {
    const canvas = document.createElement("canvas");
    canvas.width = b;
    canvas.height = h;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.lineCap = "round";
    c.lineJoin = "round";
    maler(c);
    return c.getImageData(0, 0, b, h).data;
  };
  return { b, h, farbe: ebene(farbe), glut: ebene(glut) };
}

function ellipse(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, farbe: string | CanvasGradient, dreh = 0) {
  c.fillStyle = farbe;
  c.beginPath();
  c.ellipse(x, y, rx, ry, dreh, 0, Math.PI * 2);
  c.fill();
}

function schein(c: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a = 0.9) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.35, `rgba(${rgb},${a * 0.35})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

function linie(c: CanvasRenderingContext2D, farbe: string, breite: number, pfad: (c: CanvasRenderingContext2D) => void) {
  c.strokeStyle = farbe;
  c.lineWidth = breite;
  c.beginPath();
  pfad(c);
  c.stroke();
}

/** Anglerfisch von vorne. `maul` 0..1 = wie weit offen. */
function anglerVorne(maul: number): Sprite {
  const mh = 13 + maul * 15;
  const my = 82;
  return baue(
    128,
    128,
    (c) => {
      // Flossen
      for (const s of [-1, 1]) {
        c.fillStyle = "#3d4f5c";
        c.beginPath();
        c.moveTo(64 + s * 38, 70);
        c.lineTo(64 + s * 60, 54);
        c.lineTo(64 + s * 56, 74);
        c.lineTo(64 + s * 61, 92);
        c.lineTo(64 + s * 38, 88);
        c.fill();
      }
      // Koerper
      const g = c.createRadialGradient(56, 50, 6, 64, 74, 52);
      g.addColorStop(0, "#8b9a9c");
      g.addColorStop(0.6, "#55666f");
      g.addColorStop(1, "#28343e");
      ellipse(c, 64, 74, 44, 40 + maul * 4, g);
      for (const [x, y, r] of [[36, 62, 3], [90, 58, 4], [50, 44, 3], [79, 46, 2.5], [30, 78, 2.5], [98, 76, 3]] as const) {
        ellipse(c, x, y, r, r, "#36454f");
      }
      // Maul: dunkler Schlund, dahinter ein Rest Rot
      ellipse(c, 64, my, 36, mh + 4, "#28343e");
      ellipse(c, 64, my, 33, mh, "#12060d");
      ellipse(c, 64, my + mh * 0.35, 17, mh * 0.45, "#4d1830");
      // Zaehne
      c.fillStyle = "#e6efdf";
      for (let i = -4; i <= 4; i++) {
        const x = 64 + i * 7;
        const rand = Math.sqrt(1 - ((i * 7) / 33) ** 2) * mh;
        const lang = 7 + ((i * i * 5) % 7) + maul * 3;
        c.beginPath();
        c.moveTo(x - 3, my - rand);
        c.lineTo(x + 3, my - rand);
        c.lineTo(x + 0.5, my - rand + lang);
        c.fill();
        c.beginPath();
        c.moveTo(x - 6.5, my + rand);
        c.lineTo(x - 0.5, my + rand);
        c.lineTo(x - 3.5, my + rand - lang * 0.9);
        c.fill();
      }
      // Augen
      for (const s of [-1, 1]) {
        ellipse(c, 64 + s * 24, 53, 8, 8, "#1a242c");
        ellipse(c, 64 + s * 24, 53, 6, 6, "#d8e6c8");
        ellipse(c, 64 + s * 23, 54, 2.4, 3.4, "#0a0f14");
      }
      // Angel
      linie(c, "#65767c", 3.5, (p) => {
        p.moveTo(64, 38);
        p.bezierCurveTo(60, 14, 74, 6, 80, 17);
      });
    },
    (c) => {
      schein(c, 80, 20, 20, "255,95,162");
      ellipse(c, 80, 20, 6, 6, PINK);
      ellipse(c, 79, 18.5, 3, 3, "#ffe3ef");
      for (const s of [-1, 1]) ellipse(c, 64 + s * 24, 53, 2.2, 2.2, "rgba(255,95,162,.55)");
    },
  );
}

/** Anglerfisch auf der Flucht: von der Seite, Augen zu. */
function anglerSeite(): Sprite {
  return baue(
    128,
    128,
    (c) => {
      c.fillStyle = "#3d4f5c";
      c.beginPath();
      c.moveTo(96, 74);
      c.lineTo(124, 50);
      c.lineTo(117, 75);
      c.lineTo(124, 100);
      c.fill();
      const g = c.createRadialGradient(52, 56, 6, 60, 74, 48);
      g.addColorStop(0, "#8b9a9c");
      g.addColorStop(0.6, "#55666f");
      g.addColorStop(1, "#28343e");
      ellipse(c, 60, 74, 44, 32, g);
      c.fillStyle = "#33424d";
      c.beginPath();
      c.moveTo(66, 78);
      c.lineTo(88, 98);
      c.lineTo(64, 94);
      c.fill();
      linie(c, "#12060d", 4, (p) => {
        p.moveTo(18, 84);
        p.quadraticCurveTo(34, 78, 50, 90);
      });
      c.fillStyle = "#e6efdf";
      for (let i = 0; i < 5; i++) c.fillRect(22 + i * 5.5, 81 + Math.abs(i - 1) * 1.6, 2.5, 6);
      linie(c, "#12181d", 3, (p) => {
        p.moveTo(31, 63);
        p.lineTo(43, 66);
      });
      linie(c, "#65767c", 3.5, (p) => {
        p.moveTo(46, 46);
        p.bezierCurveTo(42, 22, 24, 22, 20, 38);
      });
    },
    (c) => {
      schein(c, 20, 41, 12, "255,95,162", 0.5);
      ellipse(c, 20, 41, 4, 4, "rgba(255,95,162,.6)");
    },
  );
}

/** Qualle in zwei Phasen: Schirm offen, Schirm zusammengezogen. */
function qualle(phase: 0 | 1): Sprite {
  const b = phase ? 23 : 28;
  const h = phase ? 27 : 22;
  return baue(
    96,
    128,
    () => {},
    (c) => {
      schein(c, 48, 42, 46, "41,224,200", 0.4);
      for (let i = -3; i <= 3; i++) {
        linie(c, `rgba(41,224,200,${0.6 - Math.abs(i) * 0.08})`, 2.2, (p) => {
          const x = 48 + i * (b / 4.2);
          p.moveTo(x, 44);
          p.bezierCurveTo(x + 6, 66, x - 7, 82, x + (phase ? 4 : -4), 108 - Math.abs(i) * 8);
        });
      }
      const g = c.createLinearGradient(0, 44 - h, 0, 50);
      g.addColorStop(0, "rgba(190,255,244,.95)");
      g.addColorStop(0.5, "rgba(41,224,200,.8)");
      g.addColorStop(1, "rgba(14,110,130,.65)");
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(48, 46, b, h, 0, Math.PI, 0);
      c.quadraticCurveTo(48, 56, 48 - b, 46);
      c.fill();
      for (const [x, y] of [[40, 36], [56, 36], [48, 31]] as const) ellipse(c, x, y, 3.4, 3.4, LIMETTE);
    },
  );
}

function plankton(): Sprite {
  return baue(
    96,
    96,
    () => {},
    (c) => {
      let s = 5;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 26; i++) {
        const w = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * 42;
        const x = 48 + Math.cos(w) * d;
        const y = 48 + Math.sin(w) * d;
        const gross = 1 + r() * 1.6;
        schein(c, x, y, gross * 4, i % 4 ? "41,224,200" : "182,255,110", 0.6);
        ellipse(c, x, y, gross * 0.7, gross * 0.7, "#dffff4");
      }
    },
  );
}

/** Schatz: offene Muschel mit Perle. */
function muschel(): Sprite {
  return baue(
    96,
    96,
    (c) => {
      const faecher = (cy: number, richtung: number, ton: string, rippe: string) => {
        c.fillStyle = ton;
        c.beginPath();
        c.moveTo(48, cy);
        c.arc(48, cy, 36, richtung - 1.25, richtung + 1.25);
        c.fill();
        for (let i = -3; i <= 3; i++) {
          linie(c, rippe, 2, (p) => {
            p.moveTo(48, cy);
            p.lineTo(48 + Math.cos(richtung + i * 0.36) * 34, cy + Math.sin(richtung + i * 0.36) * 34);
          });
        }
      };
      faecher(66, -Math.PI / 2, "#a9d6d0", "#5f9ba0");
      ellipse(c, 48, 72, 35, 13, "#6ca9aa");
      ellipse(c, 48, 69, 30, 8, "#2b5d6b");
    },
    (c) => {
      schein(c, 48, 60, 34, "180,255,240", 0.75);
      const g = c.createRadialGradient(44, 55, 1, 48, 60, 12);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(1, "#8fe8dc");
      ellipse(c, 48, 60, 11, 11, g);
    },
  );
}

function akkuzelle(): Sprite {
  return baue(
    96,
    96,
    (c) => {
      c.fillStyle = "#4a6470";
      c.beginPath();
      c.roundRect(28, 20, 40, 60, 8);
      c.fill();
      c.fillStyle = "#93a9ac";
      c.fillRect(39, 12, 18, 9);
      c.fillRect(28, 28, 40, 5);
      c.fillRect(28, 68, 40, 5);
    },
    (c) => {
      schein(c, 48, 50, 44, "182,255,110", 0.6);
      c.fillStyle = LIMETTE;
      c.beginPath();
      c.moveTo(53, 35);
      c.lineTo(38, 53);
      c.lineTo(47, 53);
      c.lineTo(43, 67);
      c.lineTo(58, 48);
      c.lineTo(49, 48);
      c.fill();
    },
  );
}

/** Landmark Zone 0: ein Korallenbaum mit leuchtenden Spitzen. */
function korallenbaum(): Sprite {
  const spitzen: [number, number][] = [];
  const ast = (c: CanvasRenderingContext2D | null, x: number, y: number, w: number, lang: number, dick: number) => {
    const nx = x + Math.cos(w) * lang;
    const ny = y + Math.sin(w) * lang;
    if (c) {
      linie(c, "#1d6d78", dick + 3, (p) => (p.moveTo(x, y), p.lineTo(nx, ny)));
      linie(c, "#5cc0b8", dick, (p) => (p.moveTo(x, y), p.lineTo(nx, ny)));
    }
    if (dick < 3) {
      if (!c) spitzen.push([nx, ny]);
      return;
    }
    ast(c, nx, ny, w - 0.42, lang * 0.78, dick * 0.66);
    ast(c, nx, ny, w + 0.36, lang * 0.82, dick * 0.66);
  };
  ast(null, 80, 156, -Math.PI / 2, 34, 13);
  return baue(
    160,
    160,
    (c) => {
      ellipse(c, 80, 156, 34, 7, "#2a5a66");
      ast(c, 80, 156, -Math.PI / 2, 34, 13);
    },
    (c) => {
      for (const [x, y] of spitzen) {
        schein(c, x, y, 13, "182,255,110", 0.7);
        ellipse(c, x, y, 3, 3, LIMETTE);
      }
    },
  );
}

/** Landmark Zone 1: der Kopf einer versunkenen Statue mit leuchtenden Augen. */
function steinkopf(): Sprite {
  return baue(
    160,
    160,
    (c) => {
      const g = c.createLinearGradient(36, 0, 124, 0);
      g.addColorStop(0, "#9fb4b4");
      g.addColorStop(0.55, "#7b9296");
      g.addColorStop(1, "#46595f");
      c.fillStyle = "#4d6168";
      c.fillRect(22, 146, 116, 14);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(44, 148);
      c.lineTo(38, 70);
      c.quadraticCurveTo(40, 22, 80, 20);
      c.quadraticCurveTo(120, 22, 122, 70);
      c.lineTo(116, 148);
      c.fill();
      // Krone
      c.fillStyle = "#8aa2a4";
      for (let i = 0; i < 5; i++) {
        c.beginPath();
        c.moveTo(40 + i * 16.5, 40);
        c.lineTo(48 + i * 16.5, 8 + Math.abs(i - 2) * 5);
        c.lineTo(56 + i * 16.5, 40);
        c.fill();
      }
      c.fillStyle = "#54696f";
      c.fillRect(38, 38, 84, 8);
      // Brauen, Nase, Mund
      c.fillStyle = "#4b5f66";
      c.fillRect(48, 64, 26, 5);
      c.fillRect(86, 64, 26, 5);
      c.beginPath();
      c.moveTo(77, 68);
      c.lineTo(88, 106);
      c.lineTo(70, 106);
      c.fill();
      c.fillRect(62, 122, 38, 5);
      ellipse(c, 61, 80, 11, 7, "#22333a");
      ellipse(c, 99, 80, 11, 7, "#22333a");
      linie(c, "#2f4249", 2, (p) => {
        p.moveTo(112, 48);
        p.lineTo(103, 62);
        p.lineTo(113, 92);
        p.lineTo(105, 112);
      });
      ellipse(c, 50, 140, 16, 9, "#2f7d70");
      ellipse(c, 112, 144, 19, 9, "#2a6e68");
    },
    (c) => {
      for (const x of [61, 99]) {
        schein(c, x, 80, 24, "41,224,200", 0.85);
        ellipse(c, x, 80, 7, 4.5, "#c9fff6");
      }
    },
  );
}

/** Landmark Zone 2: der Anker des Wracks, mit einer Lichterkette aus Leuchtalgen. */
function anker(): Sprite {
  const kette = (p: CanvasRenderingContext2D) => {
    p.moveTo(80, 26);
    p.bezierCurveTo(120, 40, 40, 70, 82, 92);
    p.bezierCurveTo(112, 108, 66, 118, 84, 138);
  };
  return baue(
    160,
    160,
    (c) => {
      ellipse(c, 80, 154, 60, 7, "#3c5054");
      for (const [f, d] of [["#33434a", 15], ["#7f9091", 9]] as const) {
        linie(c, f, d, (p) => {
          p.moveTo(80, 34);
          p.lineTo(80, 146);
          p.moveTo(52, 50);
          p.lineTo(108, 50);
          p.moveTo(24, 104);
          p.quadraticCurveTo(34, 146, 80, 146);
          p.quadraticCurveTo(126, 146, 136, 104);
        });
        linie(c, f, d * 0.7, (p) => p.arc(80, 20, 12, 0, Math.PI * 2));
      }
      c.fillStyle = "#7f9091";
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(80 + s * 56, 92);
        c.lineTo(80 + s * 70, 116);
        c.lineTo(80 + s * 42, 112);
        c.fill();
      }
    },
    (c) => {
      linie(c, "rgba(41,224,200,.18)", 13, kette);
      c.setLineDash([1, 9]);
      linie(c, TUERKIS, 5.5, kette);
      linie(c, "#dffff8", 2.4, kette);
    },
  );
}

export function baueSprites() {
  return {
    angler: [anglerVorne(0), anglerVorne(1)] as const,
    flucht: anglerSeite(),
    qualle: [qualle(0), qualle(1)] as const,
    plankton: plankton(),
    schatz: muschel(),
    akku: akkuzelle(),
    landmarks: [korallenbaum(), steinkopf(), anker()] as const,
  };
}

export type Sprites = ReturnType<typeof baueSprites>;
