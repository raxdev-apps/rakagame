// Unified procedural Web Audio sound synthesizer for RAKAGAME
const STORAGE_KEY = 'rakagame-sound-v2';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private enabled = true;
  private lastClack = 0;

  constructor() {
    try {
      this.enabled = localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      this.enabled = true;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    try {
      localStorage.setItem(STORAGE_KEY, val ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(val ? 0.85 : 0.0001, this.ctx.currentTime, 0.02);
    }
  }

  public toggle(): boolean {
    this.init();
    this.setEnabled(!this.enabled);
    if (this.enabled) this.click();
    return this.enabled;
  }

  public init(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch {
        return;
      }
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.85 : 0.0001;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      const len = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private ok(): boolean {
    return this.enabled && !!this.ctx && !!this.master;
  }

  public voice(
    freq: number,
    t: number,
    dur: number,
    opts: { type?: OscillatorType; to?: number; glide?: number; vol?: number; a?: number; lp?: number } = {}
  ): void {
    if (!this.ok() || !this.ctx || !this.master) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + (opts.glide || dur));
    const v = opts.vol ?? 0.16;
    const a = opts.a ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node: AudioNode = osc;
    if (opts.lp) {
      const fl = this.ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = opts.lp;
      osc.connect(fl);
      node = fl;
    }
    node.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  public noise(
    t: number,
    dur: number,
    opts: { type?: BiquadFilterType; f0?: number; f1?: number; fd?: number; f2?: number; q?: number; vol?: number; a?: number } = {}
  ): void {
    if (!this.ok() || !this.ctx || !this.master || !this.noiseBuf) return;
    const s = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    s.buffer = this.noiseBuf;
    f.type = opts.type || 'bandpass';
    f.Q.value = opts.q || 1;
    f.frequency.setValueAtTime(opts.f0 || 1000, t);
    if (opts.f1) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.f1), t + (opts.fd || dur));
    if (opts.f2) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.f2), t + dur);
    const v = opts.vol ?? 0.16;
    const a = opts.a ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  // Warm woodblock / marimba UI feedback
  public click(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(740, t, 0.06, { type: 'triangle', to: 920, vol: 0.07, a: 0.002 });
  }

  public select(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(587.3, t, 0.18, { type: 'triangle', vol: 0.08, a: 0.004 });
    this.voice(880, t + 0.055, 0.25, { type: 'sine', vol: 0.07, a: 0.004 });
  }

  public warmChord(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this.voice(f, t + i * 0.065, 0.55, { type: 'triangle', vol: 0.065, a: 0.01 });
    });
  }

  public xpToast(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.voice(f, t + i * 0.05, 0.35, { type: 'sine', vol: 0.06, a: 0.005 });
    });
  }

  // Chess foley
  public chessSlide(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.36, { type: 'lowpass', f0: 320, vol: 0.16, a: 0.05 });
    this.voice(85, t, 0.32, { vol: 0.08, a: 0.04 });
  }

  public chessPlace(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(130, t, 0.16, { to: 58, vol: 0.32, a: 0.002 });
    this.noise(t, 0.07, { type: 'lowpass', f0: 1400, vol: 0.16, a: 0.001 });
  }

  public chessSmash(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.24, { type: 'highpass', f0: 1500, vol: 0.42, a: 0.001 });
    this.voice(92, t, 0.52, { to: 36, vol: 0.62, a: 0.002 });
    for (let i = 0; i < 8; i++) {
      this.noise(t + 0.05 + i * 0.042 + Math.random() * 0.025, 0.055, {
        type: 'bandpass',
        f0: 850 + Math.random() * 2100,
        q: 2.2,
        vol: 0.11,
      });
    }
    this.noise(t + 0.04, 0.85, { type: 'lowpass', f0: 420, f1: 110, vol: 0.15, a: 0.04 });
  }

  public chessCheck(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 622.25, 830.6].forEach((f, i) => this.voice(f, t + i * 0.075, 0.6, { type: 'triangle', vol: 0.08 }));
  }

  public gong(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    [73.4, 146.8, 220, 293.6, 440].forEach((f, i) => {
      this.voice(f, t, 2.4 - i * 0.3, { vol: 0.22 / (i + 1), a: 0.01 });
    });
  }

  // Darts foley
  public whoosh(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.32, { type: 'bandpass', q: 1.5, f0: 360, f1: 2400, fd: 0.18, f2: 700, vol: 0.28, a: 0.09 });
  }

  public dartThud(miss: boolean): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (miss) {
      this.voice(95, t, 0.18, { to: 45, glide: 0.1, vol: 0.3, a: 0.002 });
      this.noise(t, 0.08, { type: 'lowpass', f0: 850, vol: 0.22, a: 0.001 });
      return;
    }
    this.voice(165, t, 0.22, { to: 54, glide: 0.1, vol: 0.52, a: 0.002 });
    this.noise(t, 0.06, { type: 'lowpass', f0: 2100, vol: 0.32, a: 0.001 });
    this.voice(3100, t, 0.08, { type: 'triangle', vol: 0.03, a: 0.001 });
  }

  public dartChime(kind: 'double' | 'triple' | 'zero' | 'x5' | 'bull'): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime + 0.04;
    const sets: Record<string, number[]> = {
      double: [783.99, 987.77, 1174.66],
      triple: [880, 1108.73, 1318.51, 1760],
      zero: [659.25, 830.61, 987.77, 1318.51],
      x5: [880, 1174.66, 1479.98, 1760, 2349.32],
      bull: [987.77, 1318.51, 1567.98, 1975.53],
    };
    (sets[kind] || sets.double).forEach((f, i) => {
      this.voice(f, t + i * 0.055, 0.85, { type: 'triangle', vol: 0.1, a: 0.004 });
    });
  }

  public wheelSpin(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 1.3, { type: 'bandpass', q: 0.8, f0: 680, f1: 260, vol: 0.09, a: 0.06 });
    for (let i = 0; i < 10; i++) {
      this.voice(2100 - i * 55, t + i * 0.06 * (1 + i * 0.11), 0.025, { type: 'square', vol: 0.01, a: 0.001, lp: 3500 });
    }
  }

  public focusIn(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(520, t, 0.65, { to: 115, glide: 0.55, vol: 0.16, a: 0.01 });
    this.noise(t, 0.5, { type: 'lowpass', f0: 2800, f1: 220, vol: 0.12, a: 0.18 });
  }

  public focusOut(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(145, t, 0.3, { to: 580, glide: 0.26, vol: 0.1, a: 0.01 });
  }

  public heartbeat(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(66, t, 0.18, { to: 44, vol: 0.42, a: 0.004 });
    this.voice(60, t + 0.17, 0.2, { to: 40, vol: 0.26, a: 0.004 });
  }

  public bust(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(210, t, 0.85, { type: 'sawtooth', to: 58, glide: 0.78, vol: 0.17, lp: 850 });
    this.voice(58, t + 0.04, 0.9, { vol: 0.36 });
  }

  public fanfare(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime + 0.04;
    [
      [523.25, 0, 0.22],
      [659.25, 0.14, 0.22],
      [783.99, 0.28, 0.22],
      [1046.5, 0.42, 0.95],
    ].forEach(([f, d, l]) => {
      this.voice(f, t + d, l, { type: 'triangle', vol: 0.12 });
      this.voice(f * 1.5, t + d, l * 0.7, { type: 'sine', vol: 0.045 });
    });
  }

  // Pool foley
  public poolClack(speed: number, foot: boolean): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (t - this.lastClack < 0.022) return;
    this.lastClack = t;
    const v = Math.max(0.03, Math.min(0.55, speed / 380));
    if (foot) {
      this.voice(145, t, 0.12, { to: 78, vol: v * 0.75 });
      this.noise(t, 0.05, { type: 'lowpass', f0: 950, vol: v * 0.35 });
    } else {
      this.noise(t, 0.038, { f0: 3100 + Math.random() * 800, q: 3, vol: v });
      this.voice(2350, t, 0.045, { type: 'triangle', vol: v * 0.28 });
    }
  }

  public poolCushion(speed: number, foot: boolean): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.max(0.02, Math.min(0.35, speed / 480));
    this.voice(foot ? 92 : 125, t, 0.11, { to: 62, vol: v });
    this.noise(t, 0.045, { type: 'lowpass', f0: 620, vol: v * 0.5 });
  }

  public poolPocket(foot: boolean): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      this.noise(t + i * 0.05, 0.055, { f0: foot ? 420 : 920, q: 2, vol: 0.16 - i * 0.03 });
    }
    this.voice(foot ? 75 : 165, t + 0.08, 0.22, { to: 52, vol: 0.22 });
  }

  public poolShot(power: number, foot: boolean): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (foot) {
      this.voice(115, t, 0.22, { to: 46, vol: 0.38 + power * 0.35 });
      this.noise(t, 0.08, { type: 'lowpass', f0: 1200, vol: 0.28 + power * 0.25 });
    } else {
      this.noise(t, 0.045, { f0: 3900, q: 2, vol: 0.24 + power * 0.36 });
      this.voice(920, t, 0.055, { type: 'triangle', vol: 0.14 });
    }
  }

  public foul(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(210, t, 0.38, { type: 'sawtooth', to: 112, vol: 0.11, lp: 900 });
  }

  // Golf foley
  public golfHit(power: number, putt: boolean, foot: boolean): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (foot) {
      this.voice(125, t, 0.22, { to: 52, vol: 0.38 + power * 0.28 });
      this.noise(t, 0.075, { type: 'lowpass', f0: 1050, vol: 0.26 });
      return;
    }
    if (putt) {
      this.voice(1450, t, 0.07, { type: 'triangle', vol: 0.12 });
      return;
    }
    this.noise(t, 0.05, { f0: 4600, q: 2, vol: 0.36 + power * 0.28 });
    this.voice(1250, t, 0.06, { type: 'triangle', vol: 0.18 });
  }

  public golfLand(speed: number): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(92, t, 0.12, { to: 50, vol: Math.max(0.03, Math.min(0.28, speed / 38)) });
  }

  public golfCup(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    [0, 0.08, 0.14, 0.2].forEach((d, i) => {
      this.voice(2100 - i * 280, t + d, 0.075, { type: 'triangle', vol: 0.15 - i * 0.025 });
    });
    this.voice(185, t + 0.05, 0.22, { vol: 0.18 });
  }

  public golfSplash(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.65, { type: 'lowpass', f0: 2400, f1: 300, vol: 0.36 });
    this.noise(t + 0.04, 0.28, { f0: 950, q: 0.6, vol: 0.18 });
  }

  public golfTree(): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voice(310, t, 0.09, { type: 'triangle', vol: 0.22 });
    this.noise(t, 0.26, { f0: 2900, q: 0.5, vol: 0.11 });
  }

  public cheer(big: boolean): void {
    if (!this.ok() || !this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < (big ? 32 : 14); i++) {
      this.noise(t + Math.random() * (big ? 1.4 : 0.8), 0.075, {
        f0: 1400 + Math.random() * 2300,
        q: 3,
        vol: 0.045,
      });
    }
    this.noise(t, big ? 1.5 : 0.85, { f0: 1150, q: 0.4, vol: big ? 0.15 : 0.08, a: 0.25 });
  }
}

export const Snd = new SoundEngine();
