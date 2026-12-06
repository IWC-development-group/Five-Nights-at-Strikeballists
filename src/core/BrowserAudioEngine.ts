/**
 * Browser audio engine on Web Audio API.
 *
 * Does not depend on PixiJS: core plays sound and emits "sound" only for
 * visual effects. Missing .mp3 files are ignored so the game stays playable
 * with a partial asset set.
 */

import type { AudioEngine, SoundCategory, SoundDefinition, SoundKey } from '../types/game';
import { SOUND_BY_KEY } from './config';

interface ActiveSound {
  source: AudioBufferSourceNode;
  gain: GainNode;
  category: SoundCategory;
}

export class BrowserAudioEngine implements AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private masterVolume = 0.8;
  private unlockedFlag = false;

  private readonly buffers = new Map<string, AudioBuffer | null>();
  private readonly loading = new Map<string, Promise<AudioBuffer | null>>();
  private readonly active = new Map<SoundKey, ActiveSound>();
  private readonly warned = new Set<string>();

  get unlocked(): boolean {
    return this.unlockedFlag;
  }

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const ctor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!ctor) return;
      this.ctx = new ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.masterVolume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }
    this.unlockedFlag = this.ctx.state === 'running';
  }

  play(key: SoundKey, options: { volume?: number; loop?: boolean; fadeInMs?: number } = {}): void {
    if (!this.unlockedFlag || !this.ctx || !this.master) return;
    const def = SOUND_BY_KEY.get(key);
    if (!def) return;
    void this.startSound(key, def, options);
  }

  stop(key: SoundKey, fadeOutMs = 120): void {
    const current = this.active.get(key);
    if (!current || !this.ctx) return;
    this.active.delete(key);
    this.fadeOutAndStop(current, fadeOutMs);
  }

  stopCategory(category: SoundCategory, fadeOutMs = 200): void {
    for (const [key, sound] of [...this.active]) {
      if (sound.category !== category) continue;
      this.active.delete(key);
      this.fadeOutAndStop(sound, fadeOutMs);
    }
  }

  stopAll(fadeOutMs = 120): void {
    for (const [key, sound] of [...this.active]) {
      this.active.delete(key);
      this.fadeOutAndStop(sound, fadeOutMs);
    }
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = Math.min(1, Math.max(0, volume));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.05);
    }
  }

  dispose(): void {
    this.stopAll(0);
    this.buffers.clear();
    this.loading.clear();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.master = null;
    this.unlockedFlag = false;
  }

  // -------------------------------------------------------------------------

  private async startSound(
    key: SoundKey,
    def: SoundDefinition,
    options: { volume?: number; loop?: boolean; fadeInMs?: number },
  ): Promise<void> {
    const buffer =
      (await this.loadWithFallbacks(def)) ??
      (def.category === 'screamer' ? this.createSyntheticScreamer() : null);
    if (!buffer || !this.ctx || !this.master) return;

    // Ambient loops must be exclusive: switching cameras should never stack them.
    if (def.category === 'ambient') {
      for (const [activeKey, sound] of [...this.active]) {
        if (activeKey !== key && sound.category === 'ambient') {
          this.active.delete(activeKey);
          this.fadeOutAndStop(sound, 250);
        }
      }
    }

    this.stop(key, 0);

    const gain = this.ctx.createGain();
    const target = options.volume ?? def.volume;
    gain.gain.value = options.fadeInMs ? 0 : target;
    if (options.fadeInMs) {
      gain.gain.linearRampToValueAtTime(target, this.ctx.currentTime + options.fadeInMs / 1000);
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = options.loop ?? def.loop;
    source.connect(gain);
    gain.connect(this.master);
    source.start();
    source.onended = () => {
      if (this.active.get(key)?.source === source) this.active.delete(key);
    };

    this.active.set(key, { source, gain, category: def.category });
  }

  private fadeOutAndStop(sound: ActiveSound, fadeOutMs: number): void {
    const ctx = this.ctx;
    if (!ctx) {
      sound.source.stop();
      return;
    }
    const now = ctx.currentTime;
    const end = now + Math.max(0, fadeOutMs) / 1000;
    try {
      sound.gain.gain.cancelScheduledValues(now);
      sound.gain.gain.setValueAtTime(sound.gain.gain.value, now);
      sound.gain.gain.linearRampToValueAtTime(0, end);
      sound.source.stop(end + 0.01);
    } catch {
      /* source may already be stopped */
    }
  }

  private async loadWithFallbacks(def: SoundDefinition): Promise<AudioBuffer | null> {
    const files = [def.file, ...(def.fallbacks ?? [])];
    for (const file of files) {
      const buffer = await this.load(file);
      if (buffer) return buffer;
    }
    return null;
  }

  private load(file: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(file);
    if (cached !== undefined) return Promise.resolve(cached);

    const inFlight = this.loading.get(file);
    if (inFlight) return inFlight;

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(this.baseUrl() + file);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        if (!this.ctx) return null;
        // decodeAudioData may detach ArrayBuffer in some implementations.
        const buffer = await this.ctx.decodeAudioData(data.slice(0));
        this.buffers.set(file, buffer);
        return buffer;
      } catch {
        if (!this.warned.has(file)) {
          this.warned.add(file);
          console.warn(`[audio] Failed to load sound: ${file}`);
        }
        this.buffers.set(file, null);
        return null;
      } finally {
        this.loading.delete(file);
      }
    })();

    this.loading.set(file, promise);
    return promise;
  }

  /** Fallback jumpscare cue when no screamer asset is available. */
  private createSyntheticScreamer(): AudioBuffer | null {
    if (!this.ctx) return null;
    const duration = 1.2;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(duration * sampleRate);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.max(0, 1 - t / duration);
      const noise = (Math.random() * 2 - 1) * 0.55;
      const tone = Math.sin(2 * Math.PI * (140 + t * 220) * t) * 0.35;
      const screech = Math.sin(2 * Math.PI * (900 - t * 500) * t) * 0.2;
      data[i] = (noise + tone + screech) * env;
    }
    return buffer;
  }

  private baseUrl(): string {
    const base = import.meta.env.BASE_URL;
    return base.endsWith('/') ? base : `${base}/`;
  }
}
