import qrcode from 'qrcode-generator';

/** Блок приглашения: ссылка в поле, кнопка «Копировать» и QR-код для входа с телефона. */
export function createInvite(url: string) {
  const el = document.createElement('div');
  el.className = 'invite';

  const field = document.createElement('input');
  field.className = 'invite-url';
  field.readOnly = true;
  field.value = url;
  field.setAttribute('aria-label', 'Ссылка на партию');
  field.addEventListener('focus', () => field.select()); // тап по полю выделяет всю ссылку

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'invite-copy';
  copy.textContent = 'Копировать';
  let timer = 0;
  const flash = (text: string) => {
    copy.textContent = text;
    clearTimeout(timer);
    timer = window.setTimeout(() => (copy.textContent = 'Копировать'), 1800);
  };
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      flash('Скопировано');
    } catch {
      // без https или без разрешения: выделяем поле, дальше копирует сам пользователь
      field.focus();
      field.select();
      flash(document.execCommand?.('copy') ? 'Скопировано' : 'Выделено: скопируйте');
    }
  });

  const row = document.createElement('div');
  row.className = 'invite-row';
  row.append(field, copy);

  // QR рисуем при первом раскрытии: чёрное на белом с полем в 4 клетки, как требует стандарт
  const more = document.createElement('details');
  more.className = 'invite-qr';
  const summary = document.createElement('summary');
  summary.textContent = 'QR-код для входа с другого устройства';
  const box = document.createElement('div');
  box.className = 'invite-qr-box';
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'QR-код со ссылкой на партию');
  more.append(summary, box);
  more.addEventListener('toggle', () => {
    if (!more.open || box.firstChild) return;
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    box.innerHTML = qr.createSvgTag({ cellSize: 1, margin: 4, scalable: true });
  });

  el.append(row, more);
  return el;
}
