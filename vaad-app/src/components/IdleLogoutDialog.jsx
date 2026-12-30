// components/IdleLogoutDialog.jsx - blocking "המערכת עומדת לנתק אותך" warning (see hooks/useIdleLogout.js).
// No close button, no backdrop / Escape close: the user chooses "הישאר מחובר" or "התנתק עכשיו", or the countdown ends.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, btnOutline, btnPrimary } from './ui/kit';

const mmss = (seconds) => {
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export default function IdleLogoutDialog({ secondsLeft, totalSeconds, onStay, onLogout }) {
  const stayRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    stayRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, []);

  // Keep focus inside the dialog; Escape does not close it
  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return; }
    if (e.key !== 'Tab') return;
    const focusable = dialogRef.current?.querySelectorAll('button');
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const percent = totalSeconds ? Math.max(0, Math.min(100, (secondsLeft / totalSeconds) * 100)) : 0;
  const urgent = secondsLeft <= 10;

  return createPortal(
    <div className="tw fixed inset-0 z-[10060] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-gutter-lg" dir="rtl">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-title"
        aria-describedby="idle-desc"
        onKeyDown={onKeyDown}
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-xl p-gutter-lg flex flex-col gap-gutter-md font-body text-light-on-surface dark:text-dark-on-surface"
      >
        <div className="flex items-start gap-gutter-sm">
          <span className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-amber-50 text-amber-800">
            <Icon name="timer" className="text-[22px]" />
          </span>
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <h2 id="idle-title" className="font-title text-title-lg">המערכת עומדת לנתק אותך</h2>
            <p id="idle-desc" className="font-body text-body-md text-light-on-surface-variant">
              לא זוהתה פעילות ב־10 הדקות האחרונות. מטעמי אבטחה תבוצע התנתקות אוטומטית בסיום הספירה לאחור.
            </p>
          </div>
        </div>

        <div className={`flex flex-col gap-gutter-sm p-gutter-md rounded-lg border ${urgent ? 'border-light-error/30 bg-light-error-container' : 'border-light-outline-variant bg-light-surface-container-low'}`}>
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">התנתקות בעוד</span>
            <span
              className={`font-headline text-[32px] leading-none tabular-nums ${urgent ? 'text-light-error' : 'text-light-on-surface'}`}
              dir="ltr"
              aria-hidden="true"
            >
              {mmss(secondsLeft)}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="זמן עד להתנתקות"
            aria-valuemin={0}
            aria-valuemax={totalSeconds}
            aria-valuenow={secondsLeft}
            aria-valuetext={`${secondsLeft} שניות`}
            className="h-2 rounded-full bg-light-outline-variant/50 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${urgent ? 'bg-light-error' : 'bg-light-primary'}`}
              style={{ width: `${percent}%` }}
            />
          </div>
          {/* Announce at a few points only, not every second */}
          <span className="sr-only" aria-live="assertive">
            {[60, 30, 10].includes(secondsLeft) ? `התנתקות בעוד ${secondsLeft} שניות` : ''}
          </span>
        </div>

        <div className="flex gap-gutter-sm">
          <button ref={stayRef} type="button" onClick={onStay} className={`${btnPrimary} flex-1 justify-center`}>
            <Icon name="check_circle" className="text-[18px]" />
            הישאר מחובר
          </button>
          <button type="button" onClick={onLogout} className={`${btnOutline} flex-1 justify-center`}>
            <Icon name="logout" className="text-[18px]" />
            התנתק עכשיו
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
