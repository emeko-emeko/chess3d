import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  PAN_LIMIT,
  VIEWS,
  clampTarget,
  getView,
  normalizeWheel,
  smoothFactor,
  viewPosition,
} from '../src/scene/views';

describe('пресеты видов', () => {
  it.each(VIEWS)('$id не нарушает ограничения камеры', (v) => {
    expect(v.polar).toBeGreaterThanOrEqual(LIMITS.minPolar);
    expect(v.polar).toBeLessThanOrEqual(LIMITS.maxPolar);
    expect(v.distance).toBeGreaterThanOrEqual(LIMITS.minDistance);
    expect(v.distance).toBeLessThanOrEqual(LIMITS.maxDistance);
    expect(viewPosition(v).y).toBeGreaterThan(0); // над доской
  });

  it('клавиши видов уникальны', () => {
    expect(new Set(VIEWS.map((v) => v.key)).size).toBe(VIEWS.length);
  });

  it('белые у +z, чёрные у -z, сверху почти над центром', () => {
    expect(viewPosition(getView('white')).z).toBeGreaterThan(0);
    expect(viewPosition(getView('black')).z).toBeLessThan(0);
    const top = viewPosition(getView('top'));
    expect(Math.hypot(top.x, top.z)).toBeLessThan(1);
  });

  it('боковые виды смотрят вдоль горизонтали', () => {
    expect(viewPosition(getView('left')).x).toBeLessThan(0);
    expect(viewPosition(getView('right')).x).toBeGreaterThan(0);
  });
});

describe('clampTarget', () => {
  it('не трогает цель внутри доски', () => {
    expect(clampTarget({ x: 1, z: -2 })).toEqual({ x: 1, z: -2 });
  });
  it('возвращает цель на границу, если она ушла за доску', () => {
    expect(clampTarget({ x: 99, z: -99 })).toEqual({ x: PAN_LIMIT, z: -PAN_LIMIT });
  });
});

describe('smoothFactor', () => {
  it('0 при dt=0 и стремится к 1', () => {
    expect(smoothFactor(0, 12)).toBe(0);
    expect(smoothFactor(10, 12)).toBeGreaterThan(0.999);
  });
  it('два кадра по dt равны одному кадру по 2·dt (не зависит от fps)', () => {
    const one = smoothFactor(0.032, 12);
    const two = 1 - (1 - smoothFactor(0.016, 12)) ** 2;
    expect(two).toBeCloseTo(one, 10);
  });
});

describe('normalizeWheel', () => {
  it('пиксели — как есть, строки и страницы — в пиксели', () => {
    expect(normalizeWheel({ deltaY: 100, deltaMode: 0 })).toBe(100);
    expect(normalizeWheel({ deltaY: 3, deltaMode: 1 })).toBe(48);
    expect(normalizeWheel({ deltaY: 1, deltaMode: 2 }, 800)).toBe(300); // ограничено
  });
  it('ограничивает выбросы с обеих сторон', () => {
    expect(normalizeWheel({ deltaY: -5000, deltaMode: 0 })).toBe(-300);
  });
});
