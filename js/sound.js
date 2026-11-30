// Synthesised move sounds (no audio files needed) using the Web Audio API.
import { settings } from './store.js';

let context = null;

function audio() {
  if (!context) {
    try { context = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  }
  if (context.state === 'suspended') context.resume().catch(() => {});
  return context;
}

function tone({ freq = 440, end = freq, duration = 0.08, type = 'sine', gain = 0.4, delay = 0 }) {
  const ctx = audio();
  if (!ctx) return;
  const start = ctx.currentTime + delay, osc = ctx.createOscillator(), amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), start + duration);
  amp.gain.setValueAtTime(gain * settings.volume, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function noise({ duration = 0.06, gain = 0.5, filter = 1800, delay = 0 }) {
  const ctx = audio();
  if (!ctx) return;
  const start = ctx.currentTime + delay, length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), amp = ctx.createGain();
  source.buffer = buffer;
  band.type = 'bandpass';
  band.frequency.value = filter;
  amp.gain.value = gain * settings.volume;
  source.connect(band).connect(amp).connect(ctx.destination);
  source.start(start);
}

const SOUNDS = {
  move: () => { noise({ duration: 0.05, filter: 900, gain: 0.9 }); tone({ freq: 220, end: 140, duration: 0.06, gain: 0.35 }); },
  capture: () => { noise({ duration: 0.09, filter: 1400, gain: 1.1 }); tone({ freq: 180, end: 90, duration: 0.1, gain: 0.45 }); },
  check: () => { tone({ freq: 740, end: 740, duration: 0.09, type: 'triangle', gain: 0.45 }); tone({ freq: 988, end: 988, duration: 0.12, type: 'triangle', gain: 0.45, delay: 0.09 }); },
  castle: () => { SOUNDS.move(); setTimeout(SOUNDS.move, 110); },
  promote: () => { tone({ freq: 523, duration: 0.08, gain: 0.4 }); tone({ freq: 784, duration: 0.14, gain: 0.4, delay: 0.08 }); },
  start: () => { tone({ freq: 440, duration: 0.1, gain: 0.35 }); tone({ freq: 660, duration: 0.14, gain: 0.35, delay: 0.1 }); },
  end: () => { tone({ freq: 660, duration: 0.14, gain: 0.4 }); tone({ freq: 440, duration: 0.14, gain: 0.4, delay: 0.14 }); tone({ freq: 330, duration: 0.3, gain: 0.4, delay: 0.28 }); },
  win: () => { [523, 659, 784, 1047].forEach((freq, i) => tone({ freq, duration: 0.16, gain: 0.4, delay: i * 0.11 })); },
  lowtime: () => tone({ freq: 880, duration: 0.05, type: 'square', gain: 0.15 }),
  illegal: () => tone({ freq: 140, end: 110, duration: 0.12, type: 'sawtooth', gain: 0.2 }),
  notify: () => tone({ freq: 600, duration: 0.1, gain: 0.3 }),
};

export function play(name) {
  if (!settings.sound) return;
  SOUNDS[name]?.();
}

/** Pick the right sound for a chess.js verbose move result. */
export function soundForMove(move, game) {
  if (game?.isCheckmate?.()) return 'end';
  if (game?.isCheck?.()) return 'check';
  if (move.promotion) return 'promote';
  if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
  if (move.captured) return 'capture';
  return 'move';
}
