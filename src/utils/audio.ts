import { isWithinQuietHours, loadQuietPrefs } from './streaks';

/**
 * enmmoe Audio Controller
 * Gentle Web Audio API chimes that respect user Sound Effects toggle,
 * Pause Push Alerts / Mute settings, and Quiet Hours schedule.
 */

class SoundEffects {
  private ctx: AudioContext | null = null;

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        try {
          this.ctx = new Ctx();
        } catch {
          return null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    try {
      const prefs = loadQuietPrefs();
      if (!prefs.soundEffectsEnabled) return true;
      if (isWithinQuietHours(prefs)) return true;
      if (localStorage.getItem('enmmoe_mute_notifs') === 'true') return true;
      return false;
    } catch {
      return true;
    }
  }

  public setMuted(muted: boolean) {
    try {
      const prefs = loadQuietPrefs();
      localStorage.setItem(
        'enmmoe_quiet_and_sensory_prefs_v1',
        JSON.stringify({ ...prefs, soundEffectsEnabled: !muted })
      );
    } catch {}
  }

  public toggleMute(): boolean {
    const nextMuted = !this.isMuted();
    this.setMuted(nextMuted);
    return nextMuted;
  }

  private playChime(freq: number, durationSec: number, gainPeak = 0.04, type: OscillatorType = 'sine', delaySec = 0) {
    if (this.isMuted()) return;
    const ctx = this.getAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.01);
    } catch {}
  }

  public playClick() {
    this.playChime(660, 0.045, 0.025, 'sine');
  }

  public playTone() {
    this.playChime(523.25, 0.09, 0.03, 'sine');
  }

  public playPop() {
    this.playChime(784, 0.06, 0.03, 'triangle');
  }

  public playSuccess() {
    this.playChime(587.33, 0.09, 0.03, 'sine', 0);
    this.playChime(880, 0.14, 0.035, 'sine', 0.07);
  }

  public playReward() {
    this.playChime(659.25, 0.09, 0.03, 'sine', 0);
    this.playChime(783.99, 0.09, 0.03, 'sine', 0.08);
    this.playChime(1046.5, 0.18, 0.04, 'sine', 0.16);
  }

  public playSpin() {
    this.playClick();
  }
  public playPremium() {
    this.playReward();
  }
  public playLevelUp() {
    this.playReward();
  }
  public playJackpot() {
    this.playReward();
  }
  public playKiss() {
    this.playPop();
  }
  public playGift() {
    this.playSuccess();
  }
  public playMatch() {
    this.playSuccess();
  }
  public playFail() {
    this.playChime(240, 0.12, 0.025, 'sine');
  }
}

export const soundFX = new SoundEffects();

export function playSubtleChime(kind: 'streak' | 'message' | 'like' = 'streak') {
  if (kind === 'streak') soundFX.playSuccess();
  else if (kind === 'like') soundFX.playPop();
  else soundFX.playTone();
}
