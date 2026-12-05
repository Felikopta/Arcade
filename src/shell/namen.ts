/**
 * Namen fuer die Rangliste: gesperrte Woerter und Zufallsnamen.
 *
 * Die Sperrliste gilt auf dem Server (supabase/rangliste.sql, Tabelle
 * gesperrte_woerter). Hier steht dieselbe Liste noch einmal, damit der Spieler
 * sofort sieht, dass ein Name nicht geht, und damit kein Zufallsname je gesperrt
 * ist. Ein Test prueft, dass beide Listen zusammenpassen.
 */

// ------------------------------------------------------------ Sperrliste

/**
 * Woerter, die nirgends im Namen vorkommen duerfen ("xFickx" faellt auch durch).
 * Kleinbuchstaben, Umlaute als ae/oe/ue/ss. Nur Woerter, die kaum in harmlosen
 * Namen stecken: "arsch" steckt in "Barsch", "wank" in "Schwank", "cock" in
 * "Peacock" und "fuehrer" in "Bergfuehrer", deshalb stehen sie unten bei GANZ.
 */
export const GESPERRT_TEIL: readonly string[] = [
  // Beleidigungen und Vulgaeres, Deutsch
  "fick", "fotze", "hure", "wichs", "wixer", "schlampe", "schwuchtel", "spast", "missgeburt",
  "arschloch", "arschgeige", "arschkriech", "kacke", "scheiss", "pisser", "nutte", "pimmel",
  "titten", "muschi", "vergewalt", "kinderporn", "paedo", "porno", "behindert", "bastard",
  "drecksau", "dreckssau", "votze", "wixx", "hurens",
  // Hass und NS
  "nazi", "hitler", "siegheil", "heilhitler", "holocaust", "auschwitz", "nsdap",
  "judensau", "kanake", "kanacke", "zigeuner", "neger", "nigger", "nigga", "kuklux",
  // Beleidigungen und Vulgaeres, Englisch
  "fuck", "phuck", "shit", "bitch", "biatch", "cunt", "whore", "slut", "faggot", "retard",
  "pussy", "penis", "vagina", "dildo", "wanker", "twat", "asshole", "dickhead", "jizz",
  "motherf", "killyourself", "sexy", "porn", "boobs", "cocksuck",
  // Wer so heisst, wirkt wie ein Verantwortlicher
  "admin", "moderator",
];

/** Woerter, die nur als ganzer Name gesperrt sind (auch mit Ziffern dahinter: "ass69"). */
export const GESPERRT_GANZ: readonly string[] = [
  "arsch", "mongo", "spasti", "schwanz", "sau", "opfer", "fuehrer", "kz", "ss", "hh", "kkk",
  "ass", "anal", "anus", "sex", "tits", "cum", "dick", "cock", "wank", "fag", "rape", "rapist", "kys", "nig",
  "mod", "support", "system", "official", "offiziell", "root", "owner", "team",
];

/** Gleiche Buchstaben hintereinander zusammenziehen: "fiiiick" wird "fick". */
export function verdichte(s: string): string {
  return s.replace(/(.)\1+/g, "$1");
}

const LEET: Record<string, string> = { "0": "o", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g" };

/**
 * Die Schreibweisen, gegen die die Sperrliste geprueft wird: Kleinbuchstaben,
 * Umlaute ausgeschrieben, Leetspeak zurueck (die 1 einmal als i, einmal als l),
 * Unterstriche und uebrige Ziffern weg, jeweils auch mit zusammengezogenen Buchstaben.
 * Muss zu name_formen() in supabase/rangliste.sql passen.
 */
export function nameFormen(name: string): string[] {
  const s = name
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
  const ohne = (eins: string) =>
    s.replace(/[0-9_]/g, (c) => (c === "1" ? eins : LEET[c] ?? ""));
  const i = ohne("i");
  const l = ohne("l");
  return [i, l, verdichte(i), verdichte(l)];
}

/** true, wenn der Name ein gesperrtes Wort enthaelt bzw. ist. */
export function nameGesperrt(name: string): boolean {
  const formen = nameFormen(name);
  const passt = (w: string, f: string, ganz: boolean) =>
    [w, verdichte(w)].some((z) => (ganz ? f === z : f.includes(z)));
  if (GESPERRT_TEIL.some((w) => formen.some((f) => passt(w, f, false)))) return true;
  const ganzFormen = [...formen, ...nameFormen(name.replace(/[0-9_]+$/, ""))];
  return GESPERRT_GANZ.some((w) => ganzFormen.some((f) => passt(w, f, true)));
}

// ------------------------------------------------------------ Zufallsnamen

type Geschlecht = "m" | "f" | "n";

/** Eigenschaft ohne Endung: "flink" wird "Flinker Fuchs", "Flinke Ente", "Flinkes Reh". */
export const EIGENSCHAFTEN: readonly string[] = [
  "flink", "mutig", "schlau", "wild", "sanft", "keck", "frech", "flauschig", "tapfer", "munter",
  "fröhlich", "listig", "stolz", "leis", "heiter", "wach", "kühn", "klug", "flott", "emsig",
  "eifrig", "lustig", "neugierig", "verträumt", "sonnig", "glücklich", "golden", "silbern", "bunt",
  "rund", "klein", "groß", "schnell", "still", "zahm", "treu", "weis", "hell", "warm", "kuschelig",
  "zottelig", "pfiffig", "wendig", "fleißig", "quirlig", "gemütlich", "rasant", "frostig", "eisig",
  "mächtig", "mild", "zart", "leuchtend", "funkelnd", "tanzend", "träumend", "singend", "lachend",
  "hüpfend", "flitzend", "summend", "gähnend", "schlummernd", "glänzend", "nebelgrau", "himmelblau",
  "rosig", "samtig", "wuschelig", "putzig", "drollig", "edelmütig", "furchtlos", "gewitzt", "rüstig",
  "verspielt", "geduldig", "freundlich", "fidel", "prächtig",
];

/** Tiere mit Geschlecht, damit die Endung der Eigenschaft stimmt. */
export const TIERE: readonly (readonly [string, Geschlecht])[] = [
  ["Fuchs", "m"], ["Dachs", "m"], ["Otter", "m"], ["Biber", "m"], ["Igel", "m"], ["Hase", "m"],
  ["Luchs", "m"], ["Wolf", "m"], ["Bär", "m"], ["Elch", "m"], ["Specht", "m"], ["Rabe", "m"],
  ["Kauz", "m"], ["Uhu", "m"], ["Falke", "m"], ["Adler", "m"], ["Hirsch", "m"], ["Frosch", "m"],
  ["Molch", "m"], ["Wal", "m"], ["Hai", "m"], ["Delfin", "m"], ["Pinguin", "m"], ["Panda", "m"],
  ["Koala", "m"], ["Tiger", "m"], ["Löwe", "m"], ["Puma", "m"], ["Gecko", "m"], ["Kolibri", "m"],
  ["Papagei", "m"], ["Tukan", "m"], ["Storch", "m"], ["Reiher", "m"], ["Schwan", "m"], ["Erpel", "m"],
  ["Hamster", "m"], ["Waschbär", "m"], ["Maulwurf", "m"], ["Seehund", "m"], ["Steinbock", "m"],
  ["Marder", "m"], ["Lemming", "m"], ["Yak", "m"], ["Lachs", "m"], ["Barsch", "m"], ["Spatz", "m"],
  ["Fink", "m"], ["Kranich", "m"], ["Drache", "m"], ["Greif", "m"], ["Kobold", "m"],
  ["Lama", "n"], ["Alpaka", "n"], ["Reh", "n"], ["Pony", "n"], ["Wiesel", "n"], ["Faultier", "n"],
  ["Huhn", "n"], ["Küken", "n"], ["Schaf", "n"], ["Zebra", "n"], ["Kamel", "n"], ["Nashorn", "n"],
  ["Krokodil", "n"], ["Seepferd", "n"], ["Murmeltier", "n"], ["Glühwürmchen", "n"], ["Einhorn", "n"],
  ["Ente", "f"], ["Gans", "f"], ["Eule", "f"], ["Meise", "f"], ["Amsel", "f"], ["Lerche", "f"],
  ["Möwe", "f"], ["Taube", "f"], ["Katze", "f"], ["Maus", "f"], ["Robbe", "f"], ["Qualle", "f"],
  ["Krabbe", "f"], ["Schnecke", "f"], ["Hummel", "f"], ["Biene", "f"], ["Libelle", "f"],
  ["Raupe", "f"], ["Kröte", "f"], ["Unke", "f"], ["Echse", "f"], ["Giraffe", "f"], ["Gazelle", "f"],
  ["Ziege", "f"], ["Forelle", "f"], ["Laterne", "f"], ["Motte", "f"], ["Elster", "f"], ["Lemure", "f"],
];

const ENDUNG: Record<Geschlecht, string> = { m: "er", f: "e", n: "es" };
const MAX_LAENGE = 16;

function gross(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let alleNamen: string[] | null = null;

/** Alle vorgefertigten Namen, die in 16 Zeichen passen ("FlinkerFuchs", "MutigeEnte", ...). */
export function zufallsnamenListe(): readonly string[] {
  if (alleNamen) return alleNamen;
  const namen: string[] = [];
  for (const e of EIGENSCHAFTEN) {
    for (const [tier, g] of TIERE) {
      const name = gross(e) + ENDUNG[g] + tier;
      if (name.length <= MAX_LAENGE && !nameGesperrt(name)) namen.push(name);
    }
  }
  alleNamen = namen;
  return namen;
}

/**
 * Ein zufaelliger freundlicher Name. Manchmal mit Zahl dahinter, damit es
 * genug freie Namen gibt (ein Name gehoert dem, der ihn zuerst eintraegt).
 */
export function zufallsname(zufall: () => number = Math.random): string {
  const namen = zufallsnamenListe();
  const name = namen[Math.floor(zufall() * namen.length)] ?? "FlinkerFuchs";
  if (name.length <= MAX_LAENGE - 2 && zufall() < 0.5) {
    return name + String(10 + Math.floor(zufall() * 90));
  }
  return name;
}
