/**
 * Mood Sync — Native Web Audio Engine
 * Procedural generative ambient music synthesizer and authentic vinyl crackle/needle-drop FX.
 * Zero external audio assets required.
 */

class WebAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.crackleGain = null;
    this.musicGain = null;
    this.currentTrack = null;
    this.isPlaying = false;
    this.intervalId = null;
    this.currentVolume = 0.8;
    this.activeOscillators = [];
  }

  init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioContext();

    // Master Gain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.currentVolume, this.ctx.currentTime);
    this.masterGain.connect(this.ctx.destination);

    // Music Sub-gain
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.setValueAtTime(0.7, this.ctx.currentTime);
    this.musicGain.connect(this.masterGain);

    // Vinyl Crackle Sub-gain
    this.crackleGain = this.ctx.createGain();
    this.crackleGain.gain.setValueAtTime(0.06, this.ctx.currentTime);
    this.crackleGain.connect(this.masterGain);

    this.startVinylNoise();
  }

  // Generate subtle continuous vinyl surface crackle
  startVinylNoise() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      // Soft pink/brown noise with occasional vinyl pops
      const isPop = Math.random() < 0.0006;
      data[i] = isPop ? (Math.random() * 2 - 1) * 0.4 : (Math.random() * 2 - 1) * 0.03;
    }

    const noiseNode = this.ctx.createBufferSource();
    noiseNode.buffer = buffer;
    noiseNode.loop = true;

    // Filter to give warm analog tape characteristic
    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(1200, this.ctx.currentTime);
    bandpass.Q.setValueAtTime(0.8, this.ctx.currentTime);

    noiseNode.connect(bandpass);
    bandpass.connect(this.crackleGain);
    noiseNode.start();
  }

  // Realistic needle drop acoustic effect
  playNeedleDrop() {
    this.init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    
    // Low mechanical thud
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.12);

    oscGain.gain.setValueAtTime(0.35, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  // Play generative musical chords tailored to track scale & tempo
  playTrack(track) {
    this.init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    this.currentTrack = track;
    this.isPlaying = true;
    this.stopArpeggiator();
    this.playNeedleDrop();

    // Start harmonic arpeggiator
    const bpm = track.tempo || 100;
    const intervalMs = (60 / bpm) * 1000;
    let step = 0;

    const playStep = () => {
      if (!this.isPlaying || !this.currentTrack) return;
      const notes = this.currentTrack.scale || [261.63, 329.63, 392.00, 523.25];
      const freq = notes[step % notes.length];
      this.triggerTone(freq, intervalMs / 1000 * 1.8, track.valence / 100);
      step++;
    };

    playStep();
    this.intervalId = setInterval(playStep, intervalMs);
  }

  triggerTone(frequency, duration, valence = 0.5) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    // Soft warm sound using sine / warm triangle
    osc.type = valence > 0.6 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(frequency, now);

    // Warm low-pass filter
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600 + valence * 1800, now);

    // Smooth envelope attack and release
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc.start(now);
    osc.stop(now + duration + 0.05);

    this.activeOscillators.push(osc);
    if (this.activeOscillators.length > 20) {
      this.activeOscillators.splice(0, 10);
    }
  }

  stopArpeggiator() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  pause() {
    this.isPlaying = false;
    this.stopArpeggiator();
  }

  resume() {
    if (this.currentTrack) {
      this.playTrack(this.currentTrack);
    }
  }

  setVolume(vol) {
    this.currentVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.currentVolume, this.ctx.currentTime, 0.05);
    }
  }
}

export const audioEngine = new WebAudioEngine();
