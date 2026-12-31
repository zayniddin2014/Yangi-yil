export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  public musicPlaying = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.35;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public toggleMusic(): boolean {
    if (this.musicPlaying) {
      this.stopMusic();
      return false;
    }
    this.startMusic();
    return true;
  }

  public startMusic(): void {
    if (this.musicPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.musicPlaying = true;
    this.musicStep = 0;

    // Festive bell melody (freq Hz, beats) — cheerful holiday tune
    const melody: Array<[number, number]> = [
      [659.25, 1], [659.25, 1], [659.25, 2],
      [659.25, 1], [659.25, 1], [659.25, 2],
      [659.25, 1], [783.99, 1], [523.25, 1.4], [587.33, 0.6], [659.25, 4],
      [698.46, 1], [698.46, 1], [698.46, 1.4], [698.46, 0.6],
      [698.46, 1], [659.25, 1], [659.25, 1], [659.25, 0.5], [659.25, 0.5],
      [659.25, 1], [587.33, 1], [587.33, 1], [659.25, 1], [587.33, 2], [783.99, 2],
    ];
    const bassNotes = [261.63, 196.0, 220.0, 174.61];
    const beatMs = 240;

    const scheduleNext = () => {
      if (!this.musicPlaying || !this.ctx || !this.masterGain) return;
      const [freq, beats] = melody[this.musicStep % melody.length];
      const now = this.ctx.currentTime;
      const dur = (beats * beatMs) / 1000;

      // Sleigh bell lead
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.92);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur);

      // Sparkle harmonic
      const over = this.ctx.createOscillator();
      const overGain = this.ctx.createGain();
      over.type = 'sine';
      over.frequency.setValueAtTime(freq * 2, now);
      overGain.gain.setValueAtTime(0.001, now);
      overGain.gain.exponentialRampToValueAtTime(0.05, now + 0.015);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.55);
      over.connect(overGain);
      overGain.connect(this.masterGain);
      over.start(now);
      over.stop(now + dur);

      // Warm bass on every 4th note
      if (this.musicStep % 4 === 0) {
        const bFreq = bassNotes[Math.floor(this.musicStep / 4) % bassNotes.length];
        const bass = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(bFreq, now);
        bGain.gain.setValueAtTime(0.001, now);
        bGain.gain.exponentialRampToValueAtTime(0.11, now + 0.05);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        bass.connect(bGain);
        bGain.connect(this.masterGain);
        bass.start(now);
        bass.stop(now + 0.75);
      }

      this.musicStep += 1;
      this.musicTimer = window.setTimeout(scheduleNext, beats * beatMs);
    };

    scheduleNext();
  }

  public stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public playFootstep(onIce = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.06);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = onIce ? 2600 : 1200 + Math.random() * 400;
    filter.Q.value = onIce ? 3.5 : 1.1;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(onIce ? 0.06 : 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
  }

  public playJump(): void {
    this.playSweep(190, 420, 0.14, 'triangle', 0.14);
  }

  public playThrow(charge = 0): void {
    this.playSweep(240 + charge * 120, 95, 0.16, 'sine', 0.18);
  }

  public playHit(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 180 : 260, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.12);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playDelivery(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.playToneAt(f, i * 0.09, 0.28, 'triangle', 0.2);
    });
  }

  public playSnowmanBuild(): void {
    this.playToneAt(392, 0, 0.14, 'triangle', 0.18);
    this.playToneAt(587.33, 0.08, 0.2, 'triangle', 0.18);
  }

  public playLampToggle(on: boolean): void {
    if (on) {
      this.playToneAt(587.33, 0, 0.18, 'sine', 0.16);
      this.playToneAt(880, 0.07, 0.26, 'sine', 0.14);
    } else {
      this.playToneAt(320, 0, 0.14, 'sine', 0.12);
    }
  }

  public playCollect(): void {
    this.playToneAt(783.99, 0, 0.12, 'sine', 0.16);
    this.playToneAt(1046.5, 0.07, 0.22, 'triangle', 0.16);
  }

  public playSplash(): void {
    this.playSweep(520, 140, 0.24, 'sawtooth', 0.07);
  }

  public playReel(): void {
    for (let i = 0; i < 4; i++) {
      this.playToneAt(640 + i * 70, i * 0.05, 0.07, 'square', 0.06);
    }
  }

  public playFirework(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const dur = 0.28;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playClockChime(chimes = 1): void {
    const count = Math.min(Math.max(chimes, 1), 4);
    for (let i = 0; i < count; i++) {
      this.playToneAt(523.25, i * 0.65, 0.55, 'sine', 0.18);
      this.playToneAt(261.63, i * 0.65, 0.65, 'triangle', 0.1);
    }
  }

  private playToneAt(
    freq: number,
    delay: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playSweep(
    fromFreq: number,
    toFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromFreq, now);
    osc.frequency.exponentialRampToValueAtTime(toFreq, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

