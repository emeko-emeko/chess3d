import { SEARCH_TIMES } from '../game/match';
import { findOpponent } from '../net/lobby';

type Time = (typeof SEARCH_TIMES)[number];

/** Линейные значки 24×24 категорий: пуля, молния, секундомер. */
const CATEGORIES: Array<{ name: string; icon: string; times: Time[] }> = [
  {
    name: 'Пуля',
    icon: '<g transform="rotate(45 12 12)"><path d="M12 2.5c2.5 1.9 3.7 4.5 3.7 7.8V17H8.3v-6.7C8.3 7 9.5 4.4 12 2.5z"/><path d="M8.3 20.5h7.4"/></g>',
    times: ['60+0'],
  },
  { name: 'Блиц', icon: '<path d="M13.5 2.5 5.5 13.5h5.5l-1 8 8.5-11.5H13z"/>', times: ['180+2', '300+0'] },
  {
    name: 'Рапид',
    icon: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9M9.5 2.5h5M12 2.5V6M17.5 8l1.8-1.8"/>',
    times: ['600+0', '900+10'],
  },
];
const DEFAULT_TIME: Time = '180+2';

const svg = (inner: string) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

/** "180+2" → "3+2" */
const label = (time: string) => {
  const [base, inc] = time.split('+');
  return `${Number(base) / 60}+${inc}`;
};

/** Раскрывающийся блок «Найти соперника»: выбор времени, ожидание с числом игроков и отменой. */
let instances = 0; // у каждого блока своё имя группы радиокнопок: на странице их два (меню и панель)

export function createSearch(onMatch: (room: string) => void) {
  const group = `search-time-${instances++}`;
  const el = document.createElement('details');
  el.className = 'search';
  // всё содержимое — постоянные строки из этого файла
  el.innerHTML =
    `<summary>${svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>')}Найти соперника</summary>` +
    '<div class="search-pick"><fieldset><legend class="sr-only">Время на партию</legend>' +
    CATEGORIES.map(
      (c) =>
        `<div class="search-group"><span class="search-category">${svg(c.icon)}${c.name}</span><div class="search-times">` +
        c.times
          .map((t) => `<label><input type="radio" name="${group}" value="${t}"${t === DEFAULT_TIME ? ' checked' : ''}><span>${label(t)}</span></label>`)
          .join('') +
        '</div></div>',
    ).join('') +
    '</fieldset><label class="search-events"><input type="checkbox" role="switch" name="search-events"><span>Случайные события</span></label>' +
    '<button type="button" class="primary">Искать</button></div>' +
    '<div class="search-wait" hidden><p role="status"></p><p class="search-count"></p><button type="button" class="secondary">Отмена</button></div>' +
    '<p class="search-error" role="alert" hidden></p>';

  const find = <T extends Element = HTMLElement>(s: string) => el.querySelector<T & HTMLElement>(s)!;
  const pick = find('.search-pick');
  const wait = find('.search-wait');
  const title = find('[role="status"]');
  const count = find('.search-count');
  const error = find('.search-error');
  let cancel: (() => void) | null = null;

  /** Возврат к выбору времени; `message` — что пошло не так. */
  function idle(message = '') {
    cancel?.();
    cancel = null;
    pick.hidden = false;
    wait.hidden = true;
    error.textContent = message;
    error.hidden = !message;
  }

  find('.search-pick button').addEventListener('click', () => {
    const time = find<HTMLInputElement>('input[type=radio]:checked').value;
    const events = find<HTMLInputElement>('input[name="search-events"]').checked;
    idle();
    pick.hidden = true;
    wait.hidden = false;
    title.textContent = `Ищем соперника… ${label(time)}${events ? ', случайные события' : ''}`;
    count.textContent = '';
    cancel = findOpponent(time, events, {
      onWaiting: (n) => (count.textContent = `Игроков в поиске: ${n} (вместе с вами)`),
      onMatch: (room) => {
        title.textContent = 'Соперник найден';
        onMatch(room);
      },
      onError: (e) => idle(e),
    });
    find('.search-wait button').focus();
  });
  find('.search-wait button').addEventListener('click', () => {
    idle();
    find('input[type=radio]:checked').focus();
  });
  el.addEventListener('toggle', () => !el.open && idle()); // свернули блок — поиск отменён

  return el;
}
