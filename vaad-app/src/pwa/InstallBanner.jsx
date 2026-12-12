import React, { useState } from 'react';
import BrandIcon from '../components/ui/BrandIcon';
import IOSInstallModal from './IOSInstallModal';
import usePWAInstall from './usePWAInstall';

/*
 * Compact "add Vaad AI to the home screen" banner, mobile only.
 * Renders nothing unless the app can be installed (see usePWAInstall), and stays hidden
 * once the user closes it (saved in localStorage under `storageKey`).
 *
 * Placed at the top of the tenant portal and the dashboard, and above the landing-page footer.
 */

const DEFAULT_KEY = 'vaadai-install-banner-dismissed';

const readDismissed = (key) => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

export default function InstallBanner({ storageKey = DEFAULT_KEY, className = '' }) {
  const { isInstallable, showIOSModal, closeIOSModal, promptInstall } = usePWAInstall();
  const [dismissed, setDismissed] = useState(() => readDismissed(storageKey));

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      /* private mode: hide for this visit only */
    }
  };

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') dismiss();
  };

  return (
    <>
      {isInstallable && !dismissed && (
        <aside
          aria-label="התקנת האפליקציה"
          dir="rtl"
          className={`tw md:hidden flex items-center gap-gutter-sm p-gutter-sm ps-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body ${className}`}
        >
          <span className="shrink-0 w-10 h-10 rounded-md bg-light-surface-container-low border border-light-outline-variant inline-flex items-center justify-center">
            <BrandIcon size={28} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="font-title text-label-lg text-light-on-surface truncate">גישה מהירה מהנייד</p>
            <p className="font-label text-label-md text-light-on-surface-variant truncate">הוסף את Vaad AI למסך הבית</p>
          </div>
          <button
            type="button"
            onClick={install}
            className="shrink-0 inline-flex items-center justify-center min-h-[36px] px-gutter-md rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
          >
            התקן
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="סגירה"
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface"
          >
            <span className="material-symbols-outlined text-[20px] leading-none" aria-hidden="true">close</span>
          </button>
        </aside>
      )}
      <IOSInstallModal open={showIOSModal} onClose={closeIOSModal} />
    </>
  );
}
