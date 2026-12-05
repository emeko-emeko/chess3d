import { LEVELS } from '../ai/levels';
import { SCENE_IDS, SOUND_SET_IDS, TIME_IDS, type Settings, type StyleId, type TimeId } from '../game/settings';
import { SCENES } from '../scenes';
import { SOUND_SETS } from '../audio/sounds';
import { STYLES } from '../scene/styles';

const THINKING = 'Компьютер думает…';
const TIME_LABELS: Record<TimeId, string> = {
  none: 'Без лимита', '60+0': 'Пуля 1+0', '180+2': 'Блиц 3+2', '300+0': 'Блиц 5+0', '600+0': 'Рапид 10+0', '900+10': 'Рапид 15+10',
};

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
  const time = field('Время', TIME_IDS.map((id): [string, string] => [id, TIME_LABELS[id]]), 'time');
  const events = field('Случайные события', [['off', 'Выключены'], ['on', 'Включены']], 'events', el, (v) => v === 'on');

  // Оформление и звук: свёрнуто, чтобы панель не росла
  const more = document.createElement('details');
  more.className = 'more';
  const summary = document.createElement('summary');
  summary.textContent = 'Настройки';
  more.append(summary);
  el.append(more);
  const sound = field('Звук', [['on', 'Включён'], ['off', 'Выключен']], 'sound', more, (v) => v === 'on');
  const soundSet = field('Набор звуков', SOUND_SET_IDS.map((id): [string, string] => [id, SOUND_SETS[id].label]), 'soundSet', more);
  const theme = field('Тема', [['dark', 'Тёмная'], ['light', 'Светлая']], 'theme', more);
  const style = field(
    'Доска и фигуры',
    (Object.keys(STYLES) as StyleId[]).map((id): [string, string] => [id, STYLES[id].label]),
    'style',
    more,
  );
  const onOff = (v: string) => v === 'on';
  const backdrop = field('Фон', SCENE_IDS.map((id): [string, string] => [id, SCENES[id].label]), 'scene', more);
  const bgAnim = field('Анимация фона', [['on', 'Включена'], ['off', 'Выключена']], 'bgAnim', more, onOff);
  const coords = field('Координаты', [['on', 'Показывать'], ['off', 'Скрыть']], 'coords', more, onOff);
  const autoRotate = field('Поворот доски к ходящему (вдвоём)', [['off', 'Выключен'], ['on', 'Включён']], 'autoRotate', more, onOff);

  const status = document.createElement('div');
  status.className = 'thinking';
  status.setAttribute('role', 'status');
  status.hidden = true;
  status.textContent = THINKING;
  el.append(status);

  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    /**
     * Сообщение под настройками (например, отказ компьютера от ничьей): гаснет само,
     * а с `sticky` остаётся до следующего сообщения или расчёта.
     */
    say(text: string, sticky = false) {
      clearTimeout(timer);
      status.textContent = text;
      status.hidden = false;
      if (sticky) return;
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
      time.select.value = s.time;
      events.select.value = s.events ? 'on' : 'off';
      sound.select.value = s.sound ? 'on' : 'off';
      soundSet.select.value = s.soundSet;
      soundSet.row.hidden = !s.sound;
      theme.select.value = s.theme;
      style.select.value = s.style;
      backdrop.select.value = s.scene;
      bgAnim.select.value = s.bgAnim ? 'on' : 'off';
      bgAnim.row.hidden = s.scene === 'none'; // у «Без фона» двигать нечего
      coords.select.value = s.coords ? 'on' : 'off';
      autoRotate.select.value = s.autoRotate ? 'on' : 'off';
      autoRotate.row.hidden = s.mode !== 'pvp';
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
