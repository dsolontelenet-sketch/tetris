// js/AudioEngine.js
// ─────────────────────────────────────────────────────────
// Procedural sound effects via Web Audio API
// No external assets required
// ─────────────────────────────────────────────────────────

export class AudioEngine {
  constructor() {
    this.ctx     = null;
    this.enabled = true;
    this.volume  = 0.7;
    this.music   = null;
    this.musicEnabled = true;
    this._musicNodes = [];
  }

  _getCtx() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  _master() {
    const ctx  = this._getCtx();
    const gain = ctx.createGain();
    gain.gain.value = this.volume;
    gain.connect(ctx.destination);
    return gain;
  }

  _tone(freq, type, duration, gainVal = 0.3, fadeOut = true) {
    if (!this.enabled) return;
    try {
      const ctx    = this._getCtx();
      const osc    = ctx.createOscillator();
      const gain   = ctx.createGain();
      const master = this._master();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      if (fadeOut) {
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      }

      osc.connect(gain);
      gain.connect(master);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + duration);
    } catch {}
  }

  _noise(duration, gainVal = 0.1) {
    if (!this.enabled) return;
    try {
      const ctx     = this._getCtx();
      const bufLen  = ctx.sampleRate * duration;
      const buf     = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data    = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

      const src    = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain   = ctx.createGain();
      const master = this._master();

      src.buffer    = buf;
      filter.type   = 'bandpass';
      filter.frequency.value = 200;
      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
    } catch {}
  }

  // ── SFX ──────────────────────────────────────────────
  playMove() {
    this._tone(220, 'square', 0.05, 0.08);
  }

  playRotate() {
    this._tone(330, 'square', 0.08, 0.1);
    setTimeout(() => this._tone(440, 'square', 0.06, 0.06), 30);
  }

  playLock() {
    this._noise(0.12, 0.15);
    this._tone(110, 'sawtooth', 0.1, 0.12);
  }

  playLineClear(count) {
    const freqs = [523, 659, 784, 1047];
    for (let i = 0; i < Math.min(count, 4); i++) {
      setTimeout(() => this._tone(freqs[i], 'square', 0.15, 0.2), i * 60);
    }
    if (count === 4) {
      setTimeout(() => this._tone(2093, 'sine', 0.3, 0.35), 250);
    }
  }

  playHardDrop() {
    this._tone(150, 'sawtooth', 0.08, 0.25);
    this._noise(0.08, 0.2);
  }

  playHold() {
    this._tone(392, 'triangle', 0.1, 0.15);
    setTimeout(() => this._tone(523, 'triangle', 0.1, 0.12), 80);
  }

  playGarbage() {
    this._tone(80, 'sawtooth', 0.25, 0.3);
    this._noise(0.2, 0.15);
  }

  playWin() {
    const melody = [523, 659, 784, 1047, 784, 1047, 1319];
    melody.forEach((f, i) => setTimeout(() => this._tone(f, 'sine', 0.2, 0.3), i * 100));
  }

  playLose() {
    const melody = [523, 440, 349, 294, 247];
    melody.forEach((f, i) => setTimeout(() => this._tone(f, 'sawtooth', 0.25, 0.25), i * 150));
  }

  playCombo(combo) {
    const freqs = [440, 550, 660, 770, 880, 990, 1100];
    const f = freqs[Math.min(combo - 1, freqs.length - 1)];
    this._tone(f, 'sine', 0.15, 0.3);
    setTimeout(() => this._tone(f * 1.5, 'sine', 0.1, 0.2), 80);
  }

  playPowerup() {
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this._tone(440 + i * 110, 'sine', 0.1, 0.15), i * 50);
    }
  }

  playSendGarbage() {
    this._tone(200, 'sawtooth', 0.15, 0.2);
    setTimeout(() => this._tone(150, 'sawtooth', 0.1, 0.2), 80);
  }

  playCountdown(n) {
    if (n === 0) {
      this._tone(880, 'square', 0.3, 0.4);
    } else {
      this._tone(440, 'square', 0.2, 0.3);
    }
  }

  // ── Background music (chiptune arpeggios) ─────────────
  startMusic() {
    if (!this.musicEnabled || this.music) return;
    try {
      const ctx = this._getCtx();
      // Simple chiptune loop using oscillator scheduling
      this._scheduleMusic(ctx);
    } catch {}
  }

  stopMusic() {
    this._musicNodes.forEach(n => { try { n.stop(); } catch {} });
    this._musicNodes = [];
    this.music = null;
  }

  _scheduleMusic(ctx) {
    // Simple looping arpeggio pattern
    const notes = [130.8, 164.8, 196.0, 246.9, 261.6, 329.6, 392.0, 493.9];
    const pattern = [0,2,4,7, 4,2,0,2, 3,5,7,9, 7,5,3,5];
    const bpm = 160;
    const beatDur = 60 / bpm;
    let t = ctx.currentTime + 0.1;

    const loop = () => {
      if (!this.musicEnabled) return;
      pattern.forEach((noteIdx, i) => {
        const freq = notes[noteIdx % notes.length];
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        const mast = ctx.createGain();
        mast.gain.value = this.volume * 0.12;
        osc.type = 'square';
        osc.frequency.value = freq;
        osc.detune.value = -1200; // one octave down
        gain.gain.setValueAtTime(0.4, t + i * beatDur);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * beatDur + beatDur * 0.8);
        osc.connect(gain);
        gain.connect(mast);
        mast.connect(ctx.destination);
        osc.start(t + i * beatDur);
        osc.stop(t + i * beatDur + beatDur);
        this._musicNodes.push(osc);
      });

      t += pattern.length * beatDur;
      this.music = setTimeout(loop, (pattern.length * beatDur - 0.1) * 1000);
    };
    loop();
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
  }

  setSfxEnabled(v)   { this.enabled = v; }
  setMusicEnabled(v) {
    this.musicEnabled = v;
    if (v) this.startMusic();
    else   this.stopMusic();
  }
}
