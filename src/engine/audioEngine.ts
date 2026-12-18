/**
 * Web Audio API engine for Templatein.
 * Generates deterministic BPM-synced beat tracks via OfflineAudioContext and handles
 * local audio decoding + clock-synchronized playback for Canvas 2D timelines.
 */

export async function synthesizeBeatAudioBuffer(
  bpm: number,
  durationSeconds: number,
  sampleRate = 44100
): Promise<AudioBuffer> {
  const safeDuration = Math.max(1, durationSeconds);
  const length = Math.ceil(safeDuration * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);

  const safeBpm = Math.max(60, Math.min(200, bpm || 120));
  const beatInterval = 60 / safeBpm;
  const eighthInterval = beatInterval / 2;

  // Create shared noise buffer for claps and hi-hats
  const noiseLength = Math.floor(sampleRate * 0.18);
  const noiseBuffer = offline.createBuffer(1, noiseLength, sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLength; i++) {
    noiseData[i] = Math.sin(i * 12.9898) * 43758.5453 - Math.floor(Math.sin(i * 12.9898) * 43758.5453);
    noiseData[i] = noiseData[i] * 2 - 1;
  }

  const totalBeats = Math.ceil(safeDuration / beatInterval);

  for (let beat = 0; beat < totalBeats; beat++) {
    const t = beat * beatInterval;
    if (t >= safeDuration) break;

    const isDownbeat = beat % 4 === 0;
    const isBackbeat = beat % 4 === 2 || beat % 4 === 1 || beat % 4 === 3;

    // 1. Punchy Kick on every beat
    const kickOsc = offline.createOscillator();
    const kickGain = offline.createGain();
    kickOsc.type = 'sine';
    kickOsc.frequency.setValueAtTime(isDownbeat ? 155 : 138, t);
    kickOsc.frequency.exponentialRampToValueAtTime(42, t + 0.13);

    kickGain.gain.setValueAtTime(isDownbeat ? 0.85 : 0.72, t);
    kickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

    kickOsc.connect(kickGain);
    kickGain.connect(offline.destination);
    kickOsc.start(t);
    kickOsc.stop(Math.min(safeDuration, t + 0.26));

    // 2. Warm Bass Pluck
    const bassNotes = [55, 55, 65.41, 49]; // A1, A1, C2, G1
    const bassFreq = bassNotes[Math.floor(beat / 2) % bassNotes.length];
    const bassOsc = offline.createOscillator();
    const bassFilter = offline.createBiquadFilter();
    const bassGain = offline.createGain();

    bassOsc.type = 'triangle';
    bassOsc.frequency.setValueAtTime(bassFreq, t);
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(340, t);
    bassFilter.frequency.exponentialRampToValueAtTime(110, t + beatInterval * 0.75);

    bassGain.gain.setValueAtTime(0.001, t);
    bassGain.gain.linearRampToValueAtTime(0.28, t + 0.04);
    bassGain.gain.exponentialRampToValueAtTime(0.001, t + beatInterval * 0.85);

    bassOsc.connect(bassFilter);
    bassFilter.connect(bassGain);
    bassGain.connect(offline.destination);
    bassOsc.start(t);
    bassOsc.stop(Math.min(safeDuration, t + beatInterval * 0.9));

    // 3. Snare / Clap on beats 1 and 3 (0-indexed: 1, 3)
    if (beat % 2 === 1 && isBackbeat) {
      const clapSrc = offline.createBufferSource();
      clapSrc.buffer = noiseBuffer;
      const clapFilter = offline.createBiquadFilter();
      clapFilter.type = 'bandpass';
      clapFilter.frequency.setValueAtTime(1850, t);
      clapFilter.Q.setValueAtTime(1.2, t);

      const clapGain = offline.createGain();
      clapGain.gain.setValueAtTime(0.32, t);
      clapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      clapSrc.connect(clapFilter);
      clapFilter.connect(clapGain);
      clapGain.connect(offline.destination);
      clapSrc.start(t);
      clapSrc.stop(Math.min(safeDuration, t + 0.15));
    }

    // 4. Crisp off-beat Hi-Hat
    const hatTime = t + eighthInterval;
    if (hatTime < safeDuration) {
      const hatSrc = offline.createBufferSource();
      hatSrc.buffer = noiseBuffer;
      const hatFilter = offline.createBiquadFilter();
      hatFilter.type = 'highpass';
      hatFilter.frequency.setValueAtTime(6800, hatTime);

      const hatGain = offline.createGain();
      hatGain.gain.setValueAtTime(0.11, hatTime);
      hatGain.gain.exponentialRampToValueAtTime(0.001, hatTime + 0.055);

      hatSrc.connect(hatFilter);
      hatFilter.connect(hatGain);
      hatGain.connect(offline.destination);
      hatSrc.start(hatTime);
      hatSrc.stop(Math.min(safeDuration, hatTime + 0.06));
    }
  }

  return offline.startRendering();
}

export async function prepareAudioBufferForExport(
  bpm: number,
  durationSeconds: number,
  customAudioBuffer: AudioBuffer | null,
  sampleRate = 44100
): Promise<AudioBuffer> {
  if (!customAudioBuffer) {
    return synthesizeBeatAudioBuffer(bpm, durationSeconds, sampleRate);
  }

  const length = Math.ceil(durationSeconds * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const src = offline.createBufferSource();
  src.buffer = customAudioBuffer;
  src.loop = customAudioBuffer.duration < durationSeconds;

  const gain = offline.createGain();
  gain.gain.setValueAtTime(0.95, 0);
  // Subtle fade out in final 0.25s to avoid click
  if (durationSeconds > 0.5) {
    gain.gain.setValueAtTime(0.95, durationSeconds - 0.25);
    gain.gain.linearRampToValueAtTime(0.01, durationSeconds);
  }

  src.connect(gain);
  gain.connect(offline.destination);
  src.start(0, 0);
  src.stop(durationSeconds);

  return offline.startRendering();
}

export class TimelineAudioController {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private buffer: AudioBuffer | null = null;
  private muted = false;
  private isPlaying = false;
  private startCtxTime = 0;
  private startOffset = 0;
  private fallbackPerfStart = 0;
  private duration = 12;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : 0.85;
      this.gainNode.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  setDuration(duration: number): void {
    this.duration = Math.max(0.5, duration);
  }

  setBuffer(buffer: AudioBuffer | null): void {
    this.buffer = buffer;
    if (this.isPlaying) {
      const current = this.getCurrentTime();
      this.stopSourceOnly();
      this.startPlaybackAt(current);
    }
  }

  async decodeAudioFile(file: File): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    if (!ctx) {
      throw new Error('Browser tidak mendukung Web Audio API.');
    }
    const arrayBuffer = await file.arrayBuffer();
    return ctx.decodeAudioData(arrayBuffer.slice(0));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
  }

  private stopSourceOnly(): void {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.activeSource = null;
    }
  }

  async play(offsetSeconds: number): Promise<void> {
    const clampedOffset = Math.max(0, offsetSeconds % this.duration);
    this.isPlaying = true;
    this.startOffset = clampedOffset;
    this.fallbackPerfStart = performance.now();

    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Continue with fallback clock if autoplay blocked
      }
    }

    if (this.isPlaying) {
      this.startPlaybackAt(clampedOffset);
    }
  }

  private startPlaybackAt(offsetSeconds: number): void {
    this.stopSourceOnly();
    const ctx = this.ensureContext();
    this.startOffset = offsetSeconds;
    this.fallbackPerfStart = performance.now();

    if (!ctx || !this.gainNode || !this.buffer) {
      return;
    }

    this.startCtxTime = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = Math.min(this.buffer.duration, this.duration);

    const safeBufOffset = this.buffer.duration > 0 ? offsetSeconds % this.buffer.duration : 0;
    source.connect(this.gainNode);
    source.start(0, safeBufOffset);
    this.activeSource = source;
  }

  pause(): number {
    const current = this.getCurrentTime();
    this.isPlaying = false;
    this.startOffset = current;
    this.stopSourceOnly();
    return current;
  }

  seek(timeSeconds: number): void {
    const clamped = Math.max(0, Math.min(this.duration, timeSeconds));
    this.startOffset = clamped;
    this.fallbackPerfStart = performance.now();
    if (this.isPlaying) {
      this.startPlaybackAt(clamped);
    }
  }

  getCurrentTime(): number {
    if (!this.isPlaying) {
      return this.startOffset;
    }
    if (this.ctx && this.ctx.state === 'running' && this.buffer) {
      const elapsed = Math.max(0, this.ctx.currentTime - this.startCtxTime);
      return (this.startOffset + elapsed) % this.duration;
    }
    const elapsedFallback = (performance.now() - this.fallbackPerfStart) / 1000;
    return (this.startOffset + elapsedFallback) % this.duration;
  }

  dispose(): void {
    this.isPlaying = false;
    this.stopSourceOnly();
    this.buffer = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.gainNode = null;
    }
  }
}
