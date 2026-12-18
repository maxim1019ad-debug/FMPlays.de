import type { AudioEngine } from '../core/AudioEngine';
import { getSample, preloadSamples, type SampleName } from './SampleLibrary';
import type { MusicMood } from './soundscape';

/**
 * Dezente Hintergrundmusik je Tageszeit/Ort (Tag, Nacht, Kiez, ruhige Gegend).
 * Läuft auf dem eigenen Musik-Bus (getrennt von Radio und Effekten), blendet
 * weich ein/aus und wechselt bei Stimmungswechsel per Crossfade.
 */

const MOOD_SAMPLE: Readonly<Record<MusicMood, SampleName>> = {
  day: 'music_day',
  night: 'music_night',
  kiez: 'music_kiez',
  quiet: 'music_quiet',
};

const MOOD_GAIN: Readonly<Record<MusicMood, number>> = {
  day: 0.7,
  night: 0.75,
  kiez: 0.62,
  quiet: 0.7,
};

interface Deck {
  mood: MusicMood;
  src: AudioBufferSourceNode;
  gain: GainNode;
  stopAt?: number;
}

export class BackgroundMusic {
  private readonly audio: AudioEngine;
  private deck: Deck | null = null;
  private ctx: AudioContext | null = null;
  private wantedMood: MusicMood | null = null;
  private suspended = false;
  private disposed = false;

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  /** Menü/Pause: Musik ausblenden, aber Stimmung merken. */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    this.applyLevel();
  }

  /** Jeden Frame (oder im Menü-Pump mit dt=0) aufrufen. */
  update(dt: number, active: boolean, mood: MusicMood | null): void {
    if (this.disposed) return;
    this.wantedMood = mood;
    this.ensureDeck(active && !this.suspended);
    this.applyLevel(active && !this.suspended);
    void dt;
  }

  private get bus(): GainNode | null {
    return this.disposed ? null : this.audio.backgroundMusicBusNode;
  }

  private ensureDeck(audible: boolean): void {
    const ctx = this.audio.audioContext;
    const bus = this.bus;
    const mood = this.wantedMood;
    if (!ctx || !bus) return;
    if (this.ctx !== ctx) {
      // Neuer AudioContext (z. B. nach Tab-Neustart): alte Referenzen verwerfen.
      this.ctx = ctx;
      this.deck = null;
    }
    if (this.deck && this.deck.mood === mood) return;
    // Alte Stimmung ausblenden und auslaufen lassen.
    if (this.deck) {
      this.fadeOutDeck(this.deck, 0.45);
      this.deck = null;
    }
    if (!mood || !audible) return;
    const sampleName = MOOD_SAMPLE[mood];
    preloadSamples(ctx, [sampleName]);
    const buffer = getSample(ctx, sampleName);
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(bus);
    const now = ctx.currentTime;
    src.start(now, Math.random() * Math.max(0.01, buffer.duration - 0.5));
    this.deck = { mood, src, gain };
    // Weiches Einblenden (ca. 2–3 s).
    gain.gain.setTargetAtTime(MOOD_GAIN[mood], now, 0.8);
  }

  private applyLevel(audible = true): void {
    const ctx = this.ctx;
    const deck = this.deck;
    if (!this.disposed && (!ctx || !this.bus)) return;
    if (!ctx || !deck) return;
    const now = ctx.currentTime;
    const target = audible && !this.suspended ? MOOD_GAIN[deck.mood] : 0;
    deck.gain.gain.setTargetAtTime(target, now, 0.6);
  }

  private fadeOutDeck(deck: Deck, timeConstant: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      deck.gain.gain.cancelScheduledValues(now);
      deck.gain.gain.setTargetAtTime(0, now, timeConstant);
      deck.src.stop(now + Math.max(1.2, timeConstant * 5));
    } catch {
      // Quelle war schon gestoppt.
    }
    deck.src.onended = () => {
      try {
        deck.src.disconnect();
        deck.gain.disconnect();
      } catch {
        // Nodes waren schon getrennt.
      }
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.deck) this.fadeOutDeck(this.deck, 0.1);
    this.deck = null;
    this.ctx = null;
    this.wantedMood = null;
  }
}
