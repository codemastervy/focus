/**
 * Show a notification. Chrome on Android refuses `new Notification()` and only allows them through the
 * service worker, so that's tried first. Never throws: a missed reminder mustn't take the app down.
 */
export async function notify(title: string, options: NotificationOptions): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
