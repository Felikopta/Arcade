/**
 * Coverbilder fuer die Spiele auf der Startseite. Kein Bild wird geladen:
 * jedes Cover ist eine kleine Canvas-Zeichnung in der Akzentfarbe des Spiels,
 * passend zum gezeichneten See dahinter.
 */

import type { GameEntry } from "./games";

type Art = (ctx: CanvasRenderingContext2D, w: number, h: number, accent: string) => void;

/** Farbe aufhellen (f > 0) oder abdunkeln (f < 0), f zwischen -1 und 1. */
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const target = f < 0 ? 0 : 255;
  const p = Math.abs(f);
  const mix = (c: number) => Math.round((target - c) * p + c);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/** Fester Samen: ein Cover sieht bei jedem Besuch gleich aus. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function centered(ctx: CanvasRenderingContext2D, draw: () => void) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  draw();
  ctx.restore();
}

const ART: Record<string, Art> = {
  cookieclicker(ctx, w, h, a) {
    const r = Math.min(w, h) * 0.34;
    const cx = w * 0.55;
    const cy = h * 0.46;
    ctx.fillStyle = a;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade(a, 0.25);
    ctx.beginPath();
    ctx.arc(cx - r * 0.15, cy - r * 0.15, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
    const rand = seeded(4);
    ctx.fillStyle = "#4a2a17";
    for (let i = 0; i < 9; i++) {
      const an = rand() * Math.PI * 2;
      const d = rand() * r * 0.75;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(an) * d, cy + Math.sin(an) * d, r * 0.09, r * 0.07, an, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,240,210,.8)";
    ctx.font = `600 ${r * 0.28}px Inter, sans-serif`;
    ctx.fillText("+1", w * 0.2, h * 0.3);
    ctx.fillText("+1", w * 0.82, h * 0.22);
    ctx.fillText("+12", w * 0.78, h * 0.78);
  },

  breakout(ctx, w, h, a) {
    const cols = 8;
    const bw = w / cols;
    const bh = h * 0.055;
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < cols; x++) {
        if ((x * 7 + y * 3) % 11 === 0) continue;
        ctx.fillStyle = shade(a, -0.1 + y * 0.12);
        box(ctx, x * bw + 2, h * 0.12 + y * (bh + 3), bw - 4, bh, 3);
      }
    }
    ctx.strokeStyle = "rgba(255,255,255,.18)";
    ctx.setLineDash([3, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.86);
    ctx.lineTo(w * 0.22, h * 0.58);
    ctx.lineTo(w * 0.6, h * 0.44);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#f1ece2";
    ctx.beginPath();
    ctx.arc(w * 0.6, h * 0.44, Math.max(4, w * 0.022), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = a;
    box(ctx, w * 0.38, h * 0.88, w * 0.24, h * 0.035, 6);
  },

  marketsim(ctx, w, h, a) {
    const rand = seeded(7);
    const pts: [number, number][] = [];
    let v = h * 0.78;
    for (let i = 0; i <= 24; i++) {
      v -= (rand() - 0.32) * h * 0.06;
      v = Math.max(h * 0.15, Math.min(h * 0.85, v));
      pts.push([(w * i) / 24, v]);
    }
    ctx.strokeStyle = "rgba(255,255,255,.06)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (h * i) / 5);
      ctx.lineTo(w, (h * i) / 5);
      ctx.stroke();
    }
    const fill = ctx.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, shade(a, 0.1));
    fill.addColorStop(1, "rgba(0,0,0,0)");
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(w, h);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = shade(a, 0.45);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#e9b36a";
    ctx.font = `700 ${h * 0.16}px Fraunces, serif`;
    ctx.fillText("$", w * 0.1, h * 0.3);
  },

  tetris(ctx, w, h, a) {
    const s = Math.min(w / 10, h / 12);
    const ox = (w - s * 10) / 2;
    const oy = h - s * 11.5;
    const colors = [a, "#e9b36a", "#68a183", "#c75f55", "#b05f8a", "#d98b3f", "#7d6aa8"];
    const grid = [
      "          ",
      "          ",
      "    00    ",
      "    00    ",
      "          ",
      "          ",
      "1        2",
      "11   3  22",
      "61 3334 42",
      "6655544 44",
      "66 5114 4 ",
    ];
    grid.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        if (ch === " ") return;
        ctx.fillStyle = colors[Number(ch)] ?? a;
        box(ctx, ox + x * s + 1, oy + y * s + 1, s - 2, s - 2, s * 0.15);
        ctx.fillStyle = "rgba(255,255,255,.18)";
        ctx.fillRect(ox + x * s + 3, oy + y * s + 3, s - 6, s * 0.18);
      });
    });
  },

  towerdefense(ctx, w, h, a) {
    const s = Math.min(w, h) / 7;
    const ox = (w - s * 7) / 2 + s / 2;
    const oy = (h - s * 7) / 2 + s / 2;
    const rows = ["→→→↘↓↓↓", "↗→→→↘↓↓", "↑↑↗→→↓↓", "↑↑↑ ↘↓↓", "↑↑↖  ↓↓", "↑↖←←←↙↓", "↖←←←←←◎"];
    centered(ctx, () => {
      ctx.font = `${s * 0.42}px Inter, sans-serif`;
      rows.forEach((row, y) => {
        [...row].forEach((ch, x) => {
          const px = ox + x * s;
          const py = oy + y * s;
          if (ch === " ") {
            ctx.fillStyle = shade(a, -0.25);
            box(ctx, px - s * 0.42, py - s * 0.42, s * 0.84, s * 0.84, 6);
            ctx.fillStyle = "#e9b36a";
            ctx.beginPath();
            ctx.arc(px, py, s * 0.17, 0, Math.PI * 2);
            ctx.fill();
            return;
          }
          ctx.globalAlpha = ch === "◎" ? 1 : 0.55;
          ctx.fillStyle = ch === "◎" ? "#e9b36a" : shade(a, 0.35);
          ctx.fillText(ch, px, py);
          ctx.globalAlpha = 1;
        });
      });
    });
  },

  minesweeper(ctx, w, h, a) {
    // Wabenwerk: Minesweeper auf Bienenwaben, flache Sechsecke in versetzten Spalten.
    const cols = 7;
    const rows = 5;
    const r = Math.min(w / (cols * 1.5 + 0.5), h / ((rows + 0.5) * Math.sqrt(3))) * 0.98;
    const hh = (Math.sqrt(3) / 2) * r;
    const ox = (w - (cols * 1.5 + 0.5) * r) / 2 + r;
    const oy = (h - (rows + 0.5) * 2 * hh) / 2 + hh;
    // " " zu, "." offen leer, Ziffer offen, "F" Fahne
    const grid = [" 1.1 F ", "F1.12 1", "11..1F1", ". 1.111", ". F1.. "];
    const numberColor: Record<string, string> = { "1": "#8a5a12", "2": "#b0462f" };
    const hex = (cx: number, cy: number, rr: number) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI / 3) * k;
        ctx.lineTo(cx + rr * Math.cos(ang), cy + rr * Math.sin(ang));
      }
      ctx.closePath();
      ctx.fill();
    };
    centered(ctx, () => {
      ctx.font = `700 ${r * 0.8}px Inter, sans-serif`;
      for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
          const ch = grid[y]?.[x] ?? " ";
          const cx = ox + x * 1.5 * r;
          const cy = oy + y * 2 * hh + (x % 2) * hh;
          const closed = ch === " " || ch === "F";
          ctx.fillStyle = closed ? a : "#f6e3b4";
          hex(cx, cy, r * 0.9);
          if (closed) {
            ctx.fillStyle = shade(a, 0.22);
            hex(cx - r * 0.06, cy - r * 0.08, r * 0.62);
          }
          if (ch === "F") {
            ctx.fillStyle = "#5a3410";
            ctx.fillText("⚑", cx, cy);
          } else if (ch !== " " && ch !== ".") {
            ctx.fillStyle = numberColor[ch] ?? "#5a3410";
            ctx.fillText(ch, cx, cy + r * 0.04);
          }
        }
      }
    });
  },

  sudoku(ctx, w, h, a) {
    // Steingarten: 9x9 auf geharktem Kies, vorgegebene Ziffern als flache Steine.
    const size = Math.min(w, h) * 0.78;
    const ox = (w - size) / 2;
    const oy = (h - size) / 2;
    const c = size / 9;
    ctx.strokeStyle = shade(a, 0.45);
    ctx.lineWidth = 1;
    for (let i = 1; i < 27; i++) {
      ctx.beginPath();
      ctx.moveTo(ox, oy + (size * i) / 27);
      ctx.lineTo(ox + size, oy + (size * i) / 27);
      ctx.stroke();
    }
    for (let i = 0; i <= 9; i++) {
      ctx.strokeStyle = i % 3 === 0 ? shade(a, -0.35) : shade(a, 0.15);
      ctx.lineWidth = i % 3 === 0 ? 2.5 : 1;
      ctx.beginPath();
      ctx.moveTo(ox + c * i, oy);
      ctx.lineTo(ox + c * i, oy + size);
      ctx.moveTo(ox, oy + c * i);
      ctx.lineTo(ox + size, oy + c * i);
      ctx.stroke();
    }
    const rand = seeded(51);
    centered(ctx, () => {
      ctx.font = `700 ${c * 0.5}px Inter, sans-serif`;
      for (let i = 0; i < 81; i++) {
        if (rand() < 0.62) continue;
        const x = ox + ((i % 9) + 0.5) * c;
        const y = oy + (Math.floor(i / 9) + 0.5) * c;
        ctx.fillStyle = "#9a958c";
        ctx.beginPath();
        ctx.ellipse(x, y, c * 0.38, c * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f1ece2";
        ctx.fillText(String(1 + Math.floor(rand() * 9)), x, y + 1);
      }
    });
    ctx.fillStyle = "#c8472f";
    ctx.beginPath();
    ctx.arc(ox + size * 0.9, oy + size * 0.08, c * 0.22, 0, Math.PI * 2);
    ctx.fill();
  },

  verlet(ctx, w, h, a) {
    for (let k = 0; k < 3; k++) {
      const x0 = w * (0.15 + k * 0.1);
      const x1 = w * (0.85 - k * 0.05);
      const sag = h * (0.35 + k * 0.12);
      const pts: [number, number][] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        pts.push([x0 + (x1 - x0) * t, h * 0.14 + Math.sin(t * Math.PI) * sag]);
      }
      ctx.strokeStyle = k === 1 ? a : shade(a, -0.3 + k * 0.2);
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.fillStyle = "#f1ece2";
      pts.forEach(([x, y], i) => {
        if (i % 2) return;
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.fillStyle = "#e9b36a";
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.78, h * 0.07, 0, Math.PI * 2);
    ctx.fill();
  },

  raycaster(ctx, w, h, a) {
    const cols = 48;
    for (let i = 0; i < cols; i++) {
      const t = i / cols;
      const d = 0.35 + Math.abs(Math.sin(t * 3.2 + 0.4)) * 0.9 + (t > 0.45 && t < 0.55 ? 1.6 : 0);
      const wall = (h * 0.75) / d;
      ctx.fillStyle = shade(a, -0.65 + Math.min(0.7, (1 / d) * 0.6));
      ctx.fillRect(t * w, (h - wall) / 2, w / cols + 1, wall);
    }
    ctx.fillStyle = "rgba(0,0,0,.25)";
    ctx.fillRect(0, h * 0.62, w, h);
  },

  rts(ctx, w, h, a) {
    const size = Math.min(w, h) * 0.74;
    const ox = (w - size) / 2;
    const oy = (h - size) / 2;
    const b = size / 3;
    ctx.strokeStyle = shade(a, 0.3);
    ctx.lineWidth = 3;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(ox + b * i, oy);
      ctx.lineTo(ox + b * i, oy + size);
      ctx.moveTo(ox, oy + b * i);
      ctx.lineTo(ox + size, oy + b * i);
      ctx.stroke();
    }
    const rand = seeded(9);
    centered(ctx, () => {
      ctx.font = `700 ${b / 4}px Inter, sans-serif`;
      for (let board = 0; board < 9; board++) {
        for (let c = 0; c < 9; c++) {
          const v = rand();
          if (v < 0.55) continue;
          ctx.fillStyle = v > 0.78 ? "#e9b36a" : "#9cc3ea";
          const x = ox + (board % 3) * b + ((c % 3) + 0.5) * (b / 3);
          const y = oy + Math.floor(board / 3) * b + (Math.floor(c / 3) + 0.5) * (b / 3);
          ctx.fillText(v > 0.78 ? "×" : "○", x, y);
        }
      }
    });
  },
};

/** Zeichnet das Cover in seine aktuelle CSS-Groesse (scharf auf Retina). */
export function paintCover(canvas: HTMLCanvasElement, game: GameEntry): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  canvas.width = w * dpr;
  canvas.height = h * dpr;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const ground = ctx.createLinearGradient(0, 0, w, h);
  ground.addColorStop(0, shade(game.accent, -0.62));
  ground.addColorStop(1, "#0d1626");
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.3, h * 0.2, 0, w * 0.3, h * 0.2, Math.max(w, h));
  glow.addColorStop(0, shade(game.accent, -0.2));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;

  ART[game.id]?.(ctx, w, h, game.accent);
}

/** Ein leeres Cover-Canvas; gezeichnet wird es mit paintCovers, sobald es im DOM haengt. */
export function coverCanvas(game: GameEntry): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "cover";
  canvas.dataset.game = game.id;
  canvas.setAttribute("aria-hidden", "true");
  return canvas;
}
