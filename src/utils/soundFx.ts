class SoundEffects {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.06,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  public playMatched() {
    this.playTone(523.25, 0.18, 'triangle', 0.055, 0);
    this.playTone(659.25, 0.24, 'triangle', 0.055, 0.09);
  }

  public playBubble() {
    this.playTone(620, 0.09, 'sine', 0.035, 0, 740);
  }

  public playHandRequest() {
    this.playTone(440, 0.14, 'sine', 0.045, 0, 520);
  }

  public playHandAccepted() {
    this.playTone(587.33, 0.18, 'triangle', 0.05, 0);
    this.playTone(783.99, 0.28, 'triangle', 0.05, 0.09);
  }

  public playHandRejected() {
    // Playful comic slide down
    this.playTone(420, 0.14, 'triangle', 0.055, 0, 210);
    this.playTone(250, 0.12, 'sine', 0.04, 0.09, 170);
  }

  public playPartnerLeft() {
    this.playTone(392, 0.25, 'sine', 0.04, 0, 293.66);
  }
}

export const soundFx = new SoundEffects();
