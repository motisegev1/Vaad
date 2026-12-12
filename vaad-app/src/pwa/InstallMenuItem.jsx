import React from 'react';
import IOSInstallModal from './IOSInstallModal';
import usePWAInstall from './usePWAInstall';

/*
 * "Add to home screen" row for the mobile side menu (Layout.jsx), right above logout.
 * Renders nothing unless the app can be installed (see usePWAInstall).
 */
export default function InstallMenuItem({ className = '' }) {
  const { isInstallable, showIOSModal, closeIOSModal, promptInstall } = usePWAInstall();

  return (
    <>
      {isInstallable && (
        <button
          type="button"
          onClick={promptInstall}
          className={`w-full flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded text-light-primary hover:bg-light-surface-container-low font-label text-label-lg text-right dark:text-dark-primary dark:hover:bg-dark-surface-container-low ${className}`}
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">install_mobile</span>
          <span>הוסף למסך הבית</span>
        </button>
      )}
      <IOSInstallModal open={showIOSModal} onClose={closeIOSModal} />
    </>
  );
}
