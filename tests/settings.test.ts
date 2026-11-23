import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, resolveHuman, saveSettings } from '../src/game/settings';

const fakeStore = (initial?: string) => {
  let v = initial ?? null;
  return { getItem: () => v, setItem: (_: string, s: string) => void (v = s) };
};

describe('resolveHuman', () => {
  it('явный цвет остаётся, случайный зависит от жребия', () => {
    expect(resolveHuman('w')).toBe('w');
    expect(resolveHuman('b')).toBe('b');
    expect(resolveHuman('random', () => 0.1)).toBe('w');
    expect(resolveHuman('random', () => 0.9)).toBe('b');
  });
});

describe('настройки', () => {
  it('сохраняются и читаются обратно', () => {
    const store = fakeStore();
    const s = { mode: 'cpu', side: 'random', human: 'b', level: 3 } as const;
    saveSettings(s, store);
    expect(loadSettings(store)).toEqual(s);
  });

  it('пусто, мусор и неверные значения → по умолчанию', () => {
    expect(loadSettings(fakeStore())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(fakeStore('{не json'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(fakeStore('{"mode":"x","side":"z","human":"q","level":99}'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('недоступное хранилище не бросает', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, broken)).not.toThrow();
  });
});
