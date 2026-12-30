// Hebrew messages under the field, instead of the browser's "Please fill out this field." bubble. One place for all forms.
//
// <RequiredFieldsGuard /> is mounted once at the app root. On submit of any form it checks the fields marked `required`
// before the form's own onSubmit runs. When something is missing the submit stops, each missing field gets
// "שדה חובה — יש למלא ..." below it with a red frame, and the first one gets the focus. The message goes away as soon as the field is filled.
//
//   <form noValidate>                     every form: the browser shows no bubble
//   required                              on the input / select / textarea / <DatePicker> / <SearchableSelect>
//   data-required-message="שדה חובה — יש למלא תיאור להוצאה"   optional text (requiredMessage on the two components); the default is built from the label
//   <form noValidate data-native-checks>  also checks what the browser used to check: e-mail format, min / max, length, pattern
//   <fieldset data-required-group>        at least one checkbox (or role="radio" button) inside must be checked
//
// Dialogs that save with a plain button, without a <form>, call checkRequired(container) at the start of the save.
//
// The error is written straight to the page (not through React state), so a form needs no code of its own.
import { useEffect } from 'react';
import './fieldErrors.css';

const PREFIX = 'שדה חובה — ';
const ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-2h2v2Zm0-4h-2V7h2v6Z"/></svg>';

const active = new Map(); // control -> { target, message, required, hadInvalid }
let nextId = 0;

/* ---------- message text ---------- */

export const cleanLabel = (text) => String(text || '')
  .replace(/\([^)]*\)/g, ' ')
  .replace(/[*:]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^(בחר|בחרו|בחירת|הזן|הזינו|הזנת|הקלד|הקלידו|מלא|מלאו)\s+/, '');

/** kind: 'text' | 'value' (numbers, phone, e-mail, password) | 'select' | 'date' | 'file' | 'checkbox' */
export function requiredText(kind, label) {
  const name = cleanLabel(label);
  if (kind === 'checkbox') return `${PREFIX}יש לסמן את התיבה`;
  if (kind === 'file') return `${PREFIX}יש לבחור קובץ`;
  if (kind === 'date') return `${PREFIX}יש לבחור ${name || 'תאריך'}`;
  if (kind === 'select') return `${PREFIX}יש לבחור ${name || 'ערך'}`;
  if (kind === 'value') return `${PREFIX}יש להזין ${name || 'ערך'}`;
  return `${PREFIX}יש למלא ${name || 'שדה זה'}`;
}

/* ---------- reading a control ---------- */

// The part of a control that is seen and focused: SearchableSelect keeps its value in a hidden input next to the button
const targetOf = (control) => {
  const box = control.closest('[data-field-box="select"]');
  return (box && box.querySelector('[role="combobox"]')) || control;
};

const kindOf = (control) => {
  const box = control.closest('[data-field-box]');
  if (box) return box.dataset.fieldBox;
  if (control.tagName === 'SELECT') return 'select';
  if (['date', 'month', 'time', 'datetime-local'].includes(control.type)) return 'date';
  if (['number', 'tel', 'email', 'password', 'url'].includes(control.type)) return 'value';
  if (control.type === 'radio') return 'select';
  if (control.type === 'checkbox' || control.type === 'file') return control.type;
  return 'text';
};

const textOf = (node) => {
  if (!node) return '';
  const copy = node.cloneNode(true);
  copy.querySelectorAll('input, select, textarea, button, [role="listbox"], [aria-hidden="true"], .field-error-message, .material-symbols-outlined').forEach((n) => n.remove());
  return copy.textContent;
};

const labelOf = (control) => {
  const target = targetOf(control);
  const byIds = (target.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
    .map((id) => textOf(document.getElementById(id))).join(' ');
  const id = target.id && window.CSS?.escape ? window.CSS.escape(target.id) : '';
  return target.getAttribute('aria-label')
    || byIds
    || (id && textOf(document.querySelector(`label[for="${id}"]`)))
    || textOf(target.closest('label'))
    || '';
};

const isGroup = (control) => control.hasAttribute('data-required-group');
const GROUP_OPTIONS = 'input:not(:disabled), [role="radio"]:not(:disabled), [role="checkbox"]:not(:disabled)';

export const isMissing = (control) => {
  if (isGroup(control)) return !control.querySelector('input:checked:not(:disabled), [aria-checked="true"]:not(:disabled)');
  if (control.type === 'checkbox') return !control.checked;
  if (control.type === 'radio') {
    const scope = control.form || document;
    return ![...scope.querySelectorAll('input[type="radio"]')].some((r) => r.name === control.name && r.checked);
  }
  if (control.type === 'file') return control.files.length === 0;
  return control.value.trim() === '';
};

const isChecked = (control) => {
  if (control.matches(':disabled') || control.readOnly || control.type === 'hidden') return false;
  if (isGroup(control) && !control.querySelector(GROUP_OPTIONS)) return false;
  return targetOf(control).getClientRects().length > 0; // hidden fields are not part of the current step
};

// What the browser checks besides `required`
const formatError = (control) => {
  const v = control.validity;
  if (!v || v.valid) return null;
  if (v.badInput) return 'יש להזין מספר תקין';
  if (v.typeMismatch) return control.type === 'email' ? 'כתובת המייל אינה תקינה' : 'הקישור אינו תקין';
  if (v.rangeUnderflow) return `הערך המינימלי הוא ${control.min}`;
  if (v.rangeOverflow) return `הערך המקסימלי הוא ${control.max}`;
  if (v.stepMismatch) return Number(control.step || 1) === 1 ? 'יש להזין מספר שלם' : 'יש להזין מספר עם עד שתי ספרות אחרי הנקודה';
  if (v.tooShort) return `יש להזין לפחות ${control.minLength} תווים`;
  if (v.tooLong) return `אפשר להזין עד ${control.maxLength} תווים`;
  if (v.patternMismatch) return control.title || 'הערך אינו בפורמט הנדרש';
  return null;
};

/* ---------- showing and clearing ---------- */

// The message goes under the whole field: out of an icon wrapper, and out of a row that holds the input beside a button
const messagePlace = (control, target) => {
  let box = control.closest('[data-field-box]') || target;
  for (let parent = box.parentElement; parent && !['FORM', 'FIELDSET', 'BODY'].includes(parent.tagName); parent = box.parentElement) {
    const style = window.getComputedStyle(parent);
    const row = /flex/.test(style.display) && style.flexDirection.startsWith('row');
    const iconWrapper = style.position === 'relative' && parent.offsetHeight <= box.offsetHeight + 6;
    if (!row && !iconWrapper) break;
    box = parent;
  }
  return box;
};

const clearError = (control) => {
  const error = active.get(control);
  if (!error) return;
  active.delete(control);
  error.message.remove();
  const { target } = error;
  target.removeAttribute('data-field-error');
  if (!error.hadInvalid) target.removeAttribute('aria-invalid');
  const described = (target.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== error.message.id);
  if (described.length) target.setAttribute('aria-describedby', described.join(' '));
  else target.removeAttribute('aria-describedby');
};

const showError = (control, text, required) => {
  clearError(control);
  const target = targetOf(control);
  const message = document.createElement('p');
  nextId += 1;
  message.id = `field-error-${nextId}`;
  message.className = 'field-error-message';
  message.dir = 'rtl';
  message.innerHTML = ICON;
  message.appendChild(document.createElement('span')).textContent = text;
  if (isGroup(control)) control.appendChild(message);
  else messagePlace(control, target).insertAdjacentElement('afterend', message);

  active.set(control, { target, message, required, hadInvalid: target.getAttribute('aria-invalid') === 'true' });
  target.setAttribute('data-field-error', '');
  target.setAttribute('aria-invalid', 'true');
  target.setAttribute('aria-describedby', `${target.getAttribute('aria-describedby') || ''} ${message.id}`.trim());
};

const focusField = (control) => {
  const target = isGroup(control) ? control.querySelector(GROUP_OPTIONS) : targetOf(control);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ block: 'center' });
};

/** For a rule of the form itself (e.g. an amount above the balance): the message under the field, until it is edited. */
export const markField = (control, text) => {
  showError(control, text, false);
  focusField(control);
};

const clearFilled = () => {
  [...active.entries()].forEach(([control, error]) => {
    if (!control.isConnected || (error.required && !isMissing(control))) clearError(control);
  });
};

/**
 * Checks the required fields of a <form> or of any element, marks the missing ones and focuses the first.
 * Returns true when nothing is missing.
 */
export function checkRequired(container, { nativeChecks = false } = {}) {
  if (!container) return true;
  const inside = [...container.querySelectorAll('input, select, textarea, [data-required-group]')];
  // Fields outside the <form> tag that belong to it with form="id"
  const controls = container.tagName === 'FORM'
    ? [...new Set([...inside, ...[...container.elements].filter((c) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(c.tagName))])]
    : inside;

  controls.forEach(clearError);
  const groups = new Set();
  const failed = controls.filter(isChecked).filter((control) => {
    const required = control.required || isGroup(control);
    if (required && control.validity?.badInput !== true && isMissing(control)) {
      if (control.type === 'radio') {
        if (groups.has(control.name)) return false;
        groups.add(control.name);
      }
      showError(control, control.getAttribute('data-required-message') || requiredText(kindOf(control), labelOf(control)), true);
      return true;
    }
    const format = nativeChecks || control.validity?.badInput ? formatError(control) : null;
    if (format) showError(control, format, false);
    return !!format;
  });

  if (failed.length > 0) focusField(failed[0]);
  return failed.length === 0;
}

export function RequiredFieldsGuard() {
  useEffect(() => {
    const onSubmit = (e) => {
      const form = e.target;
      if (form.tagName !== 'FORM' || e.submitter?.formNoValidate) return;
      if (checkRequired(form, { nativeChecks: form.hasAttribute('data-native-checks') })) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onEdit = (e) => {
      const error = active.get(e.target);
      if (error && (!error.required || !isMissing(e.target))) clearError(e.target);
    };
    // Our own select and date picker change without an input event: look again after the click / key was handled
    const later = () => { if (active.size > 0) setTimeout(clearFilled, 0); };

    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('input', onEdit, true);
    document.addEventListener('change', onEdit, true);
    const events = ['input', 'change', 'click', 'keydown', 'focusin'];
    events.forEach((name) => document.addEventListener(name, later, true));
    return () => {
      document.removeEventListener('submit', onSubmit, true);
      document.removeEventListener('input', onEdit, true);
      document.removeEventListener('change', onEdit, true);
      events.forEach((name) => document.removeEventListener(name, later, true));
    };
  }, []);
  return null;
}
