/**
 * Der Garten als Zeichnung. Jedes Element hat zwei Zustaende: wie es entsteht
 * (t von 0 bis 1, Stueck fuer Stueck) und wie es dann dasteht (ruhige Bewegung:
 * Licht flackert, Wasser plaetschert, Blaetter fallen). Alles in einer
 * Bildflaeche von 560 x 330 - die Elemente stehen an festen Stellen.
 */

import { ELEMENTE, type ElementId } from "./garten";
import { FARBEN, SCHRIFT } from "./farben";

export const WELT_B = 560;
export const WELT_H = 330;

/** Wo jedes Element steht: Mitte und Boden (y, nach unten wachsend). */
export const ORT: Record<ElementId, { x: number; y: number }> = {
  stein: { x: 62, y: 150 },
  moos: { x: 118, y: 164 },
  steingruppe: { x: 196, y: 150 },
  laterne: { x: 338, y: 160 },
  ahorn: { x: 486, y: 168 },
  bambusbrunnen: { x: 120, y: 286 },
  bruecke: { x: 280, y: 204 },
  teepavillon: { x: 440, y: 300 },
};

const klemme = (x: number) => Math.max(0, Math.min(1, x));
const raus = (x: number) => 1 - (1 - klemme(x)) ** 3;
/** leichtes Ueberschwingen: wirkt wie ein Stein, der sich setzt */
const zurueck = (x: number) => {
  const k = klemme(x);
  const c = 1.4;
  return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
};
/** Anteil von t im Fenster [von, bis], 0..1 */
export const fenster = (t: number, von: number, bis: number) => klemme((t - von) / (bis - von));

export interface ElementZustand {
  /** Aufbau 0..1 */
  t: number;
  /** Leuchten bzw. Fliessen 0..1 */
  licht: number;
  /** Zeit in ms fuer die ruhige Bewegung (0 = Standbild) */
  zeit: number;
}

/** Zeichnet ein Stueck, das beim Aufbau von unten einblendet. */
function stueck(ctx: CanvasRenderingContext2D, p: number, hoch: number, zeichne: () => void): void {
  if (p <= 0) return;
  const e = raus(p);
  ctx.save();
  ctx.globalAlpha *= e;
  ctx.translate(0, (1 - e) * hoch);
  zeichne();
  ctx.restore();
}

/** Wie stueck(), waechst aber von der Standlinie aus nach oben. */
function waechst(ctx: CanvasRenderingContext2D, p: number, zeichne: () => void): void {
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha *= klemme(p * 2);
  ctx.scale(1, raus(p));
  zeichne();
  ctx.restore();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, farbe: string): void {
  ctx.fillStyle = farbe;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function rechteck(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, farbe: string): void {
  ctx.fillStyle = farbe;
  ctx.fillRect(x, y, w, h);
}

/** Geharkte Ringe um einen Stein, wie im Zen-Garten. */
function ringe(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: number): void {
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha *= klemme(p * 1.6);
  ctx.strokeStyle = FARBEN.linieDuenn;
  ctx.lineWidth = 1;
  for (const k of [1, 0.77]) {
    ctx.beginPath();
    ctx.ellipse(x, y, r * k * (0.55 + 0.45 * raus(p)), r * k * 0.8 * (0.55 + 0.45 * raus(p)), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function moosHuegel(ctx: CanvasRenderingContext2D, x: number, breite: number, p: number): void {
  if (p <= 0) return;
  ctx.save();
  ctx.translate(x, 0);
  ctx.scale(1, zurueck(p));
  ctx.fillStyle = FARBEN.moos;
  ctx.beginPath();
  ctx.moveTo(-breite / 2, 0);
  ctx.bezierCurveTo(-breite / 4, -breite * 0.62, breite / 4, -breite * 0.62, breite / 2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function stein(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, farbe: string, p: number): void {
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha *= klemme(p * 3);
  // faellt ein Stueck und setzt sich
  ctx.translate(x, y - (1 - raus(p)) * 12);
  ellipse(ctx, 0, 0, rx, ry, farbe);
  ctx.strokeStyle = FARBEN.steinHell;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-rx * 0.6, -ry * 0.25);
  ctx.quadraticCurveTo(-rx * 0.1, -ry * 0.85, rx * 0.5, -ry * 0.35);
  ctx.stroke();
  ctx.restore();
}

// ----------------------------------------------------------- die Elemente

function zeichneStein(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  ringe(ctx, 0, -6, 24, fenster(z.t, 0, 0.55));
  stein(ctx, 0, -8, 13, 8.5, FARBEN.stein, fenster(z.t, 0.3, 1));
}

function zeichneMoos(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  moosHuegel(ctx, -30, 24, fenster(z.t, 0, 0.6));
  moosHuegel(ctx, 4, 20, fenster(z.t, 0.2, 0.8));
  moosHuegel(ctx, 36, 28, fenster(z.t, 0.4, 1));
  // zwei, drei Halme, die sich ein wenig wiegen
  const wiegen = Math.sin(z.zeit * 0.0012) * 0.8;
  ctx.strokeStyle = FARBEN.moosDunkel;
  ctx.lineWidth = 1.2;
  ctx.lineCap = "round";
  ctx.globalAlpha *= fenster(z.t, 0.7, 1);
  for (const [x, h] of [[-34, 8], [-26, 6], [8, 7], [40, 8]] as const) {
    ctx.beginPath();
    ctx.moveTo(x, -3);
    ctx.quadraticCurveTo(x + wiegen, -h * 0.6 - 3, x + wiegen * 2, -h - 3);
    ctx.stroke();
  }
}

function zeichneSteingruppe(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  ringe(ctx, 0, -8, 34, fenster(z.t, 0, 0.5));
  stein(ctx, -6, -11, 16, 11, FARBEN.stein, fenster(z.t, 0.2, 0.7));
  stein(ctx, 12, -6, 8.5, 6, FARBEN.steinDunkel, fenster(z.t, 0.4, 0.85));
  stein(ctx, -22, -4, 6.5, 4.5, FARBEN.steinHell, fenster(z.t, 0.55, 1));
  // die Harke lehnt daneben
  stueck(ctx, fenster(z.t, 0.6, 1), -8, () => {
    ctx.save();
    ctx.translate(40, -4);
    ctx.rotate(0.14);
    ctx.strokeStyle = FARBEN.tusche;
    ctx.lineWidth = 1.7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(0, -8);
    ctx.moveTo(-6, -8);
    ctx.lineTo(6, -8);
    for (const dx of [-5, -1.7, 1.7, 5]) {
      ctx.moveTo(dx, -8);
      ctx.lineTo(dx, -2);
    }
    ctx.stroke();
    ctx.restore();
  });
}

/**
 * Das Licht der Laterne: Fenster, Lichtfleck auf dem Sand, Schein. Getrennt vom
 * Stein gezeichnet, damit es beim Daemmern ueber der Abdunklung liegen kann.
 */
export function zeichneLaternenLicht(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  if (z.licht <= 0 || z.t < 0.74) return;
  const flackern = 0.92 + 0.08 * Math.sin(z.zeit * 0.004) * Math.sin(z.zeit * 0.0017 + 1);
  const hell = klemme(z.licht) * flackern;

  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 58);
  g.addColorStop(0, `rgba(233,180,76,${0.34 * hell})`);
  g.addColorStop(1, "rgba(233,180,76,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, -2, 60, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = hell;
  rechteck(ctx, -3.5, -39, 7, 9, FARBEN.licht);
  ctx.globalAlpha = 1;

  const s = ctx.createRadialGradient(0, -35, 2, 0, -35, 34);
  s.addColorStop(0, `rgba(233,180,76,${0.5 * hell})`);
  s.addColorStop(1, "rgba(233,180,76,0)");
  ctx.fillStyle = s;
  ctx.beginPath();
  ctx.arc(0, -35, 34, 0, Math.PI * 2);
  ctx.fill();
}

function zeichneLaterne(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  const fuss = fenster(z.t, 0, 0.22);
  const saeule = fenster(z.t, 0.18, 0.42);
  const platte = fenster(z.t, 0.38, 0.58);
  const kasten = fenster(z.t, 0.52, 0.74);
  const dach = fenster(z.t, 0.68, 0.96);

  stueck(ctx, fuss, -10, () => rechteck(ctx, -10, -4, 20, 4, FARBEN.steinDunkel));
  stueck(ctx, saeule, -14, () => rechteck(ctx, -4, -21, 8, 17, FARBEN.steinDunkel));
  stueck(ctx, platte, -14, () => rechteck(ctx, -10, -27, 20, 6, FARBEN.steinDunkel));
  stueck(ctx, kasten, -16, () => {
    rechteck(ctx, -8, -42, 16, 15, FARBEN.steinDunkel);
    // das Fenster: dunkel, solange die Laterne nicht brennt (das Licht kommt aus zeichneLaternenLicht)
    rechteck(ctx, -3.5, -39, 7, 9, FARBEN.steinHell);
  });
  stueck(ctx, dach, -22, () => {
    ctx.fillStyle = FARBEN.steinDunkel;
    ctx.beginPath();
    ctx.moveTo(-14, -42);
    ctx.lineTo(0, -54);
    ctx.lineTo(14, -42);
    ctx.closePath();
    ctx.fill();
    ellipse(ctx, 0, -55, 2.2, 2.2, FARBEN.steinDunkel);
  });
}

function zeichneAhorn(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  ringe(ctx, 0, -4, 32, fenster(z.t, 0, 0.3));
  waechst(ctx, fenster(z.t, 0.05, 0.55), () => {
    ctx.strokeStyle = FARBEN.notiz;
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -38);
    ctx.moveTo(0, -20);
    ctx.lineTo(-10, -29);
    ctx.moveTo(0, -27);
    ctx.lineTo(10, -35);
    ctx.stroke();
  });
  const wiegen = Math.sin(z.zeit * 0.0007) * 0.9;
  const kronen: Array<[number, number, number, string, number]> = [
    [0, -50, 17, FARBEN.ahorn, 0.35],
    [-15, -38, 10.5, FARBEN.ahorn, 0.5],
    [15, -38, 10.5, FARBEN.ahornDunkel, 0.62],
    [-5, -60, 9, FARBEN.ahornDunkel, 0.72],
  ];
  for (const [x, y, r, farbe, ab] of kronen) {
    const p = fenster(z.t, ab, Math.min(1, ab + 0.3));
    if (p <= 0) continue;
    ctx.save();
    ctx.translate(x + wiegen, y);
    ctx.scale(zurueck(p), zurueck(p));
    ctx.globalAlpha *= klemme(p * 2.5);
    ellipse(ctx, 0, 0, r, r, farbe);
    ctx.restore();
  }
  // ein paar Blaetter schon am Boden
  if (z.t >= 0.9) {
    ellipse(ctx, -30, -2, 2.6, 1.6, FARBEN.ahorn);
    ellipse(ctx, 24, -1, 2.2, 1.4, FARBEN.ahornDunkel);
    ellipse(ctx, 38, -4, 2, 1.3, FARBEN.ahorn);
  }
  // und welche, die fallen
  if (z.zeit > 0 && z.t >= 1) {
    for (let i = 0; i < 3; i++) {
      const u = (z.zeit * 0.00011 + i / 3) % 1;
      const x = (i - 1) * 13 + Math.sin(u * 7 + i * 2) * 9 + u * 14;
      const y = -52 + u * 50;
      ctx.save();
      ctx.globalAlpha *= Math.sin(u * Math.PI) * 0.9;
      ctx.translate(x, y);
      ctx.rotate(u * 5 + i);
      ellipse(ctx, 0, 0, 2.8, 1.7, i === 1 ? FARBEN.ahornDunkel : FARBEN.ahorn);
      ctx.restore();
    }
  }
}

function zeichneBambusbrunnen(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  const becken = fenster(z.t, 0, 0.35);
  const halm1 = fenster(z.t, 0.3, 0.62);
  const halm2 = fenster(z.t, 0.4, 0.72);
  const rohr = fenster(z.t, 0.65, 0.88);

  stueck(ctx, becken, 8, () => {
    ellipse(ctx, 0, -6, 25, 8.5, FARBEN.steinDunkel);
    ellipse(ctx, 0, -8, 21, 6, FARBEN.stein);
    ellipse(ctx, 0, -8.5, 18, 4.6, FARBEN.wasser);
  });

  const halm = (x: number, hoehe: number, p: number) =>
    waechst(ctx, p, () => {
      ctx.fillStyle = FARBEN.bambus;
      ctx.fillRect(x - 2.6, -hoehe - 2, 5.2, hoehe);
      ctx.fillStyle = FARBEN.bambusDunkel;
      for (let y = 8; y < hoehe; y += 11) ctx.fillRect(x - 3.1, -y - 2, 6.2, 1.6);
    });
  halm(13, 46, halm1);
  halm(21, 32, halm2);

  // das schraege Rohr, aus dem das Wasser laeuft
  stueck(ctx, rohr, -6, () => {
    ctx.strokeStyle = FARBEN.bambus;
    ctx.lineWidth = 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(13, -42);
    ctx.lineTo(-5, -34);
    ctx.stroke();
    ctx.strokeStyle = FARBEN.bambusDunkel;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(1, -37.6);
    ctx.lineTo(2.2, -36.2);
    ctx.stroke();
  });

  // Wasser: Tropfen, die in einem Bogen ins Becken fallen, und ein Ring
  if (z.licht > 0 && z.t >= 1) {
    const fluss = klemme(z.licht);
    for (let i = 0; i < 3; i++) {
      const u = (z.zeit * 0.0009 + i / 3) % 1;
      const x = -5 - u * 3;
      const y = -33 + u * u * 24;
      ctx.globalAlpha = fluss * (u < 0.9 ? 1 : (1 - u) * 10);
      ellipse(ctx, x, y, 1.5, 2, FARBEN.wasser);
    }
    ctx.globalAlpha = 1;
    const ring = (z.zeit * 0.0007) % 1;
    ctx.strokeStyle = FARBEN.wasserHell;
    ctx.globalAlpha = fluss * (1 - ring) * 0.9;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(-8, -8.6, 2 + ring * 9, 0.8 + ring * 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** Der Bach: eine ruhige Wasserfaeche quer durch den Garten. */
function zeichneBach(ctx: CanvasRenderingContext2D, zeit: number, p: number): void {
  if (p <= 0) return;
  const y0 = 190;
  const y1 = 217;
  ctx.save();
  ctx.globalAlpha *= klemme(p * 2);
  const breite = WELT_B * raus(p);
  ctx.beginPath();
  ctx.moveTo(-40, y0);
  for (let x = -40; x <= breite + 40; x += 20) ctx.lineTo(x, y0 + Math.sin(x * 0.03) * 2.5);
  for (let x = breite + 40; x >= -40; x -= 20) ctx.lineTo(x, y1 + Math.sin(x * 0.027 + 1) * 2.5);
  ctx.closePath();
  ctx.fillStyle = FARBEN.wasser;
  ctx.fill();
  ctx.strokeStyle = FARBEN.steinHell;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Lichtstreifen, die langsam mitziehen
  ctx.strokeStyle = FARBEN.wasserHell;
  ctx.lineWidth = 1.3;
  ctx.lineCap = "round";
  for (let k = 0; k < 6; k++) {
    const x = ((k * 97 + zeit * 0.012) % (WELT_B + 60)) - 30;
    const y = 196 + (k % 3) * 8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 16, y);
    ctx.stroke();
  }
  ctx.restore();
}

function zeichneBruecke(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  // Das Deck ist ein flacher Bogen von x = -36 bis 36, der Boden liegt auf y = 0 (Uferkante).
  const deck = (x: number) => -17 * (1 - (x / 36) ** 2);
  const fertig = fenster(z.t, 0.1, 0.8);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-48, -60, (96 * fertig), 90);
  ctx.clip();

  // Schatten auf dem Wasser
  ctx.fillStyle = "rgba(43,42,40,0.12)";
  ctx.beginPath();
  ctx.ellipse(0, 4, 36, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bohlen
  ctx.lineWidth = 4.6;
  ctx.lineCap = "butt";
  for (let x = -34; x <= 34; x += 5.2) {
    ctx.strokeStyle = Math.round((x + 34) / 5.2) % 2 ? FARBEN.holz : FARBEN.holzDunkel;
    ctx.beginPath();
    ctx.moveTo(x, deck(x) - 1);
    ctx.lineTo(x, deck(x) + 3.6);
    ctx.stroke();
  }
  ctx.restore();

  // Gelaender und Pfosten
  const gel = fenster(z.t, 0.7, 1);
  if (gel > 0) {
    ctx.save();
    ctx.globalAlpha *= klemme(gel * 2);
    ctx.translate(0, -(1 - raus(gel)) * 6);
    ctx.strokeStyle = FARBEN.holzDunkel;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (const x of [-30, -15, 0, 15, 30]) {
      ctx.beginPath();
      ctx.moveTo(x, deck(x) - 1);
      ctx.lineTo(x, deck(x) - 11);
      ctx.stroke();
    }
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let x = -30; x <= 30; x += 3) {
      const y = deck(x) - 11;
      if (x === -30) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function zeichneTeepavillon(ctx: CanvasRenderingContext2D, z: ElementZustand): void {
  const boden = fenster(z.t, 0, 0.22);
  const pfosten = fenster(z.t, 0.2, 0.55);
  const dach = fenster(z.t, 0.5, 0.88);
  const innen = fenster(z.t, 0.8, 1);

  stueck(ctx, boden, 6, () => {
    rechteck(ctx, -30, -6, 60, 6, FARBEN.holzDunkel);
    rechteck(ctx, -26, -8, 52, 2.4, FARBEN.holz);
  });

  // Innenraum: warmes Licht und ein Tischchen mit Teekanne
  if (innen > 0) {
    ctx.save();
    ctx.globalAlpha *= innen;
    rechteck(ctx, -22, -32, 44, 24, "#F0DFB4");
    rechteck(ctx, -9, -17, 18, 2.4, FARBEN.holzDunkel);
    rechteck(ctx, -7, -15, 2, 7, FARBEN.holzDunkel);
    rechteck(ctx, 5, -15, 2, 7, FARBEN.holzDunkel);
    ellipse(ctx, -2, -20.5, 4.2, 3.4, FARBEN.ahornDunkel);
    ctx.strokeStyle = FARBEN.ahornDunkel;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(1.6, -21.5);
    ctx.lineTo(6, -23.4);
    ctx.stroke();
    // Dampf
    if (z.zeit > 0 || z.licht > 0) {
      ctx.strokeStyle = "rgba(94,90,82,0.45)";
      ctx.lineWidth = 1.1;
      ctx.lineCap = "round";
      for (let k = 0; k < 2; k++) {
        const u = (z.zeit * 0.0005 + k * 0.5) % 1;
        ctx.globalAlpha = innen * (1 - u) * 0.9;
        ctx.beginPath();
        ctx.moveTo(-3 + k * 3, -24);
        ctx.bezierCurveTo(-5 + k * 3 + Math.sin(u * 6) * 2, -28 - u * 4, -1 + k * 3, -30 - u * 5, -3 + k * 3 + Math.sin(u * 5) * 2, -33 - u * 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  waechst(ctx, pfosten, () => {
    for (const x of [-28, -9, 9, 26]) rechteck(ctx, x - 1.6, -36, 3.2, 30, FARBEN.holzDunkel);
  });

  stueck(ctx, dach, -26, () => {
    ctx.fillStyle = FARBEN.tusche;
    ctx.beginPath();
    ctx.moveTo(-44, -33);
    ctx.quadraticCurveTo(-24, -34, 0, -56);
    ctx.quadraticCurveTo(24, -34, 44, -33);
    ctx.quadraticCurveTo(30, -29.5, 24, -31);
    ctx.lineTo(-24, -31);
    ctx.quadraticCurveTo(-30, -29.5, -44, -33);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = FARBEN.notiz;
    ctx.fillRect(-24, -33.4, 48, 2.4);
    ellipse(ctx, 0, -57, 2, 2, FARBEN.tusche);
  });
}

const ZEICHNER: Record<ElementId, (ctx: CanvasRenderingContext2D, z: ElementZustand) => void> = {
  stein: zeichneStein,
  moos: zeichneMoos,
  steingruppe: zeichneSteingruppe,
  laterne: zeichneLaterne,
  ahorn: zeichneAhorn,
  bambusbrunnen: zeichneBambusbrunnen,
  bruecke: zeichneBruecke,
  teepavillon: zeichneTeepavillon,
};

export function zeichneElement(ctx: CanvasRenderingContext2D, id: ElementId, z: ElementZustand): void {
  ZEICHNER[id](ctx, z);
}

// ----------------------------------------------------------------- Szene

export interface Ausschnitt {
  /** Bildflaeche auf dem Bildschirm */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Mitte in Gartenkoordinaten; null = ganzer Garten */
  fokus: { x: number; y: number; zoom: number } | null;
}

export interface SzeneOptionen {
  gebaut: ReadonlySet<ElementId>;
  /** das Element, das gerade entsteht (steht dann nicht in `gebaut`) */
  bauend?: ElementId | null;
  /** Aufbau des entstehenden Elements 0..1 */
  aufbau?: number;
  /** Licht/Wasser des entstehenden Elements 0..1; fertige Elemente brennen immer */
  licht?: number;
  zeit: number;
  /** auch noch nicht gebaute Elemente als gestrichelte Umrisse zeigen */
  platzhalter?: boolean;
  /** Abdunkeln 0..1 (der Moment, in dem die Laterne angeht) */
  daemmerung?: number;
  /** sanfter Auftritt einzelner fertiger Elemente (id -> Aufbau 0..1) */
  frisch?: ReadonlyMap<ElementId, number>;
}

/** Sand mit geharkten Rillen, in Bildschirmkoordinaten. */
export function zeichneSand(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, schritt = 8): void {
  ctx.fillStyle = FARBEN.sand;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = FARBEN.linieDuenn;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let yy = y + schritt; yy < y + h; yy += schritt) {
    ctx.moveTo(x, Math.round(yy) + 0.5);
    ctx.lineTo(x + w, Math.round(yy) + 0.5);
  }
  ctx.stroke();
}

export function zeichneGarten(ctx: CanvasRenderingContext2D, a: Ausschnitt, o: SzeneOptionen): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(a.x, a.y, a.w, a.h);
  ctx.clip();

  const fit = Math.min(a.w / WELT_B, a.h / WELT_H);
  const zoom = a.fokus ? a.fokus.zoom : fit;
  const cx = a.fokus ? a.fokus.x : WELT_B / 2;
  const cy = a.fokus ? a.fokus.y : WELT_H / 2;

  zeichneSand(ctx, a.x, a.y, a.w, a.h, Math.max(5, 8 * Math.min(zoom, 1.4)));

  ctx.translate(a.x + a.w / 2, a.y + a.h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);

  const gebaut = o.gebaut;
  const dabei = (id: ElementId) => gebaut.has(id) || o.bauend === id;
  const bachAufbau = o.bauend === "bruecke" ? fenster(o.aufbau ?? 0, 0, 0.35) : gebaut.has("bruecke") ? 1 : 0;
  zeichneBach(ctx, o.zeit, bachAufbau);

  // Hinten zuerst: was weiter oben steht, wird von dem davor ueberdeckt.
  const reihe = [...ELEMENTE].sort((p, q) => ORT[p.id].y - ORT[q.id].y);
  for (const e of reihe) {
    const ort = ORT[e.id];
    if (!dabei(e.id)) {
      if (o.platzhalter) zeichnePlatzhalter(ctx, e.id);
      continue;
    }
    const baut = o.bauend === e.id;
    const frisch = o.frisch?.get(e.id);
    ctx.save();
    ctx.translate(ort.x, ort.y);
    const z: ElementZustand = baut
      ? { t: o.aufbau ?? 0, licht: o.licht ?? 0, zeit: o.zeit }
      : { t: frisch ?? 1, licht: 1, zeit: o.zeit };
    // Die Brueckenenden liegen etwas ueber dem Bach; sonst steht alles auf seinem Boden.
    zeichneElement(ctx, e.id, z);
    ctx.restore();
  }

  // Dammerung: der Garten wird dunkler, nur das Licht der Laterne bleibt hell.
  if (o.daemmerung && o.daemmerung > 0) {
    ctx.fillStyle = `rgba(36,34,46,${0.34 * klemme(o.daemmerung)})`;
    ctx.fillRect(-WELT_B, -WELT_H, WELT_B * 3, WELT_H * 3);
  }
  if (dabei("laterne")) {
    const ort = ORT.laterne;
    const baut = o.bauend === "laterne";
    ctx.save();
    ctx.translate(ort.x, ort.y);
    zeichneLaternenLicht(ctx, baut ? { t: o.aufbau ?? 0, licht: o.licht ?? 0, zeit: o.zeit } : { t: 1, licht: 1, zeit: o.zeit });
    ctx.restore();
  }
  ctx.restore();
}

function zeichnePlatzhalter(ctx: CanvasRenderingContext2D, id: ElementId): void {
  const e = ELEMENTE.find((x) => x.id === id)!;
  const ort = ORT[id];
  ctx.save();
  ctx.translate(ort.x, ort.y);
  ctx.strokeStyle = FARBEN.stein;
  ctx.globalAlpha = 0.65;
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, -8, id === "bruecke" ? 38 : 24, id === "bruecke" ? 11 : 12, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = FARBEN.notiz;
  ctx.font = `500 10px ${SCHRIFT.text}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const ab = e.art === "serie" ? `ab Tag ${e.ab}` : `ab ${e.ab} Rätseln`;
  ctx.fillText(e.name, 0, 16);
  ctx.fillText(ab, 0, 28);
  ctx.restore();
}
