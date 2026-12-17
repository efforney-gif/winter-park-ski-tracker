// Cross-Platform iPhone (iOS Safari) & Android (Chrome) PWA Install + Offline + Wake Lock Manager

window.WPPwa = (() => {
  let deferredInstallPrompt = null;
  let wakeLock = null;
  let wakeLockWanted = false;
  let onStatusChange = null;

  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isSecure = window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !isSecure) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then(() => {
        if (onStatusChange) onStatusChange(getStatus());
      }).catch(() => {});
    });
  }

  function bindInstallEvents() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (onStatusChange) onStatusChange(getStatus());
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (onStatusChange) onStatusChange(getStatus());
    });

    // Re-acquire screen wake lock when returning to app on the mountain
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && wakeLockWanted) {
        acquireWakeLock();
      }
    });
  }

  async function promptAndroidInstall() {
    if (!deferredInstallPrompt) return { outcome: 'unavailable' };
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (onStatusChange) onStatusChange(getStatus());
    return choice;
  }

  async function acquireWakeLock() {
    wakeLockWanted = true;
    if (!('wakeLock' in navigator)) return false;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function releaseWakeLock() {
    wakeLockWanted = false;
    if (wakeLock) {
      try { await wakeLock.release(); } catch (_) {}
      wakeLock = null;
    }
  }

  function getStatus() {
    return {
      isIOS,
      isAndroid,
      isStandalone,
      isSecure,
      canNativeInstall: Boolean(deferredInstallPrompt),
      offlineReady: 'serviceWorker' in navigator && isSecure,
      wakeLockSupported: 'wakeLock' in navigator
    };
  }

  function init(cb) {
    onStatusChange = cb;
    registerServiceWorker();
    bindInstallEvents();
    if (cb) cb(getStatus());
  }

  return {
    init,
    getStatus,
    promptAndroidInstall,
    acquireWakeLock,
    releaseWakeLock
  };
})();
