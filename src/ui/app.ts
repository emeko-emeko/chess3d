/** Кусок API Tauri, который появляется только в приложении (`withGlobalTauri` в tauri.conf.json). */
interface TauriGlobal {
  window: { getCurrentWindow(): { isFullscreen(): Promise<boolean>; setFullscreen(on: boolean): Promise<void> } };
}

/** Поведение окна приложения; в браузере ничего не делает: там F11 и меню принадлежат браузеру. */
export function setupApp() {
  const tauri = (window as { __TAURI__?: TauriGlobal }).__TAURI__;
  if (!tauri) return;
  addEventListener('contextmenu', (e) => e.preventDefault()); // меню браузера в игре не нужно
  addEventListener('keydown', (e) => {
    if (e.key !== 'F11' || e.repeat) return;
    e.preventDefault();
    const appWindow = tauri.window.getCurrentWindow();
    appWindow
      .isFullscreen()
      .then((on) => appWindow.setFullscreen(!on))
      .catch((err) => console.error('Полный экран:', err));
  });
}
