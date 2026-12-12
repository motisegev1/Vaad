import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import BrandIcon from '../components/ui/BrandIcon';
import { btnPrimary } from '../components/ui/kit';

/*
 * iPhone/iPad (Safari) "Add to home screen" instructions.
 * iOS has no install prompt, so usePWAInstall().promptInstall() opens this dialog instead.
 * Bottom sheet on mobile, centered dialog from sm up.
 *
 * <IOSInstallModal open={showIOSModal} onClose={closeIOSModal} />
 */

const STEPS = [
  {
    icon: 'ios_share',
    title: 'לחץ על כפתור השיתוף',
    text: 'בסרגל התחתון של Safari, לחץ על אייקון הריבוע עם החץ כלפי מעלה.',
  },
  {
    icon: 'add_box',
    title: 'בחר ״הוסף למסך הבית״',
    text: (
      <>
        גלול למטה בתפריט שנפתח ולחץ על <strong className="font-semibold text-light-on-surface">הוסף למסך הבית</strong>{' '}
        <span dir="ltr">(Add to Home Screen)</span>.
      </>
    ),
  },
  {
    icon: 'check_circle',
    title: 'לחץ ״הוסף״ בפינה העליונה',
    text: (
      <>
        האייקון של <strong className="font-semibold text-light-on-surface">Vaad AI</strong> יופיע מיד על מסך הבית שלך כמו אפליקציה.
      </>
    ),
  },
];

const Symbol = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined leading-none ${className}`} aria-hidden="true">{name}</span>
);

export default function IOSInstallModal({ open, onClose }) {
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="tw fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-light-inverse-surface/40 font-body"
      dir="rtl"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-install-title"
        className="w-full sm:max-w-md max-h-[92vh] flex flex-col overflow-hidden rounded-t-lg sm:rounded-lg bg-light-surface-container-lowest border border-light-outline-variant shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="shrink-0 flex items-center gap-gutter-md px-gutter-lg py-gutter-md border-b border-light-outline-variant">
          <span className="shrink-0 w-11 h-11 rounded-md bg-light-surface-container-low border border-light-outline-variant inline-flex items-center justify-center">
            <BrandIcon size={30} />
          </span>
          <div className="flex-1 min-w-0">
            <h2 id="ios-install-title" className="font-headline text-title-md text-light-on-surface">הוספת Vaad AI למסך הבית</h2>
            <p className="font-label text-label-md text-light-on-surface-variant">לאייפון (Safari) • 3 צעדים פשוטים</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="סגירה"
            className="shrink-0 inline-flex items-center justify-center w-9 h-9 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <Symbol name="close" className="text-[22px]" />
          </button>
        </header>

        {/* Steps */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-light-surface p-gutter-lg flex flex-col gap-gutter-md">
          <ol className="flex flex-col gap-gutter-md">
            {STEPS.map((step, i) => (
              <li
                key={step.icon}
                className="flex items-start gap-gutter-md bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md"
              >
                <span className="shrink-0 w-8 h-8 rounded-full bg-light-primary text-light-on-primary font-headline text-label-lg tabular-nums inline-flex items-center justify-center">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
                  <h3 className="font-title text-title-md text-light-on-surface">{step.title}</h3>
                  <p className="text-body-md text-light-on-surface-variant">{step.text}</p>
                </div>
                <span className="shrink-0 w-10 h-10 rounded-md bg-light-surface-container-low text-light-primary inline-flex items-center justify-center">
                  <Symbol name={step.icon} className="text-[24px]" />
                </span>
              </li>
            ))}
          </ol>

          <div className="flex items-start gap-gutter-sm rounded-md border border-light-primary/20 bg-light-primary/5 p-gutter-md text-light-on-surface">
            <Symbol name="info" className="text-[20px] text-light-primary mt-0.5" />
            <p className="text-body-md">
              <span className="font-semibold">טיפ:</span> אם פתחת את הקישור מתוך וואטסאפ, לחץ קודם על אייקון הדפדפן כדי לפתוח ב־Safari.
            </p>
          </div>
        </div>

        {/* Footer */}
        <footer className="shrink-0 px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-lowest pb-[max(16px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className={`${btnPrimary} w-full`}>
            הבנתי, תודה
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
