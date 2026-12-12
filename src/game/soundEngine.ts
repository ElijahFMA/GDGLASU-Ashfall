import type { WeaponId, ZombieType } from '../types/game';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientGain: GainNode | null = null;
  private volume = 0.7;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02,
      );
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02,
      );
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startAmbient(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.ambientGain) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 46;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 110;

    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.045;

    osc.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    osc.start();
  }

  public stopAmbient(): void {
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      this.ambientGain = null;
    }
  }

  public playGunshot(weapon: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Punchy low-end transient
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = weapon === 'marksman' ? 'sawtooth' : 'triangle';

    const startFreq =
      weapon === 'shotgun'
        ? 150
        : weapon === 'marksman'
          ? 240
          : weapon === 'carbine'
            ? 190
            : 210;
    const decay =
      weapon === 'shotgun'
        ? 0.24
        : weapon === 'marksman'
          ? 0.28
          : weapon === 'carbine'
            ? 0.11
            : 0.13;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + decay);

    oscGain.gain.setValueAtTime(weapon === 'shotgun' ? 0.55 : 0.4, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + decay);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + decay);

    // Filtered noise gunshot crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      weapon === 'shotgun' ? 850 : weapon === 'marksman' ? 1800 : 1400,
      now,
    );
    filter.Q.value = 0.9;

    const nGain = ctx.createGain();
    const nDecay = weapon === 'shotgun' ? 0.34 : weapon === 'marksman' ? 0.32 : 0.14;
    nGain.gain.setValueAtTime(weapon === 'shotgun' ? 0.65 : 0.48, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + nDecay);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + nDecay);

    // Shotgun pump rack delayed click
    if (weapon === 'shotgun') {
      this.playMechanicalClick(now + 0.26, 650, 0.08);
      this.playMechanicalClick(now + 0.36, 820, 0.08);
    }
  }

  private playMechanicalClick(atTime: number, freq: number, gainVal: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, atTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, atTime + 0.045);
    g.gain.setValueAtTime(gainVal, atTime);
    g.gain.exponentialRampToValueAtTime(0.001, atTime + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(atTime);
    osc.stop(atTime + 0.055);
  }

  public playReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMechanicalClick(now + 0.05, 420, 0.14);
    this.playMechanicalClick(now + 0.48, 620, 0.16);
    this.playMechanicalClick(now + 0.85, 880, 0.18);
  }

  public playDryFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playMechanicalClick(ctx.currentTime, 1200, 0.12);
  }

  public playFlashlightClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playMechanicalClick(ctx.currentTime, 1650, 0.1);
  }

  public playHitmarker(headshot: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1480 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2100 : 280, now + 0.07);
    g.gain.setValueAtTime(headshot ? 0.24 : 0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.75);
    subGain.gain.setValueAtTime(0.75, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.82);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(950, now);
    lpf.frequency.exponentialRampToValueAtTime(140, now + 0.9);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.7, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    noise.connect(lpf);
    lpf.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.96);
  }

  public playZombieSound(type: ZombieType, distance: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const atten = Math.max(0.03, Math.min(0.28, 1 - distance / 34) * 0.28);
    if (atten <= 0.035) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    const base =
      type === 'brute' ? 68 : type === 'runner' ? 210 : type === 'spitter' ? 165 : 108;
    osc.frequency.setValueAtTime(base + Math.random() * 18, now);
    osc.frequency.linearRampToValueAtTime(base * 0.72, now + 0.42);

    filter.type = 'bandpass';
    filter.frequency.value = type === 'runner' ? 900 : 420;
    filter.Q.value = 3.2;

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(atten, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.06);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playWaveHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.linearRampToValueAtTime(132, now + 0.9);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 460;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    osc.connect(lpf);
    lpf.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.05);
  }

  public playObjectiveComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      g.gain.setValueAtTime(0.16, now + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.25);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.26);
    });
  }
}

export const soundEngine = new SoundEngine();
