import { LEVELS } from '../ai/levels';
import type { Settings, StyleId } from '../game/settings';
import { STYLES } from '../scene/styles';

const THINKING = 'Компьютер думает…';

/** Выбор режима, цвета и уровня. Цвет и «случайно» разрешает вызывающий код (в `onChange` приходит только выбор). */
export function createSetup(onChange: (patch: Partial<Settings>) => void) {
  const el = document.createElement('div');
  el.className = 'setup';

  const field = (
    label: string,
    options: Array<[string, string]>,
    key: keyof Settings,
    parent: HTMLElement = el,
    parse: (v: string) => Settings[typeof key] = (v) => v as Settings[typeof key],
  ) => {
    const row = document.createElement('label');
    row.textContent = label;
    const select = document.createElement('select');
    for (const [value, text] of options) select.add(new Option(text, value));
    select.addEventListener('change', () => onChange({ [key]: parse(select.value) } as Partial<Settings>));
    row.append(select);
    parent.append(row);
    return { row, select };
  };

  const mode = field('Игра', [['pvp', 'Вдвоём'], ['cpu', 'Против компьютера']], 'mode');
  const side = field('Вы играете', [['w', 'Белыми'], ['b', 'Чёрными'], ['random', 'Случайно']], 'side');
  const level = field('Уровень', LEVELS.map((l, i): [string, string] => [String(i), l.name]), 'level', el, Number);

  // Оформление и звук: свёрнуто, чтобы панель не росла
  const more = document.createElement('details');
  more.className = 'more';
  const summary = document.createElement('summary');
  summary.textContent = 'Настройки';
  more.append(summary);
  el.append(more);
  const sound = field('Звук', [['on', 'Включён'], ['off', 'Выключен']], 'sound', more, (v) => v === 'on');
  const theme = field('Тема', [['dark', 'Тёмная'], ['light', 'Светлая']], 'theme', more);
  const style = field(
    'Доска и фигуры',
    (Object.keys(STYLES) as StyleId[]).map((id): [string, string] => [id, STYLES[id].label]),
    'style',
    more,
  );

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
      sound.select.value = s.sound ? 'on' : 'off';
      theme.select.value = s.theme;
      style.select.value = s.style;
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
