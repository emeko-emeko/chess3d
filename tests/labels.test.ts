import { describe, expect, it } from 'vitest';
import { labelSpecs } from '../src/scene/labels';

describe('координаты клеток', () => {
  const specs = labelSpecs();

  it('32 метки: по 8 букв и цифр на каждой из двух сторон', () => {
    expect(specs).toHaveLength(32);
    expect(specs.filter((s) => /[a-h]/.test(s.text))).toHaveLength(16);
  });

  it('буква стоит под своей вертикалью у края со стороны белых', () => {
    expect(specs.find((s) => s.text === 'a' && s.z > 0)).toMatchObject({ x: -3.5, z: 4.25, turn: 0 });
    expect(specs.find((s) => s.text === 'h' && s.z < 0)).toMatchObject({ x: 3.5, z: -4.25, turn: Math.PI });
  });

  it('цифра стоит у своей горизонтали: 1 у белых (z>0), 8 у чёрных', () => {
    expect(specs.find((s) => s.text === '1' && s.x < 0)).toMatchObject({ x: -4.25, z: 3.5, turn: 0 });
    expect(specs.find((s) => s.text === '8' && s.x > 0)).toMatchObject({ x: 4.25, z: -3.5, turn: Math.PI });
  });
});
