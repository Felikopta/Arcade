/**
 * Die Rangliste auf der Startseite (neben den Neuigkeiten): Top 10 pro Spiel und ein Knopf,
 * der den lokalen Bestwert unter dem eigenen Namen eintraegt.
 */

import { byId } from "./games";
import { getScore } from "../shell/save";
import {
  FEHLERTEXT,
  RANGLISTEN_SPIELE,
  besteEintraege,
  eintragen,
  formatWert,
  identitaetsSpeicher,
  meineIdentitaet,
  nameGueltig,
  type Eintrag,
} from "../shell/leaderboard";
import { nameGesperrt, zufallsname } from "../shell/namen";

const speicher = identitaetsSpeicher();

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Lokaler Bestwert. Spiele im iframe (EconomySim) fuehren ihren eigenen Spielstand -
 * daraus lesen wir direkt, falls die Arcade ihn seit dem letzten Spielen noch nicht kennt.
 */
function bestwert(id: string): number {
  return Math.max(getScore(id), byId(id)?.readScore?.() ?? 0);
}

export function ranglistePanel(): HTMLElement {
  const el = document.createElement("section");
  el.className = "rangliste glass";
  el.id = "rangliste";
  el.setAttribute("aria-label", "Rangliste");

  let spiel: string = RANGLISTEN_SPIELE[0];

  el.innerHTML = `
    <div class="sec-head">
      <h2 class="sec-title">Rangliste</h2>
      <span class="sec-sub">weltweit</span>
    </div>
    <div class="rl-tabs" role="tablist">
      ${RANGLISTEN_SPIELE.map(
        (id) => `<button type="button" role="tab" data-spiel="${id}">${escape(byId(id)?.title ?? id)}</button>`,
      ).join("")}
    </div>
    <ol class="rl-liste" aria-live="polite"><li class="rl-leer">Lädt, sobald du hier bist …</li></ol>
    <form class="rl-form">
      <span class="rl-mein"></span>
      <span class="rl-namenfeld">
        <input class="rl-name" name="name" maxlength="16" autocomplete="nickname" placeholder="Dein Name" aria-label="Dein Name" />
        <button type="button" class="rl-wuerfel" title="Zufälliger Name" aria-label="Zufälligen Namen würfeln">🎲</button>
      </span>
      <button type="submit" class="rl-senden">Eintragen</button>
      <span class="rl-meldung" role="status"></span>
    </form>
  `;

  const liste = el.querySelector<HTMLOListElement>(".rl-liste")!;
  const form = el.querySelector<HTMLFormElement>(".rl-form")!;
  const mein = el.querySelector<HTMLElement>(".rl-mein")!;
  const nameFeld = el.querySelector<HTMLInputElement>(".rl-name")!;
  const namenBox = el.querySelector<HTMLElement>(".rl-namenfeld")!;
  const wuerfel = el.querySelector<HTMLButtonElement>(".rl-wuerfel")!;
  const senden = el.querySelector<HTMLButtonElement>(".rl-senden")!;
  const meldung = el.querySelector<HTMLElement>(".rl-meldung")!;

  function zeigeListe(eintraege: Eintrag[] | null) {
    const ich = speicher.load().name.toLowerCase();
    if (eintraege === null) {
      liste.innerHTML = `<li class="rl-leer">${FEHLERTEXT.netz}</li>`;
    } else if (eintraege.length === 0) {
      liste.innerHTML = `<li class="rl-leer">Noch niemand eingetragen. Sei die Nummer 1.</li>`;
    } else {
      liste.innerHTML = eintraege
        .map(
          (e, i) => `
          <li class="${e.name.toLowerCase() === ich ? "is-ich" : ""}">
            <span class="rl-platz">${i + 1}</span>
            <span class="rl-spieler">${escape(e.name)}</span>
            <span class="rl-punkte">${formatWert(spiel, e.score)}</span>
          </li>`,
        )
        .join("");
    }
  }

  function zeigeFormular() {
    const ich = speicher.load();
    const best = bestwert(spiel);
    namenBox.hidden = ich.name !== "";
    if (best <= 0) {
      mein.textContent = "Spiel erst eine Runde, dann kannst du deinen Bestwert eintragen.";
      senden.disabled = true;
    } else {
      mein.textContent = ich.name
        ? `Dein Bestwert: ${formatWert(spiel, best)} als ${ich.name}`
        : `Dein Bestwert: ${formatWert(spiel, best)}`;
      senden.disabled = false;
    }
  }

  async function lade() {
    el.querySelectorAll<HTMLButtonElement>(".rl-tabs button").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.spiel === spiel));
    });
    meldung.textContent = "";
    zeigeFormular();
    liste.innerHTML = `<li class="rl-leer">Lädt …</li>`;
    const gewaehlt = spiel;
    const eintraege = await besteEintraege(gewaehlt);
    if (gewaehlt === spiel) zeigeListe(eintraege);
  }

  el.querySelector(".rl-tabs")!.addEventListener("click", (ev) => {
    const id = (ev.target as HTMLElement).closest<HTMLButtonElement>("button")?.dataset.spiel;
    if (id && id !== spiel) {
      spiel = id;
      void lade();
    }
  });

  zeigeFormular();

  // Erst laden, wenn die Rangliste ins Bild scrollt - wer nur kurz auf den See schaut,
  // fragt den Server gar nicht erst.
  if ("IntersectionObserver" in window) {
    const beobachter = new IntersectionObserver((treffer) => {
      if (treffer.some((t) => t.isIntersecting)) {
        beobachter.disconnect();
        void lade();
      }
    }, { rootMargin: "200px" });
    beobachter.observe(el);
  } else {
    void lade();
  }

  wuerfel.addEventListener("click", () => {
    let name = zufallsname();
    // Nicht zweimal hintereinander denselben.
    if (name === nameFeld.value) name = zufallsname();
    nameFeld.value = name;
    meldung.textContent = "";
    wuerfel.classList.remove("is-rollt");
    void wuerfel.offsetWidth; // Animation neu starten
    wuerfel.classList.add("is-rollt");
  });

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const ich = meineIdentitaet(speicher);
    const name = ich.name || nameFeld.value.trim();
    if (!nameGueltig(name)) {
      meldung.textContent = FEHLERTEXT.name ?? "";
      nameFeld.focus();
      return;
    }
    if (nameGesperrt(name)) {
      meldung.textContent = FEHLERTEXT.name_gesperrt ?? "";
      nameFeld.focus();
      return;
    }

    senden.disabled = true;
    meldung.textContent = "Wird eingetragen …";
    const antwort = await eintragen(spiel, bestwert(spiel), { ...ich, name });
    senden.disabled = false;

    if (antwort.ok) {
      // Erst jetzt gehoert der Name sicher uns.
      if (!ich.name) speicher.save({ ...ich, name });
      meldung.textContent = antwort.gebremst
        ? `Eingetragen mit ${formatWert(spiel, antwort.bestwert)}, Platz ${antwort.rang}. ` +
          "Große Sprünge schaltet die Rangliste nach und nach frei (höchstens ×10 pro Stunde). Trag später einfach nochmal ein."
        : `Eingetragen. Du bist auf Platz ${antwort.rang}.`;
      zeigeFormular();
      zeigeListe(await besteEintraege(spiel));
    } else {
      meldung.textContent = FEHLERTEXT[antwort.fehler] ?? FEHLERTEXT.netz ?? "";
    }
  });

  return el;
}
