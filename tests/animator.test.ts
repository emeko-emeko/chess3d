import { describe, expect, it } from 'vitest';
import { createAnimator } from '../src/scene/animator';

describe('animator', () => {
  it('step идёт от 0 к 1, последний вызов ровно 1, Promise завершается', async () => {
    const a = createAnimator();
    const ks: number[] = [];
    let done = false;
    const p = a.run(1, (k) => ks.push(k)).then(() => (done = true));
    a.update(0.5);
    expect(a.busy).toBe(true);
    a.update(0.5);
    await p;
    expect(done).toBe(true);
    expect(a.busy).toBe(false);
    expect(ks).toEqual([0.5, 1]); // ease(0.5) = 0.5
  });

  it('большой dt не выходит за 1, нулевая длительность завершается сразу', async () => {
    const a = createAnimator();
    const ks: number[] = [];
    const p = a.run(0.2, (k) => ks.push(k));
    const z = a.run(0, () => {});
    a.update(10);
    await Promise.all([p, z]);
    expect(ks).toEqual([1]);
    expect(a.busy).toBe(false);
  });

  it('параллельные твины идут независимо', async () => {
    const a = createAnimator();
    let fast = 0;
    let slow = 0;
    const pf = a.run(0.1, (k) => (fast = k));
    const ps = a.run(1, (k) => (slow = k));
    a.update(0.1);
    await pf;
    expect(fast).toBe(1);
    expect(slow).toBeLessThan(0.1);
    expect(a.busy).toBe(true);
    a.update(1);
    await ps;
    expect(slow).toBe(1);
  });
});
