import type { Color, MoveResult, Outcome } from '../game/game';
import type { SoundSetId } from '../game/settings';

export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'event' | 'win' | 'lose' | 'draw';

/** Звук хода: шах важнее остального, дальше превращение, рокировка, взятие. Мат обрабатывается через `endSound`. */
export const soundKind = (m: Pick<MoveResult, 'san' | 'captured' | 'rook' | 'promotion'>): SoundKind =>
  m.san.endsWith('+') || m.san.endsWith('#')
    ? 'check'
    : m.promotion
      ? 'promote'
      : m.rook
        ? 'castle'
        : m.captured
          ? 'capture'
          : 'move';

/**
 * Звук конца партии. Против компьютера (`human` задан) победа и поражение зависят от цвета человека;
 * вдвоём любая победа звучит как победа.
 */
export function endSound(outcome: Outcome, human: Color | null): SoundKind {
  if (!outcome.over || !outcome.winner) return 'draw';
  return human && outcome.winner !== human ? 'lose' : 'win';
}

type Voice = (ctx: AudioContext, out: AudioNode, t: number) => void;

let noiseBuffer: AudioBuffer | null = null;
const noise = (ctx: AudioContext) => {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
};

/** Деревянный «тук»: короткий шум через полосовой фильтр (щелчок) и низкий затухающий тон (корпус). */
const knock =
  (freq: number, dur: number, gain: number, bodyHz: number, bodyGain: number): Voice =>
  (ctx, out, t) => {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(out);
    src.start(t, Math.random() * 0.1);
    src.stop(t + dur + 0.02);

    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.setValueAtTime(bodyHz, t);
    o.frequency.exponentialRampToValueAtTime(bodyHz * 0.55, t + dur * 1.6);
    og.gain.setValueAtTime(bodyGain, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.6);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + dur * 1.6 + 0.02);
  };

/** Чистая нота с мягкой атакой. */
const note =
  (hz: number, at: number, dur: number, gain: number, type: OscillatorType = 'triangle'): Voice =>
  (ctx, out, t) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const s = t + at;
    o.type = type;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(gain, s + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    o.connect(g).connect(out);
    o.start(s);
    o.stop(s + dur + 0.02);
  };

const after = (delay: number, v: Voice): Voice => (ctx, out, t) => v(ctx, out, t + delay);
const all = (...voices: Voice[]): Voice => (ctx, out, t) => voices.forEach((v) => v(ctx, out, t));

const MOVE = knock(1100, 0.05, 0.9, 180, 0.5);
// концовки партии общие для всех наборов: наборы отличаются звуками ходов
const ENDINGS = {
  win: all(...[523, 659, 784, 1047].map((hz, i) => note(hz, i * 0.12, i === 3 ? 0.7 : 0.25, 0.5))),
  lose: all(...[392, 349, 294, 220].map((hz, i) => note(hz, i * 0.18, i === 3 ? 0.8 : 0.3, 0.5, 'sine'))),
  draw: all(note(494, 0, 0.3, 0.45), note(392, 0.2, 0.5, 0.45)),
};

/** «Дерево»: щелчок фигуры по деревянной доске. */
const WOOD: Record<SoundKind, Voice> = {
  move: MOVE,
  // взятие: тяжелее и ниже, и второй короткий щелчок (фигуру снимают с доски)
  capture: all(knock(650, 0.09, 1.1, 120, 0.8), after(0.05, knock(1500, 0.03, 0.5, 260, 0.2))),
  castle: all(MOVE, after(0.14, knock(900, 0.05, 0.9, 150, 0.5))),
  check: all(MOVE, note(1320, 0.03, 0.18, 0.12, 'sine')),
  promote: all(MOVE, ...[784, 988, 1175, 1568].map((hz, i) => note(hz, 0.08 + i * 0.07, 0.2, 0.13))),
  // случайное событие: переливающийся колокольчик, непохожий на звук хода
  event: all(...[523, 784, 659, 1047].map((hz, i) => note(hz, i * 0.07, 0.3, 0.14, 'sine'))),
  ...ENDINGS,
};

/** «Мягкий»: глухой «топ» по сукну, щелчка почти нет, шах — колокольчик. */
const SOFT_MOVE = knock(420, 0.06, 0.5, 140, 0.55);
const SOFT: Record<SoundKind, Voice> = {
  move: SOFT_MOVE,
  capture: all(knock(300, 0.09, 0.6, 95, 0.75), after(0.07, knock(520, 0.05, 0.35, 150, 0.35))),
  castle: all(SOFT_MOVE, after(0.13, knock(380, 0.06, 0.5, 125, 0.5))),
  check: all(SOFT_MOVE, note(1760, 0.03, 0.35, 0.1, 'sine'), note(2637, 0.03, 0.2, 0.04, 'sine')),
  promote: all(SOFT_MOVE, ...[659, 784, 988, 1319].map((hz, i) => note(hz, 0.08 + i * 0.07, 0.25, 0.1, 'sine'))),
  event: all(...[440, 659, 554, 880].map((hz, i) => note(hz, i * 0.08, 0.35, 0.1, 'sine'))),
  ...ENDINGS,
};

export const SOUND_SETS: Record<SoundSetId, { label: string; voices: Record<SoundKind, Voice> }> = {
  wood: { label: 'Дерево', voices: WOOD },
  soft: { label: 'Мягкий', voices: SOFT },
};

/** Звуки, синтезированные WebAudio: файлов и зависимостей нет. Контекст создаётся при первом звуке (после жеста). */
export function createSounds() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  return {
    play(kind: SoundKind, set: SoundSetId) {
      try {
        if (!ctx) {
          ctx = new AudioContext();
          master = ctx.createGain();
          master.gain.value = 0.8;
          master.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') void ctx.resume();
        SOUND_SETS[set].voices[kind](ctx, master!, ctx.currentTime);
      } catch {
        /* нет звука (политика автовоспроизведения, нет устройства): игра идёт без него */
      }
    },
  };
}
