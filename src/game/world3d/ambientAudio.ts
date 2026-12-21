/**
 * Lightweight user-gesture-gated Web Audio ambient city bed.
 * Uses filtered noise synthesis (zero external audio files, zero 404s).
 */
export class WorldAmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private fountainGain: GainNode | null = null;
  private enabled = false;
  private initialized = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next && !this.initialized) {
      this.initContext();
    }
    if (!this.ctx || !this.masterGain) return;
    if (next) {
      void this.ctx.resume().catch(() => {});
      this.masterGain.gain.setTargetAtTime(0.08, this.ctx.currentTime, 0.25);
    } else {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.2);
    }
  }

  public updateSpatial(distanceToFountain: number): void {
    if (!this.enabled || !this.ctx || !this.fountainGain) return;
    const proximity = Math.max(0, Math.min(1, 1 - distanceToFountain / 18));
    this.fountainGain.gain.setTargetAtTime(proximity * 0.22, this.ctx.currentTime, 0.15);
  }

  public playSoftChime(): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  private initContext(): void {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = new AudioCtor();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);

      // Gentle Seoul city breeze buffer (2 seconds looped noise)
      const sampleRate = ctx.sampleRate;
      const bufferLen = sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferLen, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferLen; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 1.8;
      }

      const breezeSrc = ctx.createBufferSource();
      breezeSrc.buffer = noiseBuffer;
      breezeSrc.loop = true;
      const breezeFilter = ctx.createBiquadFilter();
      breezeFilter.type = 'lowpass';
      breezeFilter.frequency.value = 340;
      breezeSrc.connect(breezeFilter);
      breezeFilter.connect(master);
      breezeSrc.start();

      // Soft plaza fountain trickle band-pass noise
      const fountainSrc = ctx.createBufferSource();
      fountainSrc.buffer = noiseBuffer;
      fountainSrc.loop = true;
      const fountainFilter = ctx.createBiquadFilter();
      fountainFilter.type = 'bandpass';
      fountainFilter.frequency.value = 1450;
      fountainFilter.Q.value = 1.4;
      const fGain = ctx.createGain();
      fGain.gain.value = 0;
      fountainSrc.connect(fountainFilter);
      fountainFilter.connect(fGain);
      fGain.connect(master);
      fountainSrc.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.fountainGain = fGain;
      this.initialized = true;
    } catch {
      this.initialized = false;
    }
  }

  public dispose(): void {
    this.enabled = false;
    try {
      if (this.ctx) {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // ignore
    }
    this.ctx = null;
    this.masterGain = null;
    this.fountainGain = null;
    this.initialized = false;
  }
}
