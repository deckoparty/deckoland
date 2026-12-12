// Tiny synthesized sound effects. Audio starts muted and only runs after the player turns it on.
export class Sound {
  enabled = false;
  private ctx: AudioContext | null = null;

  /** Returns true when sound is now on. Throws when the browser has no audio context. */
  toggle(): boolean {
    const Context =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    this.ctx ??= new Context();
    this.enabled = !this.enabled;
    if (this.enabled) this.ctx.resume().catch(() => {});
    return this.enabled;
  }

  // Short mallet notes. Scheduling against the audio clock keeps the intervals steady on a busy frame.
  chime(notes: readonly number[]): void {
    const ctx = this.ctx;
    if (!this.enabled || !ctx || ctx.state !== 'running') return;
    for (const [i, hz] of notes.entries()) {
      const at = ctx.currentTime + i * 0.087;
      const voice = ctx.createOscillator();
      const gain = ctx.createGain();
      voice.frequency.setValueAtTime(hz, at);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.038, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.39);
      voice.connect(gain).connect(ctx.destination);
      voice.start(at);
      voice.stop(at + 0.4);
    }
  }

  beep(hz = 0, duration = 0.045): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    o.type = 'sine';
    o.frequency.setValueAtTime(hz || 140, now);
    o.frequency.exponentialRampToValueAtTime((hz || 140) * 0.64, now + duration);
    g.gain.setValueAtTime(0.041, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    o.connect(g).connect(this.ctx.destination);
    o.start(now);
    o.stop(now + duration + 0.02);
  }
}
