const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

interface Tween {
  t: number;
  dur: number;
  step: (k: number) => void;
  resolve: () => void;
}

/** Мини-твины для фигур. update(dt) вызывается из цикла отрисовки. */
export function createAnimator() {
  let tweens: Tween[] = [];
  let ticks: Array<(dt: number) => boolean> = [];
  return {
    /** Покадровый процесс (физика осколков, конфетти): fn(dt) возвращает true, когда закончил. */
    tick(fn: (dt: number) => boolean) {
      ticks.push(fn);
    },
    /** step получает прогресс 0..1 со сглаживанием; Promise завершается после step(1). */
    run(seconds: number, step: (k: number) => void): Promise<void> {
      return new Promise((resolve) => tweens.push({ t: 0, dur: seconds, step, resolve }));
    },
    update(dt: number) {
      ticks = ticks.filter((fn) => !fn(dt));
      const current = tweens;
      tweens = []; // step может запускать новые твины, они попадут в уже пустой список
      for (const w of current) {
        w.t += dt;
        const k = w.dur > 0 ? Math.min(1, w.t / w.dur) : 1;
        w.step(ease(k));
        if (k >= 1) w.resolve();
        else tweens.push(w);
      }
    },
    get busy() {
      return tweens.length > 0 || ticks.length > 0;
    },
  };
}

export type Animator = ReturnType<typeof createAnimator>;
