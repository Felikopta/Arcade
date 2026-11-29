/**
 * Seitwaerts mit Auto-Repeat (DAS/ARR), wie es sich bei Tetris gehoert:
 * Antippen = genau ein Feld. Gedrueckt halten = nach einer kurzen Pause
 * (DAS) rutscht der Stein im festen Takt (ARR) weiter.
 *
 * Werden beide Richtungen gehalten, gewinnt die zuletzt gedrueckte.
 */

export const DAS_MS = 167;
export const ARR_MS = 33;

export class Seitwaerts {
  private richtung = 0;
  private gehalten = 0;
  private warLinks = false;
  private warRechts = false;

  constructor(
    private readonly das = DAS_MS,
    private readonly arr = ARR_MS,
  ) {}

  /** Gibt zurueck, um wie viele Felder (und in welche Richtung) der Stein jetzt rutschen soll. */
  schritt(ms: number, links: boolean, rechts: boolean): number {
    const neuLinks = links && !this.warLinks;
    const neuRechts = rechts && !this.warRechts;
    this.warLinks = links;
    this.warRechts = rechts;

    let ziel = this.richtung;
    if (neuLinks) ziel = -1;
    else if (neuRechts) ziel = 1;
    else if (ziel === -1 && !links) ziel = rechts ? 1 : 0;
    else if (ziel === 1 && !rechts) ziel = links ? -1 : 0;

    if (ziel !== this.richtung) {
      // Richtungswechsel oder neu gedrueckt: sofort ein Feld, dann beginnt die DAS-Pause
      this.richtung = ziel;
      this.gehalten = 0;
      return ziel;
    }
    if (ziel === 0) return 0;

    const vorher = this.gehalten;
    this.gehalten += ms;
    const n = this.wiederholungen(this.gehalten) - this.wiederholungen(vorher);
    return n === 0 ? 0 : ziel * n;
  }

  zuruecksetzen(): void {
    this.richtung = 0;
    this.gehalten = 0;
    this.warLinks = false;
    this.warRechts = false;
  }

  /** Wie viele Auto-Repeat-Schritte nach t Millisekunden Halten faellig waren */
  private wiederholungen(t: number): number {
    return t < this.das ? 0 : 1 + Math.floor((t - this.das) / this.arr);
  }
}
