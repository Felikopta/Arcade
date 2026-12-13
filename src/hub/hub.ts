/**
 * Baut die Startseite im Aufbau "Steg": das neueste Spiel im Rampenlicht,
 * darunter ein Regal mit allen Spielen, dann Rangliste und Neuigkeiten
 * nebeneinander, Erfolge und Pflichtteil.
 * Alles als DOM, kein Framework - und nichts davon blockiert die Szene.
 */

import { GAMES, type GameEntry } from "./games";
import { getScore } from "../shell/save";
import { ACHIEVEMENTS, isUnlocked, playedGames, progress, unlock } from "../shell/achievements";
import { ranglisteAktiv } from "../shell/leaderboard";
import { ranglistePanel } from "./rangliste";
import { coverCanvas, paintCover } from "./covers";
import { NEWS, type NewsEntry } from "./news";

/**
 * Pflichtangabe. Fuer eine kleine private Website verlangt das oesterreichische
 * Mediengesetz (§ 25 Abs 5) Name und Wohnort des Medieninhabers - mehr nicht,
 * solange nichts verkauft und keine Werbung geschaltet wird.
 */
const IMPRESSUM = "Walter Huchl, Graz";

const zahl = (n: number) => n.toLocaleString("de-AT");

export function renderHub(root: HTMLElement): void {
  // Vor dem Aufbau, damit der Zaehler im Kopf diesen Erfolg schon mitzaehlt.
  unlock("arcade.first-visit");

  root.innerHTML = "";
  root.append(header(), games(), boardAndNews(), achievementPanel(), footer());

  // Die Cover brauchen ihre echte Groesse - also erst zeichnen, wenn sie im DOM haengen.
  requestAnimationFrame(() => paintCovers(root));
  void document.fonts?.ready.then(() => paintCovers(root));
  watchResize(root);
}

// ------------------------------------------------------------------- Kopf

function header(): HTMLElement {
  const el = document.createElement("header");
  el.className = "hub-header";
  el.innerHTML = `
    <h1>FELIX<span class="dot">·</span>ARCADE</h1>
    <a class="scroll-hint" href="#spiele"><span aria-hidden="true">↓</span> Zu den Spielen</a>
  `;
  return el;
}

// ----------------------------------------------------------------- Spiele

function games(): HTMLElement {
  const section = document.createElement("section");
  section.className = "games";
  section.id = "spiele";
  section.setAttribute("aria-label", "Spiele");

  const ready = GAMES.filter((g) => g.status === "ready");
  const later = GAMES.filter((g) => g.status !== "ready");
  const newest = ready[ready.length - 1];
  const upcoming = later.find((g) => g.status === "next") ?? later[0];

  if (newest) section.append(spotlight(newest));
  if (upcoming) section.append(teaser(upcoming));
  section.append(shelf(ready), soonChips(later));
  return section;
}

/** Das neueste fertige Spiel, gross. */
function spotlight(game: GameEntry): HTMLElement {
  const el = document.createElement("a");
  el.className = "spot glass";
  el.href = `#${game.id}`;
  el.setAttribute("aria-label", `${game.title} spielen`);
  el.style.setProperty("--accent", game.accent);

  const art = document.createElement("div");
  art.className = "spot-art";
  art.append(coverCanvas(game));

  const score = getScore(game.id);
  const body = document.createElement("div");
  body.className = "spot-body";
  body.innerHTML = `
    <span class="eyebrow">Neu · ${game.week} · ${game.dates}</span>
    <h2 class="spot-title${game.title.length > 12 ? " spot-title--lang" : ""}">${game.title}${betaSchild(game)}</h2>
    <p class="spot-tagline">${game.tagline}</p>
    <div class="spot-meta">
      <span>Dein Rekord <b class="num">${score > 0 ? zahl(score) : "noch keiner"}</b></span>
      <span>Technik <b>${game.tech}</b></span>
    </div>
    <span class="play" aria-hidden="true">▶ Jetzt spielen</span>
  `;

  el.append(art, body);
  return el;
}

/** Was als Naechstes kommt, als schmale Leiste. */
function teaser(game: GameEntry): HTMLElement {
  const el = document.createElement("div");
  el.className = "teaser glass";
  el.style.setProperty("--accent", game.accent);
  el.innerHTML = `
    <span class="pill">als Nächstes</span>
    <span class="teaser-text"><b>${game.title}</b> · ${game.tagline}</span>
    <span class="teaser-when">${game.week} · ${game.dates}</span>
  `;
  if (game.teaser) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "watch";
    btn.innerHTML = `<span aria-hidden="true">▶</span> Teaser ansehen`;
    btn.addEventListener("click", () => openTeaser(game));
    el.querySelector(".teaser-text")!.after(btn);
  }
  return el;
}

/** Spielt den Teaser eines kommenden Spiels in einem Dialog ueber dem Hub ab. */
function openTeaser(game: GameEntry): void {
  const src = `${import.meta.env.BASE_URL}teaser/${game.teaser}`;
  const dialog = document.createElement("dialog");
  dialog.className = "teaser-dialog";
  dialog.style.setProperty("--accent", game.accent);
  dialog.setAttribute("aria-label", `Teaser: ${game.title}`);
  dialog.innerHTML = `
    <div class="teaser-frame glass">
      <video controls autoplay playsinline preload="auto" poster="${src}.jpg">
        <source src="${src}.mp4" type="video/mp4" />
      </video>
      <div class="teaser-caption">
        <span class="eyebrow">Teaser · ${game.week}</span>
        <b>${game.title}</b>
        <button type="button" class="teaser-close" aria-label="Schließen">✕</button>
      </div>
    </div>
  `;

  const video = dialog.querySelector("video")!;
  dialog.querySelector(".teaser-close")!.addEventListener("click", () => dialog.close());
  // Klick auf den abgedunkelten Rand schliesst ebenfalls.
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    video.pause();
    dialog.remove();
  });

  document.body.append(dialog);
  dialog.showModal();
  void video.play().catch(() => {
    /* Autoplay mit Ton blockiert: dann startet man eben selbst. */
  });
}

/** Alle fertigen Spiele, neueste zuerst, zum Durchwischen. */
function shelf(ready: GameEntry[]): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "shelf-wrap";
  wrap.innerHTML = `
    <div class="sec-head">
      <h2 class="sec-title">Alle Spiele</h2>
      <span class="sec-sub">${ready.length} spielbar</span>
    </div>
  `;

  const row = document.createElement("div");
  row.className = "shelf";
  const played = new Set(playedGames());
  for (const game of [...ready].reverse()) row.append(tile(game, played.has(game.id)));
  wrap.append(row);
  return wrap;
}

function tile(game: GameEntry, wasPlayed: boolean): HTMLElement {
  const el = document.createElement("a");
  el.className = "tile glass";
  el.href = `#${game.id}`;
  el.setAttribute("aria-label", `${game.title} spielen`);
  el.style.setProperty("--accent", game.accent);

  const art = document.createElement("div");
  art.className = "tile-art";
  art.append(coverCanvas(game));

  const score = getScore(game.id);
  const body = document.createElement("div");
  body.className = "tile-body";
  body.innerHTML = `
    <span class="eyebrow">${game.week}${wasPlayed ? ' <span class="tile-played" title="schon gespielt">✓</span>' : ""}</span>
    <h3 class="tile-title">${game.title}${betaSchild(game)}</h3>
    <p class="tile-tagline">${game.tagline}</p>
    <span class="tile-score"><span>Rekord</span><b class="num">${score > 0 ? zahl(score) : "–"}</b></span>
  `;

  el.append(art, body);
  return el;
}

/** Was noch kommt: klein, gestrichelt, mit Woche. */
function soonChips(later: GameEntry[]): HTMLElement {
  const el = document.createElement("ul");
  el.className = "soon";
  el.setAttribute("aria-label", "Kommt noch");
  el.innerHTML = later
    .map(
      (g) =>
        `<li class="chip" style="--accent:${g.accent}"><i aria-hidden="true"></i>${g.title} <em>${g.week}</em></li>`,
    )
    .join("");
  return el;
}

// ------------------------------------------------- Rangliste + Neuigkeiten

function boardAndNews(): HTMLElement {
  const el = document.createElement("div");
  // Ohne eingetragenes Supabase-Projekt gibt es keine Rangliste, sonst stuende dort nur ein Fehler.
  const withBoard = ranglisteAktiv();
  el.className = withBoard ? "two" : "two is-single";
  if (withBoard) el.append(ranglistePanel());
  el.append(newsPanel());
  return el;
}

const TAG_COLOR: Record<NewsEntry["tag"], string> = {
  "Neues Spiel": "var(--sun)",
  Werkstatt: "var(--moss)",
  Rangliste: "var(--sun)",
};

const MONAT = ["Jän", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

function newsPanel(): HTMLElement {
  const el = document.createElement("section");
  el.className = "news glass";
  el.id = "neuigkeiten";
  el.setAttribute("aria-label", "Neuigkeiten");

  const items = NEWS.slice(0, 4)
    .map((n) => {
      const [, m, d] = n.date.split("-");
      const color = (n.game && GAMES.find((g) => g.id === n.game)?.accent) || TAG_COLOR[n.tag];
      return `
        <li style="--tag:${color}">
          <time datetime="${n.date}"><b>${Number(d)}</b>${MONAT[Number(m) - 1] ?? ""}</time>
          <div>
            <span class="news-tag">${n.tag}</span>
            <h3>${n.title}</h3>
            <p>${n.text}</p>
          </div>
        </li>`;
    })
    .join("");

  el.innerHTML = `
    <div class="sec-head"><h2 class="sec-title">Neuigkeiten</h2></div>
    <ol class="news-list">${items}</ol>
  `;
  return el;
}

// ------------------------------------------------------------------ Cover

function paintCovers(root: HTMLElement): void {
  root.querySelectorAll<HTMLCanvasElement>("canvas.cover").forEach((canvas) => {
    const game = GAMES.find((g) => g.id === canvas.dataset.game);
    if (game) paintCover(canvas, game);
  });
}

let resizeRoot: HTMLElement | null = null;
let resizeTimer = 0;

/** Ein einziger Listener, egal wie oft der Hub neu gebaut wird. */
function watchResize(root: HTMLElement): void {
  if (resizeRoot === null) {
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => resizeRoot && paintCovers(resizeRoot), 150);
    });
  }
  resizeRoot = root;
}

// ------------------------------------------------------------------ Erfolge

function achievementPanel(): HTMLElement {
  const { done, total } = progress();

  const el = document.createElement("section");
  el.className = "panel";
  el.innerHTML = `
    <details${done > 0 ? "" : ""}>
      <summary>
        <span class="panel-title">Erfolge</span>
        <span class="panel-count">${done} / ${total}</span>
      </summary>
      <ul class="achievements">
        ${ACHIEVEMENTS.map(achievementRow).join("")}
      </ul>
    </details>
  `;
  return el;
}

function achievementRow(a: (typeof ACHIEVEMENTS)[number]): string {
  const got = isUnlocked(a.id);
  const hidden = a.secret && !got;
  return `
    <li class="achievement${got ? " is-unlocked" : ""}">
      <span class="achievement-mark">${got ? "★" : hidden ? "?" : "☆"}</span>
      <span>
        <strong>${hidden ? "Geheimer Erfolg" : a.title}</strong>
        <em>${hidden ? "Finde ihn selbst." : a.hint}</em>
      </span>
    </li>
  `;
}

// ------------------------------------------------------------- Pflichtteil

function footer(): HTMLElement {
  const el = document.createElement("footer");
  el.className = "hub-footer";
  el.innerHTML = `
    <span>Impressum: ${IMPRESSUM} · Private Hobbyseite, keine Werbung, kein Verkauf.</span>
    <span>${
      ranglisteAktiv()
        ? "Keine Cookies, kein Tracking. Spielstände bleiben in deinem Browser, außer du trägst dich selbst in die Rangliste ein (Name und Punkte, gespeichert bei Supabase in der EU)."
        : "Keine Cookies, kein Tracking. Spielstände bleiben in deinem Browser."
    }</span>
  `;
  return el;
}

// -------------------------------------------------------------------- Toast

let toastTimer = 0;

export function toast(achievement: { title: string; hint: string }): void {
  let el = document.querySelector<HTMLElement>(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }

  el.innerHTML = `
    <span class="toast-mark">★</span>
    <span><strong>${achievement.title}</strong><em>${achievement.hint}</em></span>
  `;

  // Neustart der Animation erzwingen, falls der naechste Erfolg sofort kommt.
  el.classList.remove("is-visible");
  void el.offsetWidth;
  el.classList.add("is-visible");

  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el?.classList.remove("is-visible"), 4200);
}

/** Kleines "Beta"-Schild hinter dem Titel fuer Spiele, die noch nicht fertig sind. */
export function betaSchild(game: GameEntry): string {
  return game.beta ? ' <span class="beta" title="Spielbar, aber noch nicht fertig">Beta</span>' : "";
}
