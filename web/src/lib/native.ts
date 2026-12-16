/* Мост к оболочке Capacitor без зависимостей в вебе: плагины берутся из window.Capacitor, когда приложение запущено в оболочке. */
interface CapacitorWindow {
  Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>> };
}
const cap = () => (window as unknown as CapacitorWindow).Capacitor;

export const isNative = (): boolean => !!cap()?.isNativePlatform?.();

/** Скрывает заставку оболочки, когда витрина готова. В браузере ничего не делает. */
export function hideSplash(): void {
  try {
    void cap()?.Plugins?.SplashScreen?.hide?.({ fadeOutDuration: 200 });
  } catch { /* заставки нет — ничего страшного */ }
}

/** Поделиться ссылкой: системное окно Capacitor Share, иначе Web Share API, иначе копирование в буфер. */
export async function shareLink(title: string, text: string, url: string): Promise<'shared' | 'copied' | 'none'> {
  try {
    const native = cap()?.Plugins?.Share;
    if (native?.share) {
      await native.share({ title, text, url, dialogTitle: title });
      return 'shared';
    }
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return 'shared';
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(`${text} ${url}`);
      return 'copied';
    }
  } catch { /* пользователь закрыл окно */ }
  return 'none';
}
