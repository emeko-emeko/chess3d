import './importDialog.css';

/** Окно «Разобрать партию»: вставка PGN или FEN (или файл .pgn). `onSubmit` возвращает текст ошибки; null — всё принято, окно закрывается. */
export function createImportDialog(onSubmit: (text: string) => string | null) {
  const el = document.createElement('div');
  el.className = 'import-overlay';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Разобрать партию');
  const box = document.createElement('div');
  box.className = 'import-box';
  const title = document.createElement('h2');
  title.textContent = 'Разобрать партию';
  const hint = document.createElement('p');
  hint.textContent = 'Вставьте запись партии (PGN с lichess или chess.com) или позицию (FEN).';
  const text = document.createElement('textarea');
  text.setAttribute('aria-label', 'PGN или FEN');
  text.rows = 8;
  text.spellcheck = false;
  const error = document.createElement('p');
  error.className = 'import-error';
  error.setAttribute('role', 'status');
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.pgn,.txt,text/plain';
  file.setAttribute('aria-label', 'Файл PGN');
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f) text.value = await f.text();
  });
  const row = document.createElement('div');
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'primary';
  go.textContent = 'Разобрать';
  go.addEventListener('click', () => {
    const message = onSubmit(text.value);
    error.textContent = message ?? '';
    if (message === null) close();
  });
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Отмена';
  cancel.addEventListener('click', () => close());
  row.append(go, cancel);
  box.append(title, hint, text, file, error, row);
  el.append(box);
  document.body.append(el);

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.hidden) {
      e.stopPropagation(); // Esc закрывает только окно, меню под ним не открываем
      close();
    }
  }, true);

  function close() {
    el.hidden = true;
  }
  return {
    open() {
      el.hidden = false;
      error.textContent = '';
      text.focus();
    },
    close,
  };
}
