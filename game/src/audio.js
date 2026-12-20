// audio.js — every sound is synthesised with WebAudio: the radial engine,
// slipstream wind, ring chimes, stall warning and the landing thump.
// No audio files, so the game plays offline from its own folder.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  // Browsers only allow audio after a gesture; main.js calls this on the
  // first key press or click, and it is safe to call again.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    // Engine: a low sawtooth plus a sub sine, through a muffling filter.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 31;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter);
    sub.connect(engineFilter);
    engineFilter.connect(this.engineGain).connect(ctx.destination);
    this.engineOsc.start();
    sub.start();
    this.subOsc = sub;

    // Wind: looped white noise, brighter and louder as speed builds.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSource = ctx.createBufferSource();
    windSource.buffer = noise;
    windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSource.connect(this.windFilter).connect(this.windGain).connect(ctx.destination);
    windSource.start();
  }

  // Called every frame while flying; throttle and speed shape the mix.
  setEngine(throttle, speed, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = running ? 52 + throttle * 88 : 0;
    this.engineOsc.frequency.setTargetAtTime(Math.max(rpm, 1), t, 0.08);
    if (this.subOsc) this.subOsc.frequency.setTargetAtTime(Math.max(rpm / 2, 1), t, 0.08);
    const engineLevel = this.muted || !running ? 0 : 0.028 + throttle * 0.05;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.1);
    const windLevel = this.muted ? 0 : Math.min(0.09, Math.max(0, (speed - 24) / 900));
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + speed * 11, t, 0.15);
  }

  tone(freq, when, length, type = 'sine', level = 0.12) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const start = ctx.currentTime + when;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  ringChime(streak) {
    const base = 660 + Math.min(streak, 6) * 55;
    this.tone(base, 0, 0.5, 'sine', 0.14);
    this.tone(base * 1.5, 0.07, 0.55, 'sine', 0.1);
  }

  missBuzz() {
    this.tone(196, 0, 0.28, 'square', 0.045);
    this.tone(185, 0.1, 0.3, 'square', 0.04);
  }

  stallWarning() {
    this.tone(1180, 0, 0.12, 'square', 0.035);
  }

  thump(hard) {
    this.tone(hard ? 58 : 82, 0, hard ? 0.7 : 0.4, 'sine', hard ? 0.3 : 0.18);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.7, 'triangle', 0.13));
  }

  click() {
    this.tone(880, 0, 0.07, 'triangle', 0.06);
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
