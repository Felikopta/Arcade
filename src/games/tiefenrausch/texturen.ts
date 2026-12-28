/** Wand-, Boden- und Wassertexturen, beim Start errechnet: 64 x 64 Pixel, RGB. */

export const T = 64;

export interface Textur {
  rgb: Uint8Array;
  /** 0..255: leuchtet von selbst, auch ohne Scheinwerfer */
  glut?: Uint8Array;
}

type Farbe = [number, number, number];

function zufall(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Weiches Rauschen, das an den Raendern nahtlos weitergeht. */
function rauschen(seed: number, zellen: number): (x: number, y: number) => number {
  const r = zufall(seed);
  const g = Array.from({ length: zellen * zellen }, r);
  const an = (x: number, y: number) => g[(y % zellen) * zellen + (x % zellen)]!;
  return (px, py) => {
    const x = (px / T) * zellen;
    const y = (py / T) * zellen;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = weich(x - x0);
    const fy = weich(y - y0);
    const oben = an(x0, y0) * (1 - fx) + an(x0 + 1, y0) * fx;
    const unten = an(x0, y0 + 1) * (1 - fx) + an(x0 + 1, y0 + 1) * fx;
    return oben * (1 - fy) + unten * fy;
  };
}

const weich = (t: number) => t * t * (3 - 2 * t);
const klemme = (v: number) => Math.max(0, Math.min(255, v));

function male(farbeAn: (x: number, y: number) => Farbe): Uint8Array {
  const rgb = new Uint8Array(T * T * 3);
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const [r, g, b] = farbeAn(x, y);
      const i = (y * T + x) * 3;
      rgb[i] = klemme(r);
      rgb[i + 1] = klemme(g);
      rgb[i + 2] = klemme(b);
    }
  }
  return rgb;
}

const mal = (f: Farbe, s: number): Farbe => [f[0] * s, f[1] * s, f[2] * s];

/** Korallen: gewoelbte Knollen (Abstand zum naechsten Keim), dazwischen dunkle Spalten. */
function korallen(): Textur {
  const r = zufall(11);
  const farben: Farbe[] = [[46, 150, 158], [28, 112, 138], [70, 178, 168], [150, 108, 140], [40, 128, 150]];
  const keime = Array.from({ length: 34 }, () => ({
    x: r() * T,
    y: r() * T,
    g: 0.75 + r() * 0.5,
    farbe: farben[Math.floor(r() * farben.length)]!,
  }));
  const fein = rauschen(12, 32);
  return {
    rgb: male((x, y) => {
      let d1 = 99;
      let d2 = 99;
      let wer = keime[0]!;
      for (const k of keime) {
        const dx = Math.min(Math.abs(x - k.x), T - Math.abs(x - k.x));
        const dy = Math.min(Math.abs(y - k.y), T - Math.abs(y - k.y));
        const d = Math.hypot(dx, dy) / k.g;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          wer = k;
        } else if (d < d2) d2 = d;
      }
      const spalt = Math.min(1, (d2 - d1) / 3);
      const woelbung = 1.2 - d1 * 0.055 + (wer.y - y) * 0.018 * (Math.abs(wer.y - y) < 20 ? 1 : 0);
      const poren = fein(x, y) > 0.72 ? 0.7 : 1;
      return mal(wer.farbe, (0.22 + 0.78 * spalt) * woelbung * poren);
    }),
  };
}

/** Tempel: versetzte Steinquader mit Fugen, Algen und einem Wellenband. */
function tempel(): Textur {
  const grob = rauschen(21, 8);
  const fein = rauschen(22, 32);
  return {
    rgb: male((x, y) => {
      const reihe = Math.floor(y / 16);
      const vx = (x + (reihe % 2) * 16) % 32;
      const vy = y % 16;
      const fuge = vx < 2 || vy < 2;
      const kante = vx === 2 || vy === 2 ? 1.25 : vx === 31 || vy === 15 ? 0.75 : 1;
      let f: Farbe = mal([112, 138, 142], (0.65 + grob(x, y) * 0.4 + fein(x, y) * 0.2) * kante);
      if (reihe === 1) {
        const welle = 8 + Math.sin((x / T) * Math.PI * 8) * 3.5;
        const d = Math.abs(vy - welle);
        if (d < 1.4) f = [66, 186, 176];
        else if (d < 2.4) f = mal(f, 0.6);
      }
      if (fuge && reihe !== 1) f = [22, 44, 52];
      const alge = grob(x, y + 20) * 1.5 - 0.75 + (y / T) * 0.35;
      return alge > 0.3 ? [f[0] * 0.55, f[1] * 0.95, f[2] * 0.75] : f;
    }),
  };
}

/** Wrack: senkrechte Planken mit Naegeln, Bohrloechern und Seepocken. */
function wrack(): Textur {
  const maser = rauschen(31, 16);
  const grob = rauschen(32, 4);
  const r = zufall(33);
  const pocken = Array.from({ length: 13 }, () => ({ x: r() * T, y: r() * T, g: 1.6 + r() * 2.2 }));
  return {
    rgb: male((x, y) => {
      const planke = Math.floor(x / 12.8);
      const px = x % 12.8;
      let hell = 0.62 + ((planke * 37) % 5) * 0.07 + maser(x * 3, y * 0.5) * 0.42 + grob(x, y) * 0.15;
      if (px < 1.4) hell *= 0.22;
      else if (px < 2.4) hell *= 1.25;
      let f: Farbe = mal([122, 112, 98], hell);
      for (const ny of [7, 55]) {
        const d = Math.hypot(px - 7, y - ny);
        if (d < 1.8) f = [38, 46, 50];
        else if (y > ny && y < ny + 9 && Math.abs(px - 7) < 1) f = mal(f, 0.7);
      }
      for (const p of pocken) {
        const d = Math.hypot(x - p.x, y - p.y);
        if (d < p.g) f = d < p.g * 0.4 ? [40, 62, 66] : [148, 178, 172];
      }
      return f;
    }),
  };
}

/** Der Ausgang: ein Steintor, in dem gruenes Licht nach oben stroemt. */
function ausgang(): Textur {
  const stein = tempel().rgb;
  const fluss = rauschen(41, 8);
  const glut = new Uint8Array(T * T);
  const rgb = male((x, y) => {
    const dx = Math.abs(x - 31.5);
    const oben = 24 - Math.sqrt(Math.max(0, 20 * 20 - dx * dx)) + 4;
    const innen = dx < 20 && y > oben;
    if (!innen) {
      const i = (y * T + x) * 3;
      const rahmen = dx < 24 && y > oben - 5 ? 1.35 : 1;
      return mal([stein[i]!, stein[i + 1]!, stein[i + 2]!], rahmen);
    }
    const s = 0.6 + fluss(x * 2, y * 0.6) * 0.6 - dx * 0.012;
    glut[y * T + x] = klemme(255 * s);
    return mal([182, 255, 110], s);
  });
  return { rgb, glut };
}

function sand(): Textur {
  const grob = rauschen(51, 4);
  const fein = rauschen(52, 32);
  return {
    rgb: male((x, y) => {
      const rippel = Math.sin(((y + Math.sin((x / T) * Math.PI * 2) * 4) / T) * Math.PI * 16);
      return mal([128, 158, 150], 0.62 + rippel * 0.12 + grob(x, y) * 0.24 + fein(x, y) * 0.18);
    }),
  };
}

function decke(): Textur {
  const grob = rauschen(61, 4);
  const fein = rauschen(62, 16);
  return {
    rgb: male((x, y) => mal([44, 96, 118], 0.4 + grob(x, y) * 0.5 + fein(x, y) * 0.35)),
  };
}

/** Lichtnetz am Meeresgrund: helle, verzerrte Linien (0..1). */
function kaustik(): Float32Array {
  const a = rauschen(71, 8);
  const b = rauschen(72, 8);
  const netz = new Float32Array(T * T);
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) netz[y * T + x] = Math.max(0, 1 - Math.abs(a(x, y) - b(x, y)) * 7);
  }
  return netz;
}

export function baueTexturen() {
  return { waende: [korallen(), tempel(), wrack()] as const, ausgang: ausgang(), sand: sand(), decke: decke(), kaustik: kaustik() };
}

export type Texturen = ReturnType<typeof baueTexturen>;
