import React, { useId } from 'react';
import { Icon } from './ui/kit';

/*
 * Form field: label + control + hint/error, with the ids wired for screen readers.
 *   <Field label="שם הספק" required error={errors.name}>
 *     {(p) => <input {...p} className={inputBase} value={...} onChange={...} />}
 *   </Field>
 * The render prop receives { id, required, 'aria-invalid', 'aria-describedby' }.
 * An empty required field is caught on submit by RequiredFieldsGuard (ui/fieldErrors.js), before the form's own checks.
 */
export default function Field({ label, required = false, error, hint, className = '', children }) {
  const id = useId();
  const descId = `${id}-desc`;
  const controlProps = { id, required: required || undefined, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? descId : undefined };
  return (
    <div className={`flex flex-col gap-gutter-xs min-w-0 ${className}`}>
      {label && (
        <label htmlFor={id} className="font-label text-label-lg text-light-on-surface">
          {label}
          {required && <span className="text-light-error" aria-hidden="true"> *</span>}
        </label>
      )}
      {typeof children === 'function' ? children(controlProps) : children}
      {error ? (
        <span id={descId} className="inline-flex items-center gap-[2px] font-label text-label-md text-light-error">
          <Icon name="error" className="text-[14px]" />
          {error}
        </span>
      ) : hint ? (
        <span id={descId} className="font-label text-label-md text-light-on-surface-variant">{hint}</span>
      ) : null}
    </div>
  );
}

// Banner for a failed submit / load inside a dialog or page.
export function FormError({ children }) {
  if (!children) return null;
  return (
    <div role="alert" className="flex items-start gap-gutter-xs p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg">
      <Icon name="error" />
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}

// Invalid-state class for inputs (pairs with inputBase).
export const invalidInput = 'border-light-error focus:border-light-error focus:ring-light-error/20';
