/**
 * Bộ tổng hợp âm thanh WebAudio nhẹ 100% offline để dev nghe thử nhịp Sound Marker
 * trên Timeline 20 TPS (chém gió, nổ AoE, lửa, chuông năng lượng).
 */
class ProceduralSoundSynth {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public play(soundId: string, volume = 0.6, pitch = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    const safeVol = Math.max(0.05, Math.min(1, volume)) * 0.22;
    const safePitch = Math.max(0.4, Math.min(2.2, pitch));
    gain.connect(ctx.destination);

    const lower = soundId.toLowerCase();
    if (lower.includes("explode") || lower.includes("boom") || lower.includes("thunder")) {
      // Tiếng nổ trầm (noise burst + lowpass)
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(110 * safePitch, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.28);
      gain.gain.setValueAtTime(safeVol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.31);
    } else if (lower.includes("sweep") || lower.includes("slash") || lower.includes("attack")) {
      // Tiếng vung kiếm gió
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520 * safePitch, now);
      osc.frequency.exponentialRampToValueAtTime(140 * safePitch, now + 0.16);
      gain.gain.setValueAtTime(safeVol * 0.9, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.19);
    } else {
      // Tiếng chuông/tụ lực năng lượng
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(440 * safePitch, now);
      osc.frequency.exponentialRampToValueAtTime(660 * safePitch, now + 0.14);
      gain.gain.setValueAtTime(safeVol * 0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.17);
    }
  }
}

export const soundSynth = new ProceduralSoundSynth();
