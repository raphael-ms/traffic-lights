/** Sound effects synthesized with Web Audio, so the game ships with no audio files. */
export type Sfx = 'build' | 'demolish' | 'warn' | 'good' | 'stage' | 'click' | 'rank' | 'signal' | 'roundabout' | 'stop' | 'avenue';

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
  private crowdGain: GainNode | null = null;
  private nightGain: GainNode | null = null;
  private lastPlayed = new Map<Sfx, number>();
  private sirenGain: GainNode | null = null;
  private sirenPan: StereoPannerNode | null = null;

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
      case 'signal':
        // A pedestrian-crossing style double beep.
        this.tone(1250, now, 0.07, 'square', 0.09);
        this.tone(1250, now + 0.12, 0.07, 'square', 0.09);
        this.tone(520, now, 0.1, 'triangle', 0.2);
        break;
      case 'roundabout':
        // A swirl that rises and falls.
        this.tone(330, now, 0.35, 'triangle', 0.22, 660);
        this.tone(660, now + 0.18, 0.25, 'sine', 0.15, 440);
        break;
      case 'stop':
        // A bus bell: two bright dings.
        this.tone(1568, now, 0.35, 'sine', 0.18);
        this.tone(2093, now, 0.3, 'sine', 0.08);
        this.tone(1568, now + 0.2, 0.4, 'sine', 0.16);
        break;
      case 'avenue':
        this.tone(330, now, 0.1, 'triangle', 0.3);
        this.tone(495, now + 0.07, 0.12, 'triangle', 0.28);
        this.tone(660, now + 0.14, 0.14, 'triangle', 0.22);
        break;
      case 'rank':
        // A bright fanfare: rising fifths with a shimmering top note.
        [392, 523, 659, 784].forEach((f, i) => this.tone(f, now + i * 0.08, 0.22, 'triangle', 0.22));
        this.tone(1568, now + 0.34, 0.6, 'sine', 0.12);
        this.tone(1175, now + 0.34, 0.6, 'sine', 0.1);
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

  /**
   * A horn from a stuck vehicle. `pan` is -1 (left) to 1 (right), `vol` 0..1
   * for distance; buses get a deeper, longer horn. Some drivers honk twice.
   */
  honk(kind: 'car' | 'bus', pan: number, vol: number, double = false): void {
    const ctx = this.ensure();
    if (!ctx || this.muted || vol <= 0.01) return;
    const now = ctx.currentTime;
    const out = ctx.createStereoPanner();
    out.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(this.master!);
    // Two detuned notes a third apart make the classic horn chord.
    const base = kind === 'bus' ? 220 + Math.random() * 30 : 370 + Math.random() * 90;
    const len = kind === 'bus' ? 0.45 : 0.16 + Math.random() * 0.12;
    const times = double ? [now, now + len + 0.08] : [now];
    for (const at of times) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = kind === 'bus' ? 1400 : 2400;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.16 * vol, at + 0.015);
      g.gain.setValueAtTime(0.16 * vol, at + len - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      lp.connect(g).connect(out);
      for (const f of [base, base * 1.26]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        osc.connect(lp);
        osc.start(at);
        osc.stop(at + len + 0.02);
      }
    }
  }

  /** A crowd roar that rises and fades, for the start of an event. */
  cheer(): void {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(500, now);
    bp.frequency.linearRampToValueAtTime(1100, now + 0.6);
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.35, now + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
    src.connect(bp).connect(g).connect(this.master!);
    src.start(now, Math.random());
    src.stop(now + 2.5);
    // A stadium air horn on top.
    this.tone(233, now + 0.2, 0.7, 'sawtooth', 0.08);
    this.tone(294, now + 0.2, 0.7, 'sawtooth', 0.06);
  }

  /** A firework: a rising whistle on launch, a boom and crackle on burst. */
  firework(kind: 'launch' | 'burst', pan: number): void {
    const ctx = this.ensure();
    if (!ctx || this.muted || !this.noise) return;
    const now = ctx.currentTime;
    const out = ctx.createStereoPanner();
    out.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(this.master!);
    if (kind === 'launch') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(900, now);
      osc.frequency.exponentialRampToValueAtTime(2600, now + 0.7);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.035, now + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.8);
      return;
    }
    // Boom: low-passed noise with a fast attack and a long tail.
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
    src.connect(lp).connect(g).connect(out);
    src.start(now, Math.random());
    src.stop(now + 1.5);
    // Crackle: a scatter of tiny high clicks as the sparks fall.
    for (let i = 0; i < 14; i++) {
      const at = now + 0.35 + Math.random() * 0.9;
      const c = ctx.createBufferSource();
      c.buffer = this.noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3500;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.06, at);
      cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
      c.connect(hp).connect(cg).connect(out);
      c.start(at, Math.random());
      c.stop(at + 0.04);
    }
  }

  /** A distant rumble of thunder. */
  thunder(): void {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 3.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.55, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.2, now + 0.6);
    g.gain.linearRampToValueAtTime(0.3, now + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 4);
    src.connect(lp).connect(g).connect(this.master!);
    src.start(now, Math.random());
    src.stop(now + 4.1);
  }

  /** A short bird call: a few quick falling whistles. */
  bird(pan: number): void {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const out = ctx.createStereoPanner();
    out.pan.value = pan;
    out.connect(this.master!);
    const f = 2600 + Math.random() * 1400;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const at = now + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, at);
      osc.frequency.exponentialRampToValueAtTime(f * 0.7, at + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.05, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
      osc.connect(g).connect(out);
      osc.start(at);
      osc.stop(at + 0.1);
    }
  }

  /**
   * A two-tone ambulance siren, 0 (off) to 1 (close by); `pan` -1..1 places it
   * on screen. The oscillators are made on first use and then kept running.
   */
  setSiren(vol: number, pan: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (!this.sirenGain) {
      if (vol <= 0) return;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 860;
      // A slow square wave flips the pitch between two notes: hi-lo.
      const lfo = ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 1.4;
      const depth = ctx.createGain();
      depth.gain.value = 110;
      lfo.connect(depth).connect(osc.frequency);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      this.sirenGain = ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenPan = ctx.createStereoPanner();
      osc.connect(lp).connect(this.sirenGain).connect(this.sirenPan).connect(this.master);
      osc.start();
      lfo.start();
    }
    this.sirenGain.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)) * 0.05, ctx.currentTime, 0.3);
    this.sirenPan!.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime, 0.2);
  }

  /** Crowd murmur level while an event is on, 0..1. */
  setCrowd(level: number): void {
    if (!this.ctx || !this.crowdGain) return;
    this.crowdGain.gain.setTargetAtTime(level * 0.07, this.ctx.currentTime, 1.2);
  }

  /** Night ambience (crickets), 0 by day to 1 at night. */
  setNight(level: number): void {
    if (!this.ctx || !this.nightGain) return;
    this.nightGain.gain.setTargetAtTime(level * 0.03, this.ctx.currentTime, 1.5);
  }

  /** True once a user gesture has started audio. */
  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /** The audio graph for other synthesizers (music) to join, once audio is unlocked. */
  output(): { ctx: AudioContext; out: GainNode } | null {
    const ctx = this.ensure();
    return ctx && this.master ? { ctx, out: this.master } : null;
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
    // A compressor keeps stacked honks and chords from clipping.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);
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
    // Crowd murmur: band-passed noise with a slow swell, heard during events.
    const crowd = ctx.createBufferSource();
    crowd.buffer = this.noise;
    crowd.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 0.8;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.23;
    const swellDepth = ctx.createGain();
    swellDepth.gain.value = 250;
    swell.connect(swellDepth).connect(bp.frequency);
    swell.start();
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    crowd.connect(bp).connect(this.crowdGain).connect(this.master);
    crowd.start(0, 1.3);
    // Crickets: a high tone gated by a fast pulse, heard at night.
    const cricket = ctx.createOscillator();
    cricket.frequency.value = 4400;
    const chirp = ctx.createGain();
    chirp.gain.value = 0;
    const pulse = ctx.createOscillator();
    pulse.type = 'square';
    pulse.frequency.value = 22;
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.5;
    pulse.connect(pulseDepth).connect(chirp.gain);
    // A slower pulse groups the chirps into bursts.
    const burst = ctx.createOscillator();
    burst.frequency.value = 1.3;
    const burstGain = ctx.createGain();
    burstGain.gain.value = 0;
    const burstDepth = ctx.createGain();
    burstDepth.gain.value = 1;
    burst.connect(burstDepth).connect(burstGain.gain);
    this.nightGain = ctx.createGain();
    this.nightGain.gain.value = 0;
    cricket.connect(chirp).connect(burstGain).connect(this.nightGain).connect(this.master);
    cricket.start();
    pulse.start();
    burst.start();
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
