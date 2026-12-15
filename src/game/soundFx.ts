export class RunnerSoundFx {
  private ctx: AudioContext | null = null;
  private muted = false;
  private winterMusicEnabled = true;
  private isPlayingMusic = false;
  private musicTimerId: number | null = null;
  private musicStep = 0;

  setMuted(next: boolean): void {
    this.muted = next;
    if (next) {
      this.stopWinterLoop();
    } else if (this.isPlayingMusic && this.winterMusicEnabled) {
      this.startWinterLoop();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setWinterMusicEnabled(enabled: boolean): void {
    this.winterMusicEnabled = enabled;
    if (!enabled) {
      this.stopWinterLoop();
    } else if (this.isPlayingMusic && !this.muted) {
      this.startWinterLoop();
    }
  }

  setMusicPlaying(playing: boolean): void {
    this.isPlayingMusic = playing;
    if (playing && this.winterMusicEnabled && !this.muted) {
      this.startWinterLoop();
    } else {
      this.stopWinterLoop();
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.isPlayingMusic && this.winterMusicEnabled && !this.muted) {
      this.startWinterLoop();
    }
  }

  private startWinterLoop(): void {
    if (typeof window === 'undefined' || this.musicTimerId !== null) return;
    // Gentle sleigh-bell celesta pentatonic winter melody (E5-G5-B5-D6-B5-G5-A5-F#5)
    const melody = [659.25, 783.99, 987.77, 1174.66, 987.77, 783.99, 880.0, 739.99];
    this.musicTimerId = window.setInterval(() => {
      if (this.muted || !this.winterMusicEnabled || !this.isPlayingMusic || !this.ctx) return;
      if (this.ctx.state !== 'running') return;
      const note = melody[this.musicStep % melody.length];
      this.musicStep += 1;
      // Soft bell chime + subtle octave shimmer
      this.beep(note, note * 1.005, 0.24, 'sine', 0.028);
      if (this.musicStep % 2 === 0) {
        this.beep(note * 2, note * 2, 0.14, 'triangle', 0.012);
      }
    }, 340);
  }

  private stopWinterLoop(): void {
    if (this.musicTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  playLaneSwitch(): void {
    if (this.muted || !this.ctx) return;
    this.beep(260, 340, 0.055, 'triangle', 0.08);
  }

  playJump(): void {
    if (this.muted || !this.ctx) return;
    this.beep(280, 560, 0.12, 'sine', 0.11);
  }

  playLaunch(): void {
    if (this.muted || !this.ctx) return;
    this.beep(240, 820, 0.18, 'triangle', 0.13);
  }

  playSlide(): void {
    if (this.muted || !this.ctx) return;
    this.beep(320, 140, 0.11, 'sawtooth', 0.06);
  }

  playCoin(streak = 0): void {
    if (this.muted || !this.ctx) return;
    const baseFreq = 680 + Math.min(streak, 8) * 45;
    this.beep(baseFreq, baseFreq * 1.45, 0.09, 'sine', 0.12);
  }

  playPowerUp(): void {
    if (this.muted || !this.ctx) return;
    this.beep(440, 880, 0.15, 'triangle', 0.13);
    this.beep(660, 1320, 0.18, 'sine', 0.09);
  }

  playIceRail(): void {
    if (this.muted || !this.ctx) return;
    this.beep(980, 1760, 0.18, 'sine', 0.09);
    this.beep(1320, 2100, 0.22, 'triangle', 0.06);
  }

  playMysteryBox(): void {
    if (this.muted || !this.ctx) return;
    this.beep(523.25, 783.99, 0.14, 'triangle', 0.12);
    this.beep(783.99, 1046.5, 0.22, 'sine', 0.11);
  }

  playEmote(): void {
    if (this.muted || !this.ctx) return;
    this.beep(587.33, 880, 0.1, 'sine', 0.08);
  }

  playStumble(): void {
    if (this.muted || !this.ctx) return;
    this.beep(190, 85, 0.16, 'sawtooth', 0.14);
  }

  playWhistle(): void {
    if (this.muted || !this.ctx) return;
    this.beep(1650, 1980, 0.14, 'sine', 0.09);
  }

  playMistake(): void {
    if (this.muted || !this.ctx) return;
    this.beep(220, 120, 0.16, 'square', 0.11);
  }

  playCrash(): void {
    if (this.muted || !this.ctx) return;
    this.beep(160, 48, 0.28, 'sawtooth', 0.18);
  }

  dispose(): void {
    this.stopWinterLoop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private beep(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }
}
