/**
 * Die Rangliste auf der Startseite (neben den Neuigkeiten): Top 10 pro Spiel, ein Knopf,
 * der den lokalen Bestwert unter dem eigenen Namen eintraegt, und darunter das Feld zum
 * Umbenennen und Loeschen der eigenen Eintraege.
 */

import { byId } from "./games";
import { getScore } from "../shell/save";
import {
  FEHLERTEXT,
  RANGLISTEN_SPIELE,
  besteEintraege,
  eintragen,
  entfernen,
  formatWert,
  identitaetsSpeicher,
  meineIdentitaet,
  nameGueltig,
  umbenennen,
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
    <details class="rl-verwalten" hidden>
      <summary>Name ändern oder Einträge löschen</summary>
      <form class="rl-umbenennen">
        <span class="rl-namenfeld">
          <input class="rl-name rl-neuname" name="neu" maxlength="16" autocomplete="off" placeholder="Neuer Name" aria-label="Neuer Name" />
          <button type="button" class="rl-wuerfel" title="Zufälliger Name" aria-label="Zufälligen Namen würfeln">🎲</button>
        </span>
        <button type="submit">Umbenennen</button>
      </form>
      <div class="rl-loeschen">
        <button type="button" class="rl-entfernen"></button>
        <button type="button" class="rl-alles">Alle Einträge löschen</button>
      </div>
      <span class="rl-meldung rl-vmeldung" role="status"></span>
    </details>
  `;

  const liste = el.querySelector<HTMLOListElement>(".rl-liste")!;
  const form = el.querySelector<HTMLFormElement>(".rl-form")!;
  const mein = el.querySelector<HTMLElement>(".rl-mein")!;
  const nameFeld = el.querySelector<HTMLInputElement>(".rl-name")!;
  const namenBox = el.querySelector<HTMLElement>(".rl-namenfeld")!;
  const wuerfel = form.querySelector<HTMLButtonElement>(".rl-wuerfel")!;
  const senden = el.querySelector<HTMLButtonElement>(".rl-senden")!;
  const meldung = form.querySelector<HTMLElement>(".rl-meldung")!;
  const verwalten = el.querySelector<HTMLDetailsElement>(".rl-verwalten")!;
  const umbenennenForm = el.querySelector<HTMLFormElement>(".rl-umbenennen")!;
  const neuFeld = el.querySelector<HTMLInputElement>(".rl-neuname")!;
  const neuWuerfel = umbenennenForm.querySelector<HTMLButtonElement>(".rl-wuerfel")!;
  const entfernenKnopf = el.querySelector<HTMLButtonElement>(".rl-entfernen")!;
  const allesKnopf = el.querySelector<HTMLButtonElement>(".rl-alles")!;
  const vmeldung = el.querySelector<HTMLElement>(".rl-vmeldung")!;

  // Loeschen braucht zwei Klicks: der erste fragt nach, der zweite (binnen 5 s) loescht.
  const fragen = new Map<HTMLButtonElement, { text: string; uhr: number }>();
  function zuruecksetzen(knopf: HTMLButtonElement) {
    const f = fragen.get(knopf);
    if (!f) return;
    window.clearTimeout(f.uhr);
    knopf.textContent = f.text;
    knopf.classList.remove("is-fragt");
    fragen.delete(knopf);
  }
  function bestaetigt(knopf: HTMLButtonElement): boolean {
    if (fragen.has(knopf)) {
      zuruecksetzen(knopf);
      return true;
    }
    fragen.set(knopf, { text: knopf.textContent ?? "", uhr: window.setTimeout(() => zuruecksetzen(knopf), 5000) });
    knopf.textContent = "Wirklich? Nochmal klicken";
    knopf.classList.add("is-fragt");
    return false;
  }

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
    verwalten.hidden = ich.name === "";
    entfernenKnopf.textContent = `Eintrag in ${byId(spiel)?.title ?? spiel} löschen`;
    zuruecksetzen(entfernenKnopf);
    zuruecksetzen(allesKnopf);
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

  function wuerfeln(knopf: HTMLButtonElement, feld: HTMLInputElement, info: HTMLElement) {
    let name = zufallsname();
    // Nicht zweimal hintereinander denselben.
    if (name === feld.value) name = zufallsname();
    feld.value = name;
    info.textContent = "";
    knopf.classList.remove("is-rollt");
    void knopf.offsetWidth; // Animation neu starten
    knopf.classList.add("is-rollt");
  }
  wuerfel.addEventListener("click", () => wuerfeln(wuerfel, nameFeld, meldung));
  neuWuerfel.addEventListener("click", () => wuerfeln(neuWuerfel, neuFeld, vmeldung));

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

  umbenennenForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const ich = meineIdentitaet(speicher);
    const neu = neuFeld.value.trim();
    if (!nameGueltig(neu)) {
      vmeldung.textContent = FEHLERTEXT.name ?? "";
      neuFeld.focus();
      return;
    }
    if (nameGesperrt(neu)) {
      vmeldung.textContent = FEHLERTEXT.name_gesperrt ?? "";
      neuFeld.focus();
      return;
    }
    vmeldung.textContent = "Wird umbenannt …";
    const antwort = await umbenennen(ich, neu);
    // Steht der alte Name gar nicht auf dem Server (z. B. alles geloescht), reicht es lokal.
    if (antwort.ok || antwort.fehler === "unbekannt") {
      speicher.save({ ...ich, name: antwort.ok && antwort.name ? antwort.name : neu });
      neuFeld.value = "";
      vmeldung.textContent = `Du heißt jetzt ${neu}.`;
      zeigeFormular();
      zeigeListe(await besteEintraege(spiel));
    } else {
      vmeldung.textContent = FEHLERTEXT[antwort.fehler] ?? FEHLERTEXT.netz ?? "";
    }
  });

  async function loeschen(gameId: string | null) {
    const ich = meineIdentitaet(speicher);
    vmeldung.textContent = "Wird gelöscht …";
    const antwort = await entfernen(ich, gameId);
    if (!antwort.ok && antwort.fehler !== "unbekannt") {
      vmeldung.textContent = FEHLERTEXT[antwort.fehler] ?? FEHLERTEXT.netz ?? "";
      return;
    }
    if (gameId === null) {
      // Name ist auf dem Server wieder frei - hier auch vergessen.
      speicher.save({ ...ich, name: "" });
      vmeldung.textContent = "";
      meldung.textContent = "Alle Einträge und dein Name sind gelöscht.";
      verwalten.open = false;
    } else {
      vmeldung.textContent = antwort.ok && antwort.geloescht
        ? "Gelöscht. Dein Bestwert bleibt hier gespeichert, du kannst ihn jederzeit wieder eintragen."
        : "In diesem Spiel stand nichts von dir.";
    }
    zeigeFormular();
    zeigeListe(await besteEintraege(spiel));
  }

  entfernenKnopf.addEventListener("click", () => {
    if (bestaetigt(entfernenKnopf)) void loeschen(spiel);
  });
  allesKnopf.addEventListener("click", () => {
    if (bestaetigt(allesKnopf)) void loeschen(null);
  });

  return el;
}
