/**
 * Mood Sync — The composer
 * Writes the demo records' music as it plays, one bar at a time, from what each record says
 * about itself: the mood picks the instruments, chords and beat; energy sets how full and busy
 * it gets; valence how bright it sounds; tempo and key are the record's own. The same record
 * always plays the same piece. Works on any audio context, so a piece can be rendered offline.
 */

// Repeatable randomness: one record, one piece
function seeded(seed) {
  let a = (seed * 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Chords are scale steps (0 = home). Beats are 16 sixteenths: x plays, . rests
const STYLES = {
  Euphoric: {
    chords: [[0, 4, 5, 3], [3, 4, 0, 5]], lead: 'pluck', pad: 0.5, trim: 1,
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: '..x...x...x.x.x.'
  },
  Energetic: {
    chords: [[0, 5, 3, 4], [0, 3, 5, 4]], lead: 'synth', pad: 0.35, trim: 1,
    kick: 'x...x...x...x.x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx', bass: 'x.xx.xx.x.xx.xx.'
  },
  Intense: {
    chords: [[0, 5, 6, 4], [0, 0, 5, 6]], minor: true, lead: 'synth', pad: 0.55, trim: 1,
    kick: 'x.....x...x.....', snare: '....x..x.x..x..x', hat: 'x.xxx.x.x.xxx.x.', bass: 'x..x..x.x..x..x.'
  },
  Dreamy: {
    chords: [[3, 0, 5, 4], [0, 2, 3, 4]], sevenths: true, lead: 'bell', pad: 0.8, trim: 0.85,
    kick: 'x.........x.....', snare: '........r.......', hat: '....x.......x...', bass: 'x.......x.......'
  },
  Melancholic: {
    chords: [[0, 5, 2, 6], [0, 3, 5, 4]], minor: true, lead: 'piano', pad: 0.6, trim: 0.82,
    kick: '................', snare: '................', hat: '................', bass: 'x...............'
  },
  Calm: {
    chords: [[0, 3, 0, 4], [0, 5, 3, 4]], lead: 'harp', pad: 0.6, trim: 0.74,
    kick: '................', snare: '................', hat: '................', bass: 'x.......x.......'
  },
  Focused: {
    chords: [[1, 4, 0, 5], [0, 5, 1, 4]], sevenths: true, swing: 0.16, lead: 'piano', pad: 0.45, trim: 0.82,
    kick: 'x......x..x.....', snare: '....r.......r...', hat: 'x.x.x.x.x.x.x.x.', bass: 'x......x..x.....'
  }
};

// Everything about a piece that doesn't change from bar to bar
export function compose(track) {
  const style = STYLES[track.mood] || STYLES.Dreamy;
  const rand = seeded(track.id * 7 + 3);
  const root = Math.round(69 + 12 * Math.log2((track.scale?.[0] || 261.63) / 440));
  const beat = 60 / (track.tempo || 100);
  const energy = track.energy / 100;
  const chords = style.chords[Math.floor(rand() * style.chords.length)];

  // Two short melodies, each two bars of sixteenths: a question and an answer
  const density = 0.14 + energy * 0.2;
  const motif = () => Array.from({ length: 32 }, (_, i) => {
    const strong = i % 8 === 0 ? 0.55 : i % 4 === 0 ? 0.25 : i % 2 === 0 ? 0.08 : -0.1;
    return rand() < density + strong ? Math.floor(rand() * 5) : null;
  });

  return {
    style,
    scale: style.minor ? MINOR : MAJOR,
    root: ((root - 48) % 12) + 48,          // home note in the octave below middle C
    barSeconds: beat * 4,
    bars: Math.max(8, Math.ceil(track.duration / (beat * 4))),
    chords,
    motifs: [motif(), motif()],
    energy,
    bright: track.valence / 100
  };
}

// Which parts play in this bar: the piece builds, breathes every so often, and winds down
function arrangement(piece, bar) {
  const left = piece.bars - bar;
  if (left <= 2) return { pad: true };
  if (bar < 2) return { pad: true, sparse: true, lead: bar > 0 };
  if (bar < 4) return { pad: true, lead: true, bass: true };
  const inPhrase = bar % 16;
  if (inPhrase >= 12 && inPhrase < 14) return { pad: true, lead: true, sparse: true };   // breath
  return { pad: true, lead: inPhrase !== 11, bass: true, drums: left > 4, fill: inPhrase === 15 };
}

// Scale step to a note, carrying on into the octaves above and below
const note = (piece, step, octave = 0) =>
  piece.root + 12 * (octave + Math.floor(step / 7)) + piece.scale[((step % 7) + 7) % 7];

// ---------------------------------------------------------------------------
// The desk: dry sound, a room, an echo, and a limiter so nothing ever clips
// ---------------------------------------------------------------------------
function noiseBuffer(ctx, seconds, decay = 0) {
  const rand = seeded(11);
  const buffer = ctx.createBuffer(decay ? 2 : 1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (rand() * 2 - 1) * (decay ? (1 - i / data.length) ** decay : 1);
  }
  return buffer;
}

export function createDesk(ctx, destination) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 8;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.2;
  limiter.connect(destination);

  const dry = ctx.createGain();
  dry.connect(limiter);

  const room = ctx.createConvolver();
  room.buffer = noiseBuffer(ctx, 2.4, 2.6);
  const roomLevel = ctx.createGain();
  roomLevel.gain.value = 0.5;
  room.connect(roomLevel).connect(limiter);

  const echo = ctx.createDelay(2);
  const feedback = ctx.createGain();
  feedback.gain.value = 0.32;
  const echoLevel = ctx.createGain();
  echoLevel.gain.value = 0.5;
  echo.connect(feedback).connect(echo);
  echo.connect(echoLevel);
  echoLevel.connect(limiter);
  echoLevel.connect(room);

  return { dry, room, echo, noise: noiseBuffer(ctx, 1) };
}

// Each performance has its own sends, so stopping one silences every note it has already queued
export function createPerformance(ctx, desk, piece, level = 1) {
  const bus = ctx.createGain();
  bus.gain.value = level * piece.style.trim;
  const room = ctx.createGain();
  const echo = ctx.createGain();
  const out = ctx.createGain();
  out.connect(bus);
  bus.connect(desk.dry);
  room.connect(desk.room);
  echo.connect(desk.echo);
  desk.echo.delayTime.value = Math.min(1.9, (piece.barSeconds / 4) * 0.75);
  return {
    ctx, out, room, echo, noise: desk.noise,
    stop(at = ctx.currentTime, fade = 0.12) {
      [bus, room, echo].forEach((g) => {
        g.gain.cancelScheduledValues(at);
        g.gain.setValueAtTime(g.gain.value, at);
        g.gain.linearRampToValueAtTime(0, at + fade);
      });
      setTimeout(() => [out, bus, room, echo].forEach((g) => g.disconnect()), (fade + 0.2) * 1000);
    }
  };
}

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------
function strip(p, level, { room = 0.2, echo = 0, pan = 0 } = {}) {
  const gain = p.ctx.createGain();
  const last = pan && p.ctx.createStereoPanner ? p.ctx.createStereoPanner() : gain;
  if (last !== gain) { last.pan.value = pan; gain.connect(last); }
  last.connect(p.out);
  [[room, p.room], [echo, p.echo]].forEach(([amount, bus]) => {
    if (!amount) return;
    const send = p.ctx.createGain();
    send.gain.value = amount;
    last.connect(send);
    send.connect(bus);
  });
  gain.gain.value = level;
  return gain;
}

function tone(p, type, freq, at, until, target, detune = 0) {
  const osc = p.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  osc.detune.value = detune;
  osc.connect(target);
  osc.start(at);
  osc.stop(until);
  return osc;
}

// A struck or plucked note: quick start, natural fall
function struck(gain, at, peak, attack, decay) {
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}

function pad(p, piece, midis, at, length, level) {
  const out = strip(p, 1, { room: 0.55 });
  const filter = p.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const cutoff = 380 + piece.bright * 900 + piece.energy * 500;
  filter.frequency.setValueAtTime(cutoff * 0.7, at);
  filter.frequency.linearRampToValueAtTime(cutoff, at + length * 0.5);
  filter.frequency.linearRampToValueAtTime(cutoff * 0.75, at + length);
  filter.connect(out);
  const rise = Math.min(0.7, length * 0.3);
  out.gain.setValueAtTime(0.0001, at);
  out.gain.linearRampToValueAtTime(level, at + rise);
  out.gain.setValueAtTime(level, at + length);
  out.gain.linearRampToValueAtTime(0.0001, at + length + 0.9);
  midis.forEach((m) => {
    tone(p, 'sawtooth', hz(m), at, at + length + 1, filter, -7);
    tone(p, 'sawtooth', hz(m), at, at + length + 1, filter, 7);
  });
}

const LEADS = {
  piano(p, freq, at, vel, piece, pan) {
    const out = strip(p, 0, { room: 0.35, pan });
    const filter = p.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 2 + 1400 + vel * 1600, at);
    filter.frequency.exponentialRampToValueAtTime(freq + 500, at + 0.9);
    filter.connect(out);
    struck(out, at, 0.17 * vel, 0.008, 1.7);
    tone(p, 'triangle', freq, at, at + 1.8, filter);
    tone(p, 'sine', freq * 2.001, at, at + 1.8, filter);
    tone(p, 'triangle', freq, at, at + 1.8, filter, 5);
  },
  bell(p, freq, at, vel, piece, pan) {
    const out = strip(p, 0, { room: 0.6, echo: 0.3, pan });
    struck(out, at, 0.13 * vel, 0.01, 2.3);
    // One sine bending another: a soft glassy strike
    const carrier = tone(p, 'sine', freq, at, at + 2.4, out);
    const bend = p.ctx.createGain();
    bend.gain.setValueAtTime(freq * 1.6, at);
    bend.gain.exponentialRampToValueAtTime(freq * 0.05, at + 0.7);
    bend.connect(carrier.frequency);
    tone(p, 'sine', freq * 3, at, at + 2.4, bend);
  },
  harp(p, freq, at, vel, piece, pan) {
    const out = strip(p, 0, { room: 0.5, echo: 0.12, pan });
    struck(out, at, 0.2 * vel, 0.005, 1.5);
    tone(p, 'triangle', freq, at, at + 1.6, out);
    const shimmer = strip(p, 0, { room: 0.5, pan });
    struck(shimmer, at, 0.05 * vel, 0.004, 0.5);
    tone(p, 'sine', freq * 2, at, at + 0.6, shimmer);
  },
  pluck(p, freq, at, vel, piece, pan) {
    const out = strip(p, 0, { room: 0.3, echo: 0.28, pan });
    const filter = p.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(900 + 3800 * piece.bright * vel, at);
    filter.frequency.exponentialRampToValueAtTime(500, at + 0.3);
    filter.connect(out);
    struck(out, at, 0.13 * vel, 0.005, 0.5);
    tone(p, 'sawtooth', freq, at, at + 0.6, filter, -6);
    tone(p, 'square', freq, at, at + 0.6, filter, 6);
  },
  synth(p, freq, at, vel, piece, pan) {
    const out = strip(p, 0, { room: 0.22, echo: 0.22, pan });
    const filter = p.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 6;
    filter.frequency.setValueAtTime(600 + 2600 * piece.energy * vel, at);
    filter.frequency.exponentialRampToValueAtTime(420, at + 0.22);
    filter.connect(out);
    struck(out, at, 0.11 * vel, 0.004, 0.34);
    tone(p, 'sawtooth', freq, at, at + 0.4, filter);
    tone(p, 'sawtooth', freq, at, at + 0.4, filter, 11);
  }
};

function bass(p, piece, freq, at, length, level) {
  const out = strip(p, 0, { room: 0.04 });
  const filter = p.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 220 + piece.energy * 420;
  filter.connect(out);
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(level, at + 0.015);
  out.gain.setValueAtTime(level * 0.8, at + length * 0.6);
  out.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone(p, 'sine', freq, at, at + length + 0.02, out);
  tone(p, piece.energy > 0.6 ? 'sawtooth' : 'triangle', freq, at, at + length + 0.02, filter);
}

function kick(p, at, level) {
  const out = strip(p, 0, { room: 0.03 });
  struck(out, at, level, 0.003, 0.26);
  const osc = tone(p, 'sine', 130, at, at + 0.3, out);
  osc.frequency.setValueAtTime(130, at);
  osc.frequency.exponentialRampToValueAtTime(46, at + 0.09);
}

function hiss(p, at, level, type, frequency, length, room) {
  const out = strip(p, 0, { room });
  struck(out, at, level, 0.002, length);
  const filter = p.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.connect(out);
  const src = p.ctx.createBufferSource();
  src.buffer = p.noise;
  src.connect(filter);
  src.start(at, 0.1);
  src.stop(at + length + 0.05);
}

// ---------------------------------------------------------------------------
// One bar, queued ahead of time
// ---------------------------------------------------------------------------
export function playBar(p, piece, bar, at) {
  const { style, energy } = piece;
  const parts = arrangement(piece, bar);
  const rand = seeded(bar * 131 + piece.root);
  const step = piece.barSeconds / 16;
  // The off-beats fall a little late in a swung piece
  const time = (i) => at + step * (i + (style.swing && i % 4 === 2 ? style.swing * 2 : 0));
  const chord = piece.chords[bar % piece.chords.length];
  const chordSteps = style.sevenths ? [0, 2, 4, 6] : [0, 2, 4];

  if (parts.pad) {
    const voices = chordSteps.map((s) => {
      // Keep every chord in one comfortable register
      let m = note(piece, chord + s, 0);
      while (m > piece.root + 14) m -= 12;
      return m;
    });
    pad(p, piece, voices, at, piece.barSeconds, (0.085 * style.pad) / Math.sqrt(chordSteps.length));
  }

  if (parts.lead) {
    // Question, question, answer, question: one motif per two bars
    const motif = piece.motifs[Math.floor(bar / 2) % 4 === 2 ? 1 : 0];
    const half = (bar % 2) * 16;
    for (let i = 0; i < 16; i++) {
      const pick = motif[half + i];
      if (pick === null || (parts.sparse && i % 8 !== 0)) continue;
      const tones = [0, 2, 4, 7, 9];
      const m = note(piece, chord + tones[pick], 1);
      const vel = (i % 8 === 0 ? 1 : i % 4 === 0 ? 0.85 : 0.68) * (0.9 + rand() * 0.15);
      LEADS[style.lead](p, hz(m > piece.root + 31 ? m - 12 : m), time(i) + rand() * 0.006, vel, piece, (pick - 2) * 0.16);
    }
  }

  if (parts.bass) {
    const low = note(piece, chord, -1);
    const root = low > piece.root - 2 ? low - 12 : low;
    const hits = [...style.bass].map((c, i) => (c === 'x' ? i : -1)).filter((i) => i >= 0);
    hits.forEach((i, n) => {
      const until = n + 1 < hits.length ? hits[n + 1] : 16;
      // The last note of a busy line steps up an octave now and then
      const lift = hits.length > 3 && n === hits.length - 1 && rand() > 0.5 ? 12 : 0;
      bass(p, piece, hz(root + lift), time(i), Math.min((until - i) * step * 0.95, 1.8), 0.15 + energy * 0.05);
    });
  }

  if (parts.drums) {
    const hard = 0.55 + energy * 0.45;
    for (let i = 0; i < 16; i++) {
      if (style.kick[i] === 'x') kick(p, time(i), 0.42 * hard);
      if (style.snare[i] === 'x') hiss(p, time(i), 0.17 * hard, 'bandpass', 1900, 0.16, 0.25);
      if (style.snare[i] === 'r') hiss(p, time(i), 0.12 * hard, 'bandpass', 2600, 0.05, 0.4);   // rim tap
      if (style.hat[i] === 'x') hiss(p, time(i), (i % 4 === 2 ? 0.055 : 0.035) * hard, 'highpass', 7500, 0.045, 0.06);
      if (parts.fill && i >= 12 && style.snare.includes('x')) hiss(p, time(i), 0.07 * hard * (i - 10) * 0.4, 'bandpass', 2100, 0.1, 0.25);
    }
  }
}
