// Zero-asset procedural arcade Web Audio synthesizer

const VOL_KEY = 'ppsoccer_volume';
const MUTE_KEY = 'ppsoccer_muted';

export class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = (() => {
      try {
        const raw = localStorage.getItem(VOL_KEY);
        if (raw !== null) {
          const n = Number(raw);
          if (Number.isFinite(n)) return Math.max(0, Math.min(1, n));
        }
      } catch {}
      return 0.8;
    })();
    this.muted = (() => {
      try {
        return localStorage.getItem(MUTE_KEY) === '1';
      } catch {
        return false;
      }
    })();
  }

  _syncGain() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    this._syncGain();
    if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  getVolume() {
    return this.volume;
  }

  setVolume(vol) {
    const v = Math.max(0, Math.min(1, Number(vol) || 0));
    this.volume = v;
    try {
      localStorage.setItem(VOL_KEY, String(Math.round(v * 100) / 100));
    } catch {}
    if (v > 0 && this.muted) {
      this.muted = false;
      try {
        localStorage.setItem(MUTE_KEY, '0');
      } catch {}
    }
    this._syncGain();
    return this.volume;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {}
    this._syncGain();
    if (!this.muted) this.unlock();
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  _out() {
    return this.masterGain || this.ctx.destination;
  }

  _ready() {
    if (this.muted || this.volume <= 0.001) return false;
    if (!this.ctx) this.unlock();
    return this.ctx && this.ctx.state === 'running';
  }

  playWhistle() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2480, now);
    osc.frequency.linearRampToValueAtTime(2720, now + 0.08);
    osc.frequency.setValueAtTime(2580, now + 0.28);

    lfo.frequency.setValueAtTime(36, now);
    lfoGain.gain.setValueAtTime(95, now);
    lfo.connect(lfoGain).connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    gain.gain.setValueAtTime(0.09, now + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(gain).connect(this._out());
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.36);
    lfo.stop(now + 0.36);
  }

  playCountdownTick(isFinal = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isFinal ? 880 : 580, now);
    osc.frequency.exponentialRampToValueAtTime(isFinal ? 660 : 420, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this._out());
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playKick(power = 0.7) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175 + power * 60, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    gain.gain.setValueAtTime(0.18 + power * 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this._out());
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playPass() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.09);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this._out());
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playBounce() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.07);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(this._out());
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playBump(intensity = 0.6) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(300 + intensity * 120, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    gain.gain.setValueAtTime(0.11 * Math.max(0.4, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(this._out());
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playPostClang() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [520, 990, 1480].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.09 / (i + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain).connect(this._out());
      osc.start(now);
      osc.stop(now + 0.44);
    });
  }

  playSave() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(160, now);
    thud.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    thudGain.gain.setValueAtTime(0.2, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    thud.connect(thudGain).connect(this._out());
    thud.start(now);
    thud.stop(now + 0.16);

    const chime = this.ctx.createOscillator();
    const chimeGain = this.ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(660, now + 0.03);
    chime.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    chimeGain.gain.setValueAtTime(0.09, now + 0.03);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    chime.connect(chimeGain).connect(this._out());
    chime.start(now + 0.03);
    chime.stop(now + 0.24);
  }

  playGoalFanfare() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(gain).connect(this._out());
      osc.start(start);
      osc.stop(start + 0.58);
    });
  }

  playGoldenGoalAlert() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const seq = [440, 659.25, 880];
    seq.forEach((freq, idx) => {
      const start = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(gain).connect(this._out());
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  playChampionFanfare() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5];
    const times = [0, 0.1, 0.2, 0.32, 0.52, 0.64, 0.8];
    notes.forEach((freq, idx) => {
      const start = now + times[idx];
      const dur = idx === notes.length - 1 ? 0.95 : 0.32;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain).connect(this._out());
      osc.start(start);
      osc.stop(start + dur + 0.03);
    });
  }

  playButton() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(this._out());
    osc.start(now);
    osc.stop(now + 0.08);
  }
}
