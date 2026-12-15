// Procedural Web Audio API SFX + Lo-Fi Upbeat Study BGM Engine (zero external assets)

const PENTATONIC_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66,// D6
  1318.51,// E6
];

// Warm Fmaj7 -> G6 -> Em7 -> Am7 progression
const CHORD_PROGRESSION = [
  [349.23, 440.0, 523.25, 659.25], // Fmaj7
  [392.0, 493.88, 587.33, 659.25], // G6
  [329.63, 392.0, 493.88, 587.33], // Em7
  [220.0, 329.63, 392.0, 493.88],  // Am7
];
const BASS_NOTES = [174.61, 196.0, 164.81, 110.0];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;

  private sfxEnabled = true;
  private bgmEnabled = true;
  private sfxVol = 0.75;
  private bgmVol = 0.45;

  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmFastMode = false;
  private bgmRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? this.sfxVol : 0;
      this.sfxGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmEnabled ? this.bgmVol * 0.25 : 0;
      this.bgmGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public configure(opts: {
    sfxEnabled: boolean;
    bgmEnabled: boolean;
    sfxVolume?: number;
    bgmVolume?: number;
  }): void {
    this.sfxEnabled = opts.sfxEnabled;
    this.bgmEnabled = opts.bgmEnabled;
    if (typeof opts.sfxVolume === 'number') this.sfxVol = opts.sfxVolume;
    if (typeof opts.bgmVolume === 'number') this.bgmVol = opts.bgmVolume;

    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(
        this.sfxEnabled ? this.sfxVol : 0,
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.ctx && this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(
        this.bgmEnabled ? this.bgmVol * 0.25 : 0,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  public playCorrect(combo: number): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const noteHz = PENTATONIC_HZ[Math.min(combo, PENTATONIC_HZ.length - 1)];

    // Crisp marimba/chime primary pluck
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(noteHz, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);

    // Subtle fifth harmonic shimmer on 5x combo milestones
    if (combo > 0 && combo % 5 === 0) {
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(noteHz * 1.5, now + 0.04);
      g2.gain.setValueAtTime(0.001, now + 0.04);
      g2.gain.linearRampToValueAtTime(0.18, now + 0.06);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc2.connect(g2);
      g2.connect(this.sfxGain);
      osc2.start(now + 0.04);
      osc2.stop(now + 0.36);
    }
  }

  public playWrong(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(112, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playCountdown(isStartGo: boolean): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isStartGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isStartGo ? 880 : 440, now);
    if (isStartGo) {
      osc.frequency.setValueAtTime(1046.5, now + 0.07);
    }

    const dur = isStartGo ? 0.32 : 0.14;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playUrgentTick(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(720, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playFinish(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, idx) => {
      if (!this.sfxGain) return;
      const t = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public startBgm(fastMode = false): void {
    this.bgmFastMode = fastMode;
    if (this.bgmRunning) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.bgmRunning = true;
    this.bgmStep = 0;
    this.scheduleNextBgmTick();
  }

  public setBgmFastMode(fastMode: boolean): void {
    this.bgmFastMode = fastMode;
  }

  public stopBgm(): void {
    this.bgmRunning = false;
    if (this.bgmTimer !== null) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleNextBgmTick(): void {
    if (!this.bgmRunning) return;
    const bpm = this.bgmFastMode ? 124 : 112;
    const eighthMs = (60_000 / bpm) / 2;

    this.playBgmStep(this.bgmStep);
    this.bgmStep = (this.bgmStep + 1) % 32; // 4 bars * 8 eighth-notes

    this.bgmTimer = window.setTimeout(() => {
      this.scheduleNextBgmTick();
    }, eighthMs);
  }

  private playBgmStep(step: number): void {
    if (!this.bgmEnabled || !this.ctx || !this.bgmGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const bar = Math.floor(step / 8);
    const beatInBar = step % 8;
    const chord = CHORD_PROGRESSION[bar];
    const bassHz = BASS_NOTES[bar];

    // Warm electric-piano chord on beat 0 & syncopated beat 3
    if (beatInBar === 0 || beatInBar === 3) {
      const dur = beatInBar === 0 ? 0.55 : 0.35;
      for (const hz of chord) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }
    }

    // Soft bass pulse on beats 0, 4, 6
    if (beatInBar === 0 || beatInBar === 4 || beatInBar === 6) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(beatInBar === 6 ? bassHz * 1.5 : bassHz, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g);
      g.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + 0.26);
    }

    // Light closed hi-hat tick on odd eighth notes
    if (beatInBar % 2 === 1) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(5200, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.035, now + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.connect(g);
      g.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + 0.035);
    }
  }
}

export const soundEngine = new SoundEngine();
