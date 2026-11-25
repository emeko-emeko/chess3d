import { MATE_ANIMATIONS, type MateAnimation } from '../scene/finale';
import type { SoundKind } from '../audio/sounds';

const SOUNDS: SoundKind[] = ['move', 'capture', 'castle', 'check', 'promote', 'win', 'lose', 'draw'];

export interface ShowcaseDeps {
  reset: () => void; // начальная позиция: фигуры пересоздаются
  mate: (kind: MateAnimation) => void; // король чёрных проигрывает
  celebrate: () => void; // конфетти белым
  show: () => void; // надпись результата
  sound: (kind: SoundKind) => void; // звук, даже если звук в настройках выключен
}

/**
 * ВРЕМЕННО: витрина финалов и звуков, открывается по адресу с `?showcase`. Удалить перед релизом
 * вместе с вызовом в main.ts. Кнопка «мат» сбрасывает текущую партию.
 */
export function createShowcase(d: ShowcaseDeps) {
  const bar = document.createElement('div');
  bar.style.cssText =
    'position:fixed;left:8px;bottom:8px;z-index:20;display:flex;flex-wrap:wrap;gap:6px;max-width:calc(100vw - 16px);font:13px system-ui,sans-serif;';
  const button = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:6px 10px;cursor:pointer;';
    b.onclick = run;
    return b;
  };
  for (const kind of MATE_ANIMATIONS) {
    bar.append(
      button(`мат: ${kind}`, () => {
        d.reset();
        setTimeout(() => {
          d.mate(kind);
          setTimeout(() => {
            d.show();
            d.celebrate();
          }, 900);
        }, 300);
      }),
    );
  }
  for (const s of SOUNDS) bar.append(button(`звук: ${s}`, () => d.sound(s)));
  document.body.append(bar);
}
