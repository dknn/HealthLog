// Installation, offline-understøttelse og opdatering.

export function setupInstall(button, showMessage) {
  let installPrompt = null;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    button.textContent = 'Installér';
    button.disabled = false;
    button.hidden = false;
  });
  button.addEventListener('click', async () => {
    button.disabled = true;
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      button.textContent = 'Installerer…';
      showMessage('Installerer. Det kan tage op til et minut.');
    } else {
      // En prompt kan kun bruges én gang. Chrome sender selv en ny, når det er muligt.
      button.hidden = true;
      showMessage('Ikke installeret. Du kan også bruge Chromes menu ⋮');
    }
  });
  window.addEventListener('appinstalled', () => {
    button.hidden = true;
    showMessage('Installeret. Find HealthLog blandt dine apps.');
  });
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
    // Er versionen allerede aktiveret fra en anden fane, mangler siden kun at blive genindlæst.
    if (registration.waiting) registration.waiting.postMessage('skip-waiting');
    else location.reload();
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
