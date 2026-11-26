import './views.css';
import { DEFAULT_VIEW, VIEWS, type ViewId } from '../scene/views';

/** Кнопки быстрых видов и горячие клавиши: 1–5 — виды, 0/R/Home — вид по умолчанию. */
export function createViewBar(onSelect: (id: ViewId) => void) {
  const bar = document.createElement('div');
  bar.className = 'view-bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Вид камеры');

  const buttons = new Map<ViewId, HTMLButtonElement>();
  for (const v of VIEWS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', 'false');
    buttons.set(v.id, btn);
    btn.title = `${v.label} (клавиша ${v.key})`;
    const kbd = document.createElement('kbd');
    kbd.textContent = v.key;
    btn.append(kbd, ` ${v.label}`);
    btn.addEventListener('click', () => onSelect(v.id));
    bar.appendChild(btn);
  }
  document.body.appendChild(bar);

  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;

    if (['Digit0', 'Numpad0', 'KeyR', 'Home'].includes(e.code)) {
      onSelect(DEFAULT_VIEW);
      return;
    }
    const v = VIEWS.find((x) => e.code === `Digit${x.key}` || e.code === `Numpad${x.key}`);
    if (v) onSelect(v.id);
  });

  return {
    /** Подсвечивает кнопку активного вида; null — ни одной (камеру повернули вручную). */
    setActive(id: ViewId | null) {
      for (const [vid, btn] of buttons) btn.setAttribute('aria-pressed', String(vid === id));
    },
  };
}
