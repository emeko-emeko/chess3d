import './eventbanner.css';

const SHOWN_MS = 4000;

/** Плашка с текстом события над доской: не закрывает доску и не ловит клики, гаснет сама. */
export function createEventBanner() {
  const el = document.createElement('div');
  el.className = 'event-banner';
  el.setAttribute('role', 'status');
  el.hidden = true;
  document.body.append(el);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(timer);
    el.hidden = true;
  };
  return {
    show(text: string) {
      clearTimeout(timer);
      el.hidden = true;
      void el.offsetWidth; // перезапуск CSS-анимации
      el.textContent = `✦ ${text}`;
      el.hidden = false;
      timer = setTimeout(clear, SHOWN_MS);
    },
    clear,
  };
}
