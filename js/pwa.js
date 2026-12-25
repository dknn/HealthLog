// Installation, offline-understøttelse og opdatering.

export function setupInstall(button) {
  let installPrompt = null;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    button.hidden = false;
  });
  button.addEventListener('click', () => {
    installPrompt?.prompt();
    installPrompt = null;
    button.hidden = true;
  });
  window.addEventListener('appinstalled', () => { button.hidden = true; });
}

export async function setupUpdates(bar, button) {
  if (!('serviceWorker' in navigator)) return;

  const registration = await navigator.serviceWorker.register('sw.js');
  // Uden en aktiv controller er det første installation og ikke en opdatering.
  const showIfWaiting = () => {
    if (registration.waiting && navigator.serviceWorker.controller) bar.hidden = false;
  };

  showIfWaiting();
  registration.addEventListener('updatefound', () => {
    registration.installing?.addEventListener('statechange', showIfWaiting);
  });
  button.addEventListener('click', () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    registration.waiting?.postMessage('skip-waiting');
  });
  // En installeret app kan ligge åben i dagevis, så tjek igen når den hentes frem.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) registration.update().catch(() => {});
  });
}

/** Beder browseren om ikke at rydde data automatisk ved pladsmangel. */
export function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {});
}
