import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

const DISMISSED_KEY = 'cc_pwa_install_dismissed';

function isInstalledStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.navigator.standalone === true
  );
}

function isDismissed() {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function markDismissed() {
  try {
    window.localStorage.setItem(DISMISSED_KEY, '1');
  } catch {
    // Ignore storage errors (e.g., private browsing restrictions)
  }
}

function isIphoneDevice() {
  if (typeof window === 'undefined') return false;
  return /iPhone|iPod/i.test(window.navigator.userAgent || '');
}

function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIphoneTip, setShowIphoneTip] = useState(
    () => !isInstalledStandalone() && !isDismissed() && isIphoneDevice()
  );

  useEffect(() => {
    if (isInstalledStandalone() || isDismissed()) return undefined;

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      if (!isInstalledStandalone() && !isDismissed()) {
        setDeferredPrompt(event);
      }
    };

    const handleAppInstalled = () => {
      markDismissed();
      setDeferredPrompt(null);
      setShowIphoneTip(false);
    };

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (event) => {
      if (event.matches) {
        setDeferredPrompt(null);
        setShowIphoneTip(false);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  if (!deferredPrompt && !showIphoneTip) {
    return null;
  }

  const handleClose = () => {
    markDismissed();
    setDeferredPrompt(null);
    setShowIphoneTip(false);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        markDismissed();
      }
    } catch {
      // Ignore prompt errors
    } finally {
      setDeferredPrompt(null);
    }
  };

  return (
    <aside
      role="region"
      aria-label="Install Community Connect app"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-[90] w-[calc(100%-2rem)] sm:w-auto sm:max-w-md ml-auto flex items-center gap-3 p-3 rounded-2xl bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border border-gray-200 dark:border-gray-700 shadow-lg text-gray-900 dark:text-gray-100"
    >
      <img
        src="/icons/icon-192.png"
        alt="Community Connect"
        className="w-10 h-10 rounded-xl shrink-0"
      />

      <div className="min-w-0 flex-1 pr-1">
        <p className="text-sm font-semibold leading-tight whitespace-nowrap">
          Install Community Connect
        </p>
        {showIphoneTip && !deferredPrompt ? (
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5 flex items-center gap-1 whitespace-nowrap">
            <Share className="w-3.5 h-3.5 shrink-0 text-primary" />
            <span>Share &gt; Add to Home Screen</span>
          </p>
        ) : (
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5 whitespace-nowrap">
            Add to your home screen
          </p>
        )}
      </div>

      {deferredPrompt && (
        <button
          type="button"
          onClick={handleInstall}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold shrink-0 whitespace-nowrap transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          Install
        </button>
      )}

      <button
        type="button"
        onClick={handleClose}
        aria-label="Close install banner"
        className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0 transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </aside>
  );
}

export default InstallAppBanner;
