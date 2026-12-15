/**
 * Mood Sync — Native Web Audio Engine
 * The sound of the demo records: music written by composer.js, under vinyl crackle and a needle drop.
 * Zero external audio assets required.
 */

import { compose, createDesk, createPerformance, playBar } from './composer.js';

// How far ahead bars are queued. Generous, because hidden tabs only wake about once a second
const LOOKAHEAD = 2.5;
const CRACKLE_LEVEL = 0.06;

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
    this.desk = null;
    this.performance = null;  // the notes of the record playing now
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
    this.crackleGain.gain.setValueAtTime(0, this.ctx.currentTime);
    this.crackleGain.connect(this.masterGain);

    this.desk = createDesk(this.ctx, this.musicGain);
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

  // Play the record's piece from `position` seconds, starting on the nearest bar before it
  playTrack(track, position = 0) {
    this.init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.currentTrack = track;
    this.isPlaying = true;
    this.playNeedleDrop();
    this.crackleGain.gain.setTargetAtTime(CRACKLE_LEVEL, this.ctx.currentTime, 0.1);
    this.startPiece(position, 0.25);
  }

  startPiece(position, delay) {
    this.stopPiece();
    const piece = compose(this.currentTrack);
    this.performance = createPerformance(this.ctx, this.desk, piece);
    let bar = Math.floor(position / piece.barSeconds);
    let at = this.ctx.currentTime + delay;
    const queue = () => {
      // After a long sleep, carry on from now rather than rushing through the missed bars
      if (at < this.ctx.currentTime) at = this.ctx.currentTime + 0.05;
      while (bar < piece.bars && at < this.ctx.currentTime + LOOKAHEAD) {
        playBar(this.performance, piece, bar, at);
        bar += 1;
        at += piece.barSeconds;
      }
    };
    queue();
    this.intervalId = setInterval(queue, 400);
  }

  stopPiece() {
    clearInterval(this.intervalId);
    this.intervalId = null;
    this.performance?.stop();
    this.performance = null;
  }

  seek(seconds) {
    // Dragging sends many positions; the music moves once the hand settles
    clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => {
      if (this.isPlaying) this.startPiece(seconds, 0.05);
    }, 140);
  }

  pause() {
    this.isPlaying = false;
    clearTimeout(this.seekTimer);
    this.stopPiece();
    if (this.ctx) this.crackleGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
  }

  setVolume(vol) {
    this.currentVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.currentVolume, this.ctx.currentTime, 0.05);
    }
  }
}

export const audioEngine = new WebAudioEngine();
