import { LEVELS } from '../ai/levels';
import type { Settings } from '../game/settings';

const THINKING = 'Компьютер думает…';

/** Выбор режима, цвета и уровня. Цвет и «случайно» разрешает вызывающий код (в `onChange` приходит только выбор). */
export function createSetup(onChange: (patch: Partial<Settings>) => void) {
  const el = document.createElement('div');
  el.className = 'setup';

  const field = (label: string, options: Array<[string, string]>, key: 'mode' | 'side' | 'level') => {
    const row = document.createElement('label');
    row.textContent = label;
    const select = document.createElement('select');
    for (const [value, text] of options) select.add(new Option(text, value));
    select.addEventListener('change', () =>
      onChange({ [key]: key === 'level' ? Number(select.value) : select.value } as Partial<Settings>),
    );
    row.append(select);
    el.append(row);
    return { row, select };
  };

  const mode = field('Игра', [['pvp', 'Вдвоём'], ['cpu', 'Против компьютера']], 'mode');
  const side = field('Вы играете', [['w', 'Белыми'], ['b', 'Чёрными'], ['random', 'Случайно']], 'side');
  const level = field('Уровень', LEVELS.map((l, i): [string, string] => [String(i), l.name]), 'level');

  const status = document.createElement('div');
  status.className = 'thinking';
  status.setAttribute('role', 'status');
  status.hidden = true;
  status.textContent = THINKING;
  el.append(status);

  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    /** Короткое сообщение под настройками (например, отказ компьютера от ничьей). */
    say(text: string) {
      clearTimeout(timer);
      status.textContent = text;
      status.hidden = false;
      timer = setTimeout(() => {
        status.textContent = THINKING;
        status.hidden = !busy;
      }, 3000);
    },
    el,
    set(s: Settings) {
      mode.select.value = s.mode;
      side.select.value = s.side;
      level.select.value = String(s.level);
      side.row.hidden = level.row.hidden = s.mode !== 'cpu';
    },
    thinking(on: boolean) {
      busy = on;
      clearTimeout(timer);
      status.textContent = THINKING;
      status.hidden = !on;
    },
  };
}
