/**
 * A short, quiet burst of band-passed noise, like a radio squelch.
 * Generated with the Web Audio API, so no audio file is needed.
 * The AudioContext is created on first enable (a user gesture), as browsers require.
 */
export class RadioStatic {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  enable(): void {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return;
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.noise) {
      const length = Math.floor(this.ctx.sampleRate * 0.18);
      this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
  }

  play(): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise || ctx.state !== 'running') return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1800;
    band.Q.value = 0.9;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    source.connect(band).connect(gain).connect(ctx.destination);
    source.start(now);
    source.stop(now + 0.2);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.noise = null;
  }
}
