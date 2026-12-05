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
    const s = {
      mode: 'cpu', side: 'random', human: 'b', level: 3, sound: false, soundSet: 'soft', theme: 'light', style: 'marble',
      coords: false, autoRotate: true, scene: 'space', bgAnim: false, time: '180+2', events: true,
    } as const;
    saveSettings(s, store);
    expect(loadSettings(store)).toEqual(s);
  });

  it('пусто, мусор и неверные значения → по умолчанию', () => {
    expect(loadSettings(fakeStore())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(fakeStore('{не json'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(fakeStore('{"mode":"x","side":"z","human":"q","level":99}'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('старое сохранение без звука, темы и стиля читается со значениями по умолчанию', () => {
    const old = '{"mode":"cpu","side":"b","human":"b","level":2}';
    expect(loadSettings(fakeStore(old))).toEqual({
      ...DEFAULT_SETTINGS, mode: 'cpu', side: 'b', human: 'b', level: 2,
    });
  });

  it('неизвестные тема и стиль заменяются значением по умолчанию', () => {
    const s = loadSettings(fakeStore('{"theme":"neon","style":"gold","sound":"no","soundSet":"bells"}'));
    expect(s).toMatchObject({ theme: 'dark', style: 'classic', sound: true, soundSet: 'wood' });
  });

  it('неизвестная сцена и неверные флаги → по умолчанию', () => {
    const s = loadSettings(fakeStore('{"scene":"mars","coords":"no","autoRotate":1,"bgAnim":"yes","time":"7+7"}'));
    expect(s).toMatchObject({ scene: 'none', coords: true, autoRotate: false, bgAnim: DEFAULT_SETTINGS.bgAnim, time: 'none' });
  });

  it('недоступное хранилище не бросает', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, broken)).not.toThrow();
  });

  it('events: только настоящее true', () => {
    expect(loadSettings(fakeStore('{"events":"yes"}')).events).toBe(false);
    expect(loadSettings(fakeStore('{}')).events).toBe(false);
  });
});
