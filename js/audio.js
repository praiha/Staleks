(function (global) {
  'use strict';

  const Staleks = (global.Staleks = global.Staleks || {});

  class SoundSynth {
    constructor() {
      this.ctx = null;
      this.enabled = true;
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
    }

    isEnabled() {
      return this.enabled;
    }

    _ensureContext() {
      if (!this.enabled) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _tone({ type = 'square', freq = 440, endFreq = null, duration = 0.08, gain = 0.08, delay = 0 }) {
      const ctx = this._ensureContext();
      if (!ctx) return;

      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
      }

      amp.gain.setValueAtTime(0.0001, t0);
      amp.gain.linearRampToValueAtTime(gain, t0 + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.01);
    }

    _noise({ duration = 0.14, gain = 0.1, delay = 0, highpass = 400 }) {
      const ctx = this._ensureContext();
      if (!ctx) return;

      const sampleRate = ctx.sampleRate;
      const frameCount = Math.max(1, Math.floor(sampleRate * duration));
      const buffer = ctx.createBuffer(1, frameCount, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = highpass;

      const amp = ctx.createGain();
      const t0 = ctx.currentTime + delay;
      amp.gain.setValueAtTime(gain, t0);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      src.connect(filter);
      filter.connect(amp);
      amp.connect(ctx.destination);
      src.start(t0);
    }

    playStep() {
      this._tone({ type: 'triangle', freq: 520, endFreq: 340, duration: 0.045, gain: 0.05 });
    }

    playCrash(count = 1) {
      const intensity = Math.min(4, Math.max(1, count));
      this._noise({ duration: 0.12 + intensity * 0.03, gain: 0.08 + intensity * 0.02, highpass: 300 });
      this._tone({ type: 'sawtooth', freq: 180 + intensity * 35, endFreq: 55, duration: 0.16, gain: 0.08 });
      if (count >= 2) {
        this._tone({ type: 'square', freq: 523.25, endFreq: 783.99, duration: 0.14, gain: 0.055, delay: 0.05 });
      }
    }

    playSonic() {
      this._tone({ type: 'sine', freq: 640, endFreq: 1680, duration: 0.22, gain: 0.09 });
      this._tone({ type: 'triangle', freq: 920, endFreq: 420, duration: 0.26, gain: 0.06, delay: 0.04 });
      this._noise({ duration: 0.18, gain: 0.05, delay: 0.03, highpass: 1800 });
    }

    playTeleport() {
      const notes = [440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((freq, idx) => {
        this._tone({
          type: 'sine',
          freq,
          endFreq: freq * 1.06,
          duration: 0.055,
          gain: 0.055,
          delay: idx * 0.028
        });
      });
    }

    playLastStandTick(stepIndex = 0) {
      const freq = 320 + Math.min(12, stepIndex) * 28;
      this._tone({ type: 'square', freq, endFreq: freq * 0.92, duration: 0.04, gain: 0.04 });
    }

    playBlocked() {
      this._tone({ type: 'sawtooth', freq: 155, endFreq: 130, duration: 0.06, gain: 0.06, delay: 0 });
      this._tone({ type: 'sawtooth', freq: 130, endFreq: 105, duration: 0.08, gain: 0.06, delay: 0.07 });
    }

    playLevelClear() {
      const fanfare = [523.25, 659.25, 783.99, 1046.5];
      fanfare.forEach((freq, idx) => {
        this._tone({
          type: 'square',
          freq,
          duration: idx === fanfare.length - 1 ? 0.22 : 0.09,
          gain: 0.055,
          delay: idx * 0.075
        });
      });
    }

    playGameOver() {
      const sting = [392, 349.23, 311.13, 220];
      sting.forEach((freq, idx) => {
        this._tone({
          type: 'sawtooth',
          freq,
          endFreq: freq * 0.85,
          duration: idx === sting.length - 1 ? 0.34 : 0.12,
          gain: 0.07,
          delay: idx * 0.11
        });
      });
      this._noise({ duration: 0.25, gain: 0.08, delay: 0.02, highpass: 220 });
    }
  }

  Staleks.Audio = new SoundSynth();
})(typeof window !== 'undefined' ? window : globalThis);
