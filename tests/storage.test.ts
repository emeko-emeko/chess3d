import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/game';
import { persist, restore } from '../src/game/storage';

const fakeStore = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
};

describe('автосохранение', () => {
  it('партия переживает перезапуск', () => {
    const store = fakeStore();
    const a = createGame();
    a.move('e2', 'e4');
    a.move('e7', 'e5');
    persist(a, store);
    const b = createGame();
    expect(restore(b, store)).toBe(true);
    expect(b.fen()).toBe(a.fen());
  });

  it('пустое хранилище: false, партия не тронута', () => {
    const g = createGame();
    expect(restore(g, fakeStore())).toBe(false);
    expect(g.history()).toEqual([]);
  });

  it('битая запись удаляется, позиция остаётся начальной', () => {
    const store = fakeStore();
    store.setItem('chess3d.game', '1. zz9 мусор');
    const g = createGame();
    expect(restore(g, store)).toBe(false);
    expect(store.m.size).toBe(0);
    expect(g.history()).toEqual([]);
  });

  it('недоступное хранилище не бросает', () => {
    const broken = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('quota'); },
      removeItem: () => {},
    };
    const g = createGame();
    expect(() => persist(g, broken)).not.toThrow();
    expect(restore(g, broken)).toBe(false);
    expect(restore(g, null)).toBe(false);
  });
});
