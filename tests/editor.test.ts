import { describe, expect, it } from 'vitest';
import { checkPosition } from '../src/ui/editor';

describe('checkPosition', () => {
  it('начальная позиция допустима', () => {
    expect(checkPosition('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBeNull();
  });
  it('нужен один король каждого цвета', () => {
    expect(checkPosition('8/8/8/8/8/8/8/4K3 w - - 0 1')).toMatch(/король/);
    expect(checkPosition('k7/8/8/8/8/8/8/KK6 w - - 0 1')).toMatch(/король/);
  });
  it('пешка на крайней горизонтали', () => {
    expect(checkPosition('P3k3/8/8/8/8/8/8/4K3 w - - 0 1')).toMatch(/Пешки/);
  });
  it('шах стороне, которая не ходит', () => {
    expect(checkPosition('4k3/8/8/8/8/8/8/4RK2 w - - 0 1')).toMatch(/шах/);
  });
  it('обычная позиция с шахом ходящему допустима', () => {
    expect(checkPosition('4k3/8/8/8/8/8/8/4RK2 b - - 0 1')).toBeNull();
  });
  it('невозможный материал: Stockfish на нём падает', () => {
    expect(checkPosition('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBRKBNR w KQkq - 0 1')).toMatch(/материал/);
    expect(checkPosition('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBRKBNR w KQkq - 0 1')).toBeNull(); // одна пешка могла превратиться
  });
});
