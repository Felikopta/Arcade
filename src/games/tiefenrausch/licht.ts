/** Der Scheinwerfer: wie hell ist es wo, und was kostet das. */

export interface Kegel {
  /** halber Oeffnungswinkel in Radiant */
  halb: number;
  /** so weit reicht das Licht, in Zellen */
  reichweite: number;
  /** Akkuverbrauch pro Sekunde (1 = voller Akku) */
  verbrauch: number;
}

const GRAD = Math.PI / 180;

export const BREIT: Kegel = { halb: 36 * GRAD, reichweite: 6.5, verbrauch: 1 / 45 };
export const SCHMAL: Kegel = { halb: 14 * GRAD, reichweite: 10, verbrauch: 1 / 90 };

/** Zwischen schmal (0) und breit (1), fuer den weichen Uebergang beim Umschalten. */
export function mischeKegel(t: number): Kegel {
  const m = (a: number, b: number) => a + (b - a) * t;
  return {
    halb: m(SCHMAL.halb, BREIT.halb),
    reichweite: m(SCHMAL.reichweite, BREIT.reichweite),
    verbrauch: m(SCHMAL.verbrauch, BREIT.verbrauch),
  };
}

/**
 * Helligkeit 0..1 = Akku x Abstand x Winkel zur Lampenmitte.
 * Die drei Faktoren sind unabhaengig - das nutzt der Renderer fuer seine Tabellen.
 */
export function lightAt(dist: number, angle: number, battery: number, kegel: Kegel = BREIT): number {
  if (battery <= 0 || dist >= kegel.reichweite) return 0;
  // Erst das letzte Drittel des Akkus macht die Lampe sichtbar schwaecher.
  const akku = Math.sqrt(Math.min(1, battery / 0.3));
  const d = dist / kegel.reichweite;
  const abstand = (1 - d * d) ** 2;
  // In der Mitte gleichmaessig hell, zum Rand weich auslaufend.
  const w = Math.min(1, Math.max(0, (kegel.halb - Math.abs(angle)) / (kegel.halb * 0.6)));
  return akku * abstand * w * w * (3 - 2 * w);
}
