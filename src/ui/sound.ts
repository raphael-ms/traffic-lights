/** Sound effects synthesized with Web Audio, so the game ships with no audio files. */
export type Sfx = 'build' | 'demolish' | 'warn' | 'good' | 'stage' | 'click';

const MUTE_KEY = 'traffic-lights:muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export class Sound {
  muted = readMuted();
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private humGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastPlayed = new Map<Sfx, number>();

  constructor() {
    // Browsers only allow audio after a user gesture, so start on the first one.
    const unlock = () => {
      this.ensure();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      /* private mode: keep the setting for this session only */
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }

  play(name: Sfx): void {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    // Don't stack the same sound when many events land in one frame.
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < 0.06) return;
    this.lastPlayed.set(name, now);
    switch (name) {
      case 'click':
        this.tone(880, now, 0.05, 'triangle', 0.15);
        break;
      case 'build':
        this.tone(520, now, 0.08, 'triangle', 0.3);
        this.tone(780, now + 0.06, 0.1, 'triangle', 0.25);
        break;
      case 'demolish':
        this.burst(now, 0.25, 900, 0.4);
        this.tone(140, now, 0.2, 'sine', 0.3, 70);
        break;
      case 'warn':
        this.tone(180, now, 0.12, 'square', 0.12);
        this.tone(150, now + 0.13, 0.16, 'square', 0.12);
        break;
      case 'good':
        this.tone(660, now, 0.12, 'sine', 0.25);
        this.tone(990, now + 0.09, 0.2, 'sine', 0.22);
        break;
      case 'stage':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, now + i * 0.11, 0.3, 'triangle', 0.28));
        break;
    }
  }

  /** Soft road noise that grows with the number of vehicles on screen. */
  setTraffic(vehicles: number): void {
    if (!this.ctx || !this.humGain) return;
    const level = Math.min(0.12, Math.sqrt(vehicles) * 0.006);
    this.humGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.8);
  }

  /** Hiss of rain, 0 (dry) to 1 (heavy). */
  setRain(intensity: number): void {
    if (!this.ctx || !this.rainGain) return;
    this.rainGain.gain.setTargetAtTime(intensity * 0.08, this.ctx.currentTime, 0.5);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    // Two seconds of white noise, reused for bursts and the traffic hum.
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const hum = ctx.createBufferSource();
    hum.buffer = this.noise;
    hum.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    hum.connect(lp).connect(this.humGain).connect(this.master);
    hum.start();
    const rain = ctx.createBufferSource();
    rain.buffer = this.noise;
    rain.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(hp).connect(this.rainGain).connect(this.master);
    rain.start(0, 0.7);
    return ctx;
  }

  private tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, slideTo?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(this.master!);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  private burst(at: number, dur: number, cutoff: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, at);
    f.frequency.exponentialRampToValueAtTime(120, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(at, Math.random());
    src.stop(at + dur);
  }
}
