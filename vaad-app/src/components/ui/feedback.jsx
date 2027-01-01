// Global user feedback: toasts + a branded confirmation dialog. Replaces window.alert / confirm / prompt.
//
//   import { toast, confirmAction } from '../../components/ui/feedback';
//   toast.success('הדייר נשמר', 'הפרטים עודכנו בהצלחה');
//   toast.error('השמירה נכשלה', err.message);
//   toast.info('אין נתונים לייצוא');
//   if (!(await confirmAction({ title: 'מחיקת דייר', message: 'הדייר יוסר מהבניין.', confirmLabel: 'מחק דייר' }))) return;
//   Non-destructive: confirmAction({ tone: 'primary', icon: 'help', title, message, confirmLabel })
//
// Both work from anywhere (components, helpers, fetch code). <FeedbackHost /> is mounted once at the app root.
// Same logic in vaad-admin/src/components/ui/feedback.jsx - keep both in sync. Only the look differs (colors, the drawn V).
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Dialog, Button, btnOutline } from './kit';

const TOAST_MS = 3500;

/* ---------- tiny store ---------- */

let toasts = [];
let confirmQueue = []; // [{ opts, resolve }]; the first one is shown
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
let nextId = 1;

const pushToast = (type, title, description) => {
  const id = nextId++;
  // toast.error(err) / toast.success('text') are fine too
  const text = title instanceof Error ? title.message : title;
  toasts = [...toasts, { id, type, title: text || '', description: description instanceof Error ? description.message : description }].slice(-4);
  emit();
  setTimeout(() => dismissToast(id), TOAST_MS);
  return id;
};

export const dismissToast = (id) => {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
};

export const toast = {
  success: (title, description) => pushToast('success', title, description),
  error: (title, description) => pushToast('error', title, description),
  info: (title, description) => pushToast('info', title, description),
};

/** Branded replacement for window.confirm. Resolves true on confirm, false on cancel / Escape / backdrop. */
export const confirmAction = (opts = {}) =>
  new Promise((resolve) => {
    confirmQueue = [...confirmQueue, { opts: typeof opts === 'string' ? { message: opts } : opts, resolve }];
    emit();
  });

const finishConfirm = (result) => {
  const [current, ...rest] = confirmQueue;
  confirmQueue = rest;
  emit();
  current?.resolve(result);
};

/* ---------- host ---------- */

// Status colors from the brand palette: success #065F46, error #BA1A1A, info #92400E
const TOAST_STYLE = {
  success: { border: 'border-[#065F46]/30', dot: 'bg-[#065F46]', role: 'status' },
  error: { icon: 'priority_high', border: 'border-[#BA1A1A]/40', dot: 'bg-[#BA1A1A]', role: 'alert' },
  info: { icon: 'info_i', border: 'border-[#92400E]/40', dot: 'bg-[#92400E]', role: 'status' },
};

const DrawnCheck = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" strokeDasharray="1" className="animate-draw-check" />
  </svg>
);

function ToastCard({ t }) {
  const s = TOAST_STYLE[t.type] || TOAST_STYLE.info;
  return (
    <div
      role={s.role}
      className={`pointer-events-auto animate-toast-in w-full sm:w-[360px] flex items-start gap-gutter-sm p-gutter-md rounded-lg border ${s.border} bg-white shadow-lg font-body text-light-on-surface`}
    >
      <span className={`w-7 h-7 shrink-0 rounded-full ${s.dot} text-white inline-flex items-center justify-center`}>
        {s.icon ? <Icon name={s.icon} className="text-[16px]" /> : <DrawnCheck />}
      </span>
      <div className="flex-1 min-w-0 flex flex-col gap-[2px]">
        <span className="font-label text-label-lg text-light-on-surface break-words">{t.title}</span>
        {t.description && <span className="font-body text-body-md text-light-on-surface-variant break-words whitespace-pre-line">{t.description}</span>}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(t.id)}
        aria-label="סגור הודעה"
        className="w-7 h-7 shrink-0 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
      >
        <Icon name="close" className="text-[18px]" />
      </button>
    </div>
  );
}

function ConfirmHost({ opts }) {
  const confirmRef = useRef(null);
  const danger = opts.tone !== 'primary';

  // Escape closes only the confirmation (capture + stop, so a dialog underneath doesn't close too)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.stopPropagation();
      finishConfirm(false);
    };
    window.addEventListener('keydown', onKey, true);
    confirmRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <Dialog
      title={opts.title || (danger ? 'אישור מחיקה' : 'אישור פעולה')}
      icon={opts.icon || (danger ? 'delete' : 'help')}
      iconTone={danger ? 'error' : 'primary'}
      zClass="z-[10050]"
      onClose={() => finishConfirm(false)}
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm">
          <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={() => finishConfirm(false)}>
            {opts.cancelLabel || 'ביטול'}
          </button>
          <Button
            ref={confirmRef}
            variant={danger ? 'danger' : 'primary'}
            icon={opts.confirmIcon || (danger ? 'delete' : 'check')}
            className="w-full sm:w-auto"
            onClick={() => finishConfirm(true)}
          >
            {opts.confirmLabel || (danger ? 'מחיקה' : 'אישור')}
          </Button>
        </div>
      }
    >
      <p className="text-body-md text-light-on-surface-variant whitespace-pre-line">{opts.message || 'הפעולה אינה ניתנת לביטול.'}</p>
    </Dialog>
  );
}

/** Mount once at the app root. */
export function FeedbackHost() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);

  const current = confirmQueue[0];
  return (
    <>
      {createPortal(
        <div
          dir="rtl"
          aria-live="polite"
          className="tw fixed z-[10100] top-gutter-md inset-x-gutter-md sm:inset-x-auto sm:left-gutter-lg flex flex-col items-center sm:items-start gap-gutter-sm pointer-events-none"
        >
          {toasts.map((t) => <ToastCard key={t.id} t={t} />)}
        </div>,
        document.body
      )}
      {current && <ConfirmHost key={confirmQueue.length + ':' + (current.opts.title || '')} opts={current.opts} />}
    </>
  );
}
