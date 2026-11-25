import { describe, expect, it } from 'vitest';
import { endSound, soundKind } from '../src/audio/sounds';
import { STYLE_IDS } from '../src/game/settings';
import { pickMate } from '../src/scene/finale';
import { applyStyle, boardMaterials, pieceMaterials, STYLES } from '../src/scene/styles';

describe('soundKind', () => {
  it('шах и мат → check, превращение, рокировка, взятие, иначе move', () => {
    expect(soundKind({ san: 'Qh7#' })).toBe('check');
    expect(soundKind({ san: 'Bb5+' })).toBe('check');
    expect(soundKind({ san: 'e8=Q', promotion: 'q' })).toBe('promote');
    expect(soundKind({ san: 'O-O', rook: { from: 'h1', to: 'f1' } })).toBe('castle');
    expect(soundKind({ san: 'exd5', captured: { square: 'd5', type: 'p' } })).toBe('capture');
    expect(soundKind({ san: 'Nf3' })).toBe('move');
    expect(soundKind({ san: 'Qxf7+', captured: { square: 'f7', type: 'p' } })).toBe('check'); // шах важнее взятия
    expect(soundKind({ san: 'exd8=Q', promotion: 'q', captured: { square: 'd8', type: 'r' } })).toBe('promote');
  });
});

describe('endSound', () => {
  it('ничья и пат → draw', () => {
    expect(endSound({ over: true, reason: 'stalemate' }, 'w')).toBe('draw');
    expect(endSound({ over: false }, null)).toBe('draw');
  });
  it('против компьютера победа и поражение зависят от цвета человека', () => {
    const mate = { over: true, reason: 'checkmate', winner: 'w' } as const;
    expect(endSound(mate, 'w')).toBe('win');
    expect(endSound(mate, 'b')).toBe('lose');
  });
  it('вдвоём любая победа звучит как победа', () => {
    expect(endSound({ over: true, reason: 'resign', winner: 'b' }, null)).toBe('win');
  });
});

describe('pickMate', () => {
  it('выбирает каждую из трёх анимаций и не выходит за границы', () => {
    expect(pickMate(() => 0)).toBe('fall');
    expect(pickMate(() => 0.5)).toBe('shatter');
    expect(pickMate(() => 0.9)).toBe('grave');
    expect(pickMate(() => 0.999999)).toBe('grave');
  });
});

describe('стили материалов', () => {
  it('для каждого id из настроек есть пресет', () => {
    for (const id of STYLE_IDS) expect(STYLES[id].label).toBeTruthy();
  });

  it('applyStyle меняет общие материалы на месте', () => {
    applyStyle('wood');
    expect(pieceMaterials.w.color.getHex()).toBe(STYLES.wood.white.color);
    expect(boardMaterials.dark.color.getHex()).toBe(STYLES.wood.dark.color);
    applyStyle('marble');
    expect(pieceMaterials.b.roughness).toBe(STYLES.marble.black.roughness);
    expect(boardMaterials.frame.color.getHex()).toBe(STYLES.marble.frame);
    applyStyle('classic');
  });
});
