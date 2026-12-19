/** Kleine Zeichenhelfer fuer die Oberflaeche: Text, runde Flaechen, Symbole. */

import { FARBEN, SCHRIFT } from "./farben";

export type Ausrichtung = "left" | "center" | "right";

export function runde(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function fuelleRunde(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, farbe: string): void {
  runde(ctx, x, y, w, h, r);
  ctx.fillStyle = farbe;
  ctx.fill();
}

export interface TextStil {
  groesse: number;
  gewicht?: number;
  titel?: boolean;
  farbe?: string;
  ausrichtung?: Ausrichtung;
  grundlinie?: CanvasTextBaseline;
  /** Abstand zwischen Buchstaben in px (Grossbuchstaben-Beschriftungen) */
  abstand?: number;
  alpha?: number;
}

export function schrift(s: TextStil): string {
  return `${s.gewicht ?? 400} ${s.groesse}px ${s.titel ? SCHRIFT.titel : SCHRIFT.text}`;
}

export function text(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, s: TextStil): void {
  ctx.font = schrift(s);
  ctx.fillStyle = s.farbe ?? FARBEN.tusche;
  ctx.textAlign = s.ausrichtung ?? "left";
  ctx.textBaseline = s.grundlinie ?? "alphabetic";
  const alt = ctx.globalAlpha;
  if (s.alpha !== undefined) ctx.globalAlpha = alt * s.alpha;
  if (s.abstand) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${s.abstand}px`;
  ctx.fillText(t, x, y);
  if (s.abstand) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
  ctx.globalAlpha = alt;
}

export function breite(ctx: CanvasRenderingContext2D, t: string, s: TextStil): number {
  ctx.font = schrift(s);
  return ctx.measureText(t).width + (s.abstand ?? 0) * t.length;
}

/** Bricht Text an Wortgrenzen um, so dass jede Zeile in maxB passt. */
export function umbruch(ctx: CanvasRenderingContext2D, t: string, maxB: number, s: TextStil): string[] {
  ctx.font = schrift(s);
  const zeilen: string[] = [];
  let aktuell = "";
  for (const wort of t.split(" ")) {
    const probe = aktuell ? `${aktuell} ${wort}` : wort;
    if (aktuell && ctx.measureText(probe).width > maxB) {
      zeilen.push(aktuell);
      aktuell = wort;
    } else {
      aktuell = probe;
    }
  }
  if (aktuell) zeilen.push(aktuell);
  return zeilen;
}

/** Grosse Zahl "m:ss" */
export function zeitText(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Symbole als SVG-Pfade in einem 24x24-Kasten

const SYMBOL_PFAD = {
  harke: "M12 2v13M5 15h14M6 15v5M9 15v5M12 15v5M15 15v5M18 15v5",
  stift: "M4 20h4L19 9l-4-4L4 16z",
  radierer: "M20 20H9L4 15l9-9 7 7-7 7",
  haken: "M5 12.5l4.5 4.5L19 7.5",
  blatt: "M12 21c-5-3-8-7-8-12 4 0 7 1 8 4 1-3 4-4 8-4 0 5-3 9-8 12z",
  wiederholen: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
} as const;

export type Symbol = keyof typeof SYMBOL_PFAD;

const pfadCache = new Map<Symbol, Path2D>();

export function symbol(ctx: CanvasRenderingContext2D, name: Symbol, x: number, y: number, groesse: number, farbe: string, strich = 1.8): void {
  let pfad = pfadCache.get(name);
  if (!pfad) {
    pfad = new Path2D(SYMBOL_PFAD[name]);
    pfadCache.set(name, pfad);
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(groesse / 24, groesse / 24);
  ctx.strokeStyle = farbe;
  ctx.lineWidth = strich * (24 / groesse) * (groesse / 24) * 1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(pfad);
  ctx.restore();
}
