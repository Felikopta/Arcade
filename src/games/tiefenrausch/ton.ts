/**
 * Ton fuer Tiefenrausch, komplett per Web Audio erzeugt (keine Dateien).
 *
 * Grundton: dumpfes Tiefenrauschen und ein leiser Akkord. Die Spannung kommt
 * vom Herzschlag: je naeher ein Anglerfisch, desto schneller und lauter, und
 * er kommt aus der Richtung des Fisches - lange bevor man ihn sieht.
 */

import type { Ereignis } from "./simulation";

const LAUT = 0.6;

export class Ton {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private rauschen: AudioBuffer | null = null;
  private naechsterSchlag = 0;
  private naechstesKnurren = 0;
  private naechsteBlase = 0;
  stumm = false;

  /** Nach einer Nutzereingabe aufrufen - vorher erlaubt der Browser keinen Ton. */
  wecken(): void {
    if (typeof window === "undefined" || !("AudioContext" in window)) return;
    if (!this.ac) {
      try {
        this.ac = new AudioContext();
      } catch {
        return;
      }
      this.master = this.ac.createGain();
      this.master.gain.value = this.stumm ? 0 : LAUT;
      this.master.connect(this.ac.destination);
      this.rauschen = this.ac.createBuffer(1, this.ac.sampleRate * 2, this.ac.sampleRate);
      const d = this.rauschen.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.starteTiefe();
    }
    if (this.ac.state === "suspended") void this.ac.resume();
  }

  schalteStumm(): void {
    this.stumm = !this.stumm;
    if (this.master && this.ac) this.master.gain.setTargetAtTime(this.stumm ? 0 : LAUT, this.ac.currentTime, 0.05);
  }

  dispose(): void {
    void this.ac?.close();
    this.ac = null;
  }

  spiele(ereignisse: readonly Ereignis[]): void {
    if (!this.ac) return;
    for (const e of ereignisse) {
      switch (e) {
        case "schatz": [784, 988, 1319].forEach((f, i) => this.ton("sine", f, f, 0.5, 0.1, i * 0.08)); break;
        case "akku": this.ton("triangle", 220, 660, 0.35, 0.14); this.ton("sine", 880, 880, 0.3, 0.07, 0.2); break;
        case "kegel": this.ton("square", 900, 300, 0.03, 0.05); break;
        case "leer": this.ton("sawtooth", 320, 40, 1.4, 0.1); break;
        case "witterung": this.ton("sine", 70, 46, 1.6, 0.3); this.rausch(1.2, 0.06, 260); break;
        case "geblendet": this.ton("sawtooth", 900, 240, 0.4, 0.06); this.ton("triangle", 1300, 500, 0.3, 0.06, 0.05); break;
        case "erwischt": this.ton("sawtooth", 130, 34, 0.9, 0.35); this.rausch(0.7, 0.4, 900); break;
        case "geschafft": [392, 523, 659, 784, 1047].forEach((f, i) => this.ton("sine", f, f, 1.1, 0.11, i * 0.13)); break;
      }
    }
  }

  /** Jeden Schritt: Herzschlag und Knurren nach Naehe des Fisches, Blasen beim Fahren. */
  stimmung(gefahr: { staerke: number; seite: number }, tempo: number): void {
    if (!this.ac) return;
    const jetzt = this.ac.currentTime;
    if (gefahr.staerke > 0.05 && jetzt >= this.naechsterSchlag) {
      const laut = 0.12 + gefahr.staerke * 0.5;
      this.ton("sine", 62, 40, 0.16, laut, 0, gefahr.seite * 0.8);
      this.ton("sine", 54, 36, 0.2, laut * 0.7, 0.19, gefahr.seite * 0.8);
      this.naechsterSchlag = jetzt + 1.5 - gefahr.staerke * 1.0;
    }
    if (gefahr.staerke > 0.45 && jetzt >= this.naechstesKnurren) {
      this.ton("sawtooth", 58 + Math.random() * 14, 38, 0.9, 0.05 + gefahr.staerke * 0.09, 0, gefahr.seite);
      this.rausch(0.8, 0.05 * gefahr.staerke, 420, gefahr.seite);
      this.naechstesKnurren = jetzt + 2 + Math.random() * 2.5;
    }
    if (tempo > 0.8 && jetzt >= this.naechsteBlase) {
      const f = 260 + Math.random() * 380;
      this.ton("sine", f, f * 1.9, 0.09, 0.025, 0, Math.random() - 0.5);
      this.naechsteBlase = jetzt + 0.25 + Math.random() * 0.8;
    }
  }

  // ----------------------------------------------------------- Bausteine

  private starteTiefe(): void {
    const ac = this.ac!;
    const quelle = ac.createBufferSource();
    quelle.buffer = this.rauschen;
    quelle.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 190;
    const g = ac.createGain();
    g.gain.value = 0.2;
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.09;
    const tiefe = ac.createGain();
    tiefe.gain.value = 0.08;
    lfo.connect(tiefe).connect(g.gain);
    quelle.connect(filter).connect(g).connect(this.master!);
    quelle.start();
    lfo.start();
    // Zwei leicht verstimmte Paare ergeben ein langsames Schweben.
    for (const [f, laut] of [[55, 0.05], [55.4, 0.05], [82.4, 0.025], [82.9, 0.025]] as const) {
      const o = ac.createOscillator();
      o.frequency.value = f;
      const og = ac.createGain();
      og.gain.value = laut;
      o.connect(og).connect(this.master!);
      o.start();
    }
  }

  private ausgang(start: number, laut: number, dauer: number, seite: number): GainNode {
    const ac = this.ac!;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, laut), start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dauer);
    const pan = ac.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, seite));
    g.connect(pan).connect(this.master!);
    return g;
  }

  private ton(typ: OscillatorType, von: number, bis: number, dauer: number, laut: number, verzug = 0, seite = 0): void {
    const ac = this.ac!;
    const t = ac.currentTime + verzug;
    const o = ac.createOscillator();
    o.type = typ;
    o.frequency.setValueAtTime(von, t);
    o.frequency.exponentialRampToValueAtTime(bis, t + dauer);
    o.connect(this.ausgang(t, laut, dauer, seite));
    o.start(t);
    o.stop(t + dauer + 0.05);
  }

  private rausch(dauer: number, laut: number, frequenz: number, seite = 0): void {
    const ac = this.ac!;
    const t = ac.currentTime;
    const q = ac.createBufferSource();
    q.buffer = this.rauschen;
    const f = ac.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = frequenz;
    q.connect(f).connect(this.ausgang(t, laut, dauer, seite));
    q.start(t, Math.random());
    q.stop(t + dauer + 0.05);
  }
}
