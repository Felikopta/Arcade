/**
 * Ton fuer OpenTowerDefense, komplett per Web Audio erzeugt (keine Dateien).
 *
 * Grundton: leises Seeplaetschern (gefiltertes Rauschen, langsam schwankend).
 * Dazu kurze Klaenge fuer Schuss, Treffer, Quaken und einen tiefen Ton, wenn
 * die Laterne eine Flamme verliert. Startet erst nach der ersten Eingabe,
 * weil Browser vorher keinen Ton erlauben.
 */

import type { Ereignis } from "./simulation";

export class Ton {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private rauschen: AudioBuffer | null = null;
  private grund: GainNode | null = null;
  private zuletzt = new Map<string, number>();
  stumm = false;

  /** Nach einer Nutzereingabe aufrufen. */
  wecken(): void {
    if (typeof window === "undefined" || !("AudioContext" in window)) return;
    if (!this.ac) {
      try {
        this.ac = new AudioContext();
      } catch {
        return;
      }
      this.master = this.ac.createGain();
      this.master.gain.value = this.stumm ? 0 : 0.55;
      this.master.connect(this.ac.destination);
      this.rauschen = this.baueRauschen();
      this.startePlaetschern();
    }
    if (this.ac.state === "suspended") void this.ac.resume();
  }

  schalteStumm(): void {
    this.stumm = !this.stumm;
    if (this.master && this.ac) this.master.gain.setTargetAtTime(this.stumm ? 0 : 0.55, this.ac.currentTime, 0.05);
  }

  dispose(): void {
    void this.ac?.close();
    this.ac = null;
  }

  /** Ereignisse aus der Simulation abspielen (gleiche Klaenge kurz hintereinander werden gebuendelt). */
  spiele(ereignisse: readonly Ereignis[]): void {
    if (!this.ac || this.stumm) return;
    for (const e of ereignisse) {
      const jetzt = this.ac.currentTime;
      const mindest = e === "treffer" || e === "schuss_samen" ? 0.07 : 0.04;
      if (jetzt - (this.zuletzt.get(e) ?? -1) < mindest) continue;
      this.zuletzt.set(e, jetzt);
      switch (e) {
        case "schuss_lehm": this.wumms(); this.quak(0.12, 1.1); break;
        case "schuss_samen": this.pfft(); if (Math.random() < 0.3) this.quak(0.07, 1.35); break;
        case "treffer": this.tock(); break;
        case "prall": this.klirr(); break;
        case "tod": this.plopp(); break;
        case "flamme": this.flammeAus(); break;
        case "quak": for (let i = 0; i < 6; i++) this.quak(0.28, 0.8 + Math.random() * 0.5, i * 0.06); break;
        case "bau": this.klack(); break;
        case "ausbau": this.glitzer(); break;
        case "verkauf": this.klack(0.6); break;
        case "licht": this.klack(1.6); break;
        case "welle": this.horn(); break;
        case "wellenende": this.glitzer(); break;
        case "sieg": this.glitzer(); this.horn(1.5); break;
        case "niederlage": this.flammeAus(0.6); break;
        case "boss": this.horn(0.5); this.flammeAus(0.8); break;
      }
    }
  }

  // ----------------------------------------------------------- Bausteine

  private baueRauschen(): AudioBuffer {
    const ac = this.ac!;
    const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  private startePlaetschern(): void {
    const ac = this.ac!;
    const quelle = ac.createBufferSource();
    quelle.buffer = this.rauschen;
    quelle.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    this.grund = ac.createGain();
    this.grund.gain.value = 0.05;
    // langsame Wellen: LFO auf Lautstaerke und Filter
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.18;
    const lfoTiefe = ac.createGain();
    lfoTiefe.gain.value = 0.03;
    lfo.connect(lfoTiefe).connect(this.grund.gain);
    const lfo2 = ac.createOscillator();
    lfo2.frequency.value = 0.43;
    const lfo2Tiefe = ac.createGain();
    lfo2Tiefe.gain.value = 160;
    lfo2.connect(lfo2Tiefe).connect(filter.frequency);
    quelle.connect(filter).connect(this.grund).connect(this.master!);
    quelle.start();
    lfo.start();
    lfo2.start();
  }

  private huelle(g: GainNode, start: number, spitze: number, dauer: number, anstieg = 0.005): void {
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(spitze, start + anstieg);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dauer);
  }

  private ton(typ: OscillatorType, von: number, bis: number, dauer: number, laut: number, verzug = 0): void {
    const ac = this.ac!;
    const t = ac.currentTime + verzug;
    const o = ac.createOscillator();
    o.type = typ;
    o.frequency.setValueAtTime(von, t);
    o.frequency.exponentialRampToValueAtTime(bis, t + dauer);
    const g = ac.createGain();
    this.huelle(g, t, laut, dauer);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dauer + 0.05);
  }

  private rausch(dauer: number, laut: number, filterTyp: BiquadFilterType, frequenz: number, verzug = 0): void {
    const ac = this.ac!;
    const t = ac.currentTime + verzug;
    const q = ac.createBufferSource();
    q.buffer = this.rauschen;
    const f = ac.createBiquadFilter();
    f.type = filterTyp;
    f.frequency.value = frequenz;
    const g = ac.createGain();
    this.huelle(g, t, laut, dauer);
    q.connect(f).connect(g).connect(this.master!);
    q.start(t, Math.random());
    q.stop(t + dauer + 0.05);
  }

  /** Entenquaken: Saegezahn mit fallender Tonhoehe durch einen Formantfilter. */
  private quak(laut: number, hoehe = 1, verzug = 0): void {
    const ac = this.ac!;
    const t = ac.currentTime + verzug;
    const o = ac.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(520 * hoehe, t);
    o.frequency.exponentialRampToValueAtTime(330 * hoehe, t + 0.16);
    const f = ac.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 4;
    f.frequency.setValueAtTime(1400 * hoehe, t);
    f.frequency.exponentialRampToValueAtTime(900 * hoehe, t + 0.16);
    const g = ac.createGain();
    this.huelle(g, t, laut, 0.18, 0.01);
    o.connect(f).connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 0.25);
  }

  private wumms(): void {
    this.ton("sine", 180, 60, 0.18, 0.35);
    this.rausch(0.08, 0.12, "lowpass", 900);
  }

  private pfft(): void {
    this.rausch(0.06, 0.12, "highpass", 2500);
  }

  private tock(): void {
    this.ton("triangle", 340, 180, 0.07, 0.12);
  }

  private klirr(): void {
    this.ton("square", 1800, 1500, 0.05, 0.04);
  }

  private plopp(): void {
    this.ton("sine", 600, 1200, 0.09, 0.15);
    this.rausch(0.12, 0.05, "bandpass", 1800, 0.02);
  }

  private flammeAus(tiefe = 1): void {
    this.ton("sine", 110 * tiefe, 55 * tiefe, 0.9, 0.5);
    this.ton("triangle", 165 * tiefe, 82 * tiefe, 0.7, 0.15);
    this.rausch(0.4, 0.08, "lowpass", 500);
  }

  private klack(hoehe = 1): void {
    this.ton("square", 300 * hoehe, 120 * hoehe, 0.06, 0.07);
    this.rausch(0.05, 0.08, "bandpass", 1200 * hoehe);
  }

  private glitzer(): void {
    [880, 1175, 1480, 1760].forEach((f, i) => this.ton("sine", f, f * 1.01, 0.35, 0.08, i * 0.07));
  }

  private horn(hoehe = 1): void {
    this.ton("triangle", 220 * hoehe, 230 * hoehe, 0.6, 0.12);
    this.ton("triangle", 330 * hoehe, 335 * hoehe, 0.6, 0.08, 0.05);
  }
}
