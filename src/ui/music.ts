import { Sound } from './sound';

const MUSIC_KEY = 'traffic-lights:music';

export type Mood = 'day' | 'night' | 'rain' | 'event';

/** Chord progressions as MIDI notes, four bars each, one per mood. */
const PROGRESSIONS: Record<Mood, number[][]> = {
  // Cmaj7 · Am7 · Fmaj7 · G6: bright and easy.
  day: [
    [48, 55, 59, 64],
    [45, 52, 55, 60],
    [41, 48, 52, 57],
    [43, 50, 52, 59],
  ],
  // Am9 · Fmaj7 · Dm9 · Em7: slower and softer.
  night: [
    [45, 52, 59, 60],
    [41, 48, 52, 57],
    [38, 45, 52, 53],
    [40, 47, 50, 55],
  ],
  // Dm7 · Bbmaj7 · Gm7 · A7sus: a little grey.
  rain: [
    [38, 45, 48, 53],
    [46, 53, 57, 62],
    [43, 50, 53, 58],
    [45, 52, 55, 62],
  ],
  // F · G · Em · Am: lifts for a crowd event.
  event: [
    [41, 48, 53, 57],
    [43, 50, 55, 59],
    [40, 47, 52, 55],
    [45, 52, 57, 60],
  ],
};

const TEMPO: Record<Mood, number> = { day: 88, night: 70, rain: 76, event: 100 };

/** Chord for a bar in a mood: notes are MIDI numbers. */
export function chordAt(bar: number, mood: Mood): number[] {
  const p = PROGRESSIONS[mood];
  return p[((bar % p.length) + p.length) % p.length];
}

/** Which mood fits the city right now. Events win, then rain, then the hour. */
export function moodFor(night: number, rain: number, event: boolean): Mood {
  if (event) return 'event';
  if (rain > 0.45) return 'rain';
  return night > 0.55 ? 'night' : 'day';
}

export function midiToHz(m: number): number {
  return 440 * 2 ** ((m - 69) / 12);
}

/**
 * Generative lo-fi soundtrack: a warm pad, a plucked arpeggio and a soft
 * beat, scheduled a little ahead with Web Audio. The mood follows the time
 * of day, the weather and crowd events, changing on the next bar.
 */
export class Music {
  enabled = readEnabled();
  private gain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private ctx: AudioContext | null = null;
  private nextBeat = 0;
  private beat = 0;
  private mood: Mood = 'day';
  private wanted: Mood = 'day';
  private timer: number | null = null;
  private noise: AudioBuffer | null = null;
  /** Pauses the beat (not the pad) while the game is paused. */
  paused = false;

  constructor(private sound: Sound) {}

  setEnabled(on: boolean): void {
    this.enabled = on;
    try {
      localStorage.setItem(MUSIC_KEY, on ? '1' : '0');
    } catch {
      /* keep for this session */
    }
    if (this.gain && this.ctx) this.gain.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.6);
    if (on) this.start();
  }

  setMood(m: Mood): void {
    this.wanted = m;
  }

  /** Start once audio is unlocked; safe to call repeatedly. */
  start(): void {
    if (this.timer !== null || !this.enabled || !this.sound.unlocked) return;
    const o = this.sound.output();
    if (!o) return;
    const ctx = o.ctx;
    this.ctx = ctx;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 2200;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.gain.setTargetAtTime(0.32, ctx.currentTime, 2);
    this.filter.connect(this.gain).connect(o.out);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.nextBeat = ctx.currentTime + 0.2;
    this.timer = window.setInterval(() => this.schedule(), 90);
  }

  private schedule(): void {
    const ctx = this.ctx!;
    if (!this.enabled) return;
    while (this.nextBeat < ctx.currentTime + 0.35) {
      const step = this.beat % 16;
      // Mood changes land on the downbeat of a new phrase.
      if (step === 0 && this.beat % 64 === 0) this.mood = this.wanted;
      else if (step === 0 && this.wanted === 'event' && this.mood !== 'event') this.mood = 'event';
      this.playStep(this.nextBeat, this.beat);
      const spb = 60 / TEMPO[this.mood];
      this.nextBeat += spb / 4;
      this.beat++;
    }
    // Night and rain sound duller.
    const cutoff = this.mood === 'night' ? 1100 : this.mood === 'rain' ? 1400 : this.mood === 'event' ? 3200 : 2200;
    this.filter!.frequency.setTargetAtTime(cutoff, ctx.currentTime, 1.5);
  }

  private playStep(at: number, beat: number): void {
    const step = beat % 16;
    const bar = Math.floor(beat / 16);
    const chord = chordAt(bar, this.mood);
    const spb = 60 / TEMPO[this.mood];
    if (step === 0) this.pad(chord, at, spb * 4);
    if (step === 0) this.bass(chord[0] - 12, at, spb * 1.8);
    if (step === 8 && this.mood !== 'night') this.bass(chord[0] - 12, at, spb * 1.2);
    // Arpeggio: sparse at night, busier for events.
    const pattern = this.mood === 'event' ? [0, 2, 4, 6, 8, 10, 12, 14] : this.mood === 'night' ? [0, 6, 10] : [0, 3, 6, 10, 12];
    if (pattern.includes(step)) {
      const idx = (bar * 3 + pattern.indexOf(step)) % chord.length;
      const octave = step >= 8 ? 12 : 24;
      this.pluck(chord[idx] + octave, at, this.mood === 'night' ? 0.05 : 0.07);
    }
    if (this.paused) return;
    // A soft lo-fi beat: kick on 1 and 3, snare-ish noise on 2 and 4, hats.
    if (this.mood !== 'night' || step % 8 === 0) {
      if (step === 0 || step === 8 || (this.mood === 'event' && step === 10)) this.kick(at);
      if (step === 4 || step === 12) this.snare(at);
    }
    if (step % 2 === 0 && this.mood !== 'night') this.hat(at, step % 4 === 2 ? 0.05 : 0.025);
  }

  private voice(type: OscillatorType, freq: number, at: number, dur: number, vol: number, attack = 0.01): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(this.filter!);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  private pad(chord: number[], at: number, dur: number): void {
    for (const n of chord) {
      const f = midiToHz(n + 12);
      // Two slightly detuned voices make the pad shimmer.
      this.voice('triangle', f * 0.997, at, dur * 1.05, 0.035, dur * 0.25);
      this.voice('sine', f * 1.003, at, dur * 1.05, 0.03, dur * 0.3);
    }
  }

  private bass(n: number, at: number, dur: number): void {
    this.voice('sine', midiToHz(n), at, dur, 0.16, 0.02);
  }

  private pluck(n: number, at: number, vol: number): void {
    this.voice('triangle', midiToHz(n), at, 0.45, vol, 0.005);
  }

  private kick(at: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(120, at);
    osc.frequency.exponentialRampToValueAtTime(45, at + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
    osc.connect(g).connect(this.gain!);
    osc.start(at);
    osc.stop(at + 0.3);
  }

  private noiseHit(at: number, dur: number, type: BiquadFilterType, freq: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(this.gain!);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.02);
  }

  private snare(at: number): void {
    this.noiseHit(at, 0.16, 'bandpass', 1800, 0.12);
  }

  private hat(at: number, vol: number): void {
    this.noiseHit(at, 0.04, 'highpass', 7000, vol);
  }
}

function readEnabled(): boolean {
  try {
    return localStorage.getItem(MUSIC_KEY) !== '0';
  } catch {
    return true;
  }
}
