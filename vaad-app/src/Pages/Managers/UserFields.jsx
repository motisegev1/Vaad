import React from 'react';
import { Icon, inputBase } from '../../components/ui/kit';
import { isValidEmail, isValidPhone } from '../../utils/formValidation';

// Shared by the two dialogs of the users screen: SimpleUserForm (add) and UserDetailsDialog (view and edit)

export const PERMISSIONS = [
  { viewOnly: true, icon: 'visibility', label: 'צפייה בלבד', text: 'רואה את כל נתוני הבניין, בלי אפשרות לשנות' },
  { viewOnly: false, icon: 'edit', label: 'עריכה ומחיקה', text: 'גישה מלאה: צפייה, הוספה, עריכה ומחיקה' },
];
export const permissionOf = (viewOnly) => PERMISSIONS.find((p) => p.viewOnly === !!viewOnly);

/** A user who also lives in the building (the list gives 'לא צוין' without an apartment) */
export const isResident = (user) => !!user.ApartmentNumber && user.ApartmentNumber !== 'לא צוין';

/** Phones: two equal columns at the bottom of the sheet */
export const footerColumns = 'w-full grid grid-cols-2 gap-gutter-sm sm:flex sm:justify-end';

export const validateUser = ({ FullName, Email, Phone }) => {
  const errors = {};
  if (!FullName?.trim()) errors.FullName = 'שדה חובה — יש למלא שם מלא';
  if (!Email?.trim()) errors.Email = 'שדה חובה — יש להזין אימייל';
  else if (!isValidEmail(Email)) errors.Email = 'אימייל לא תקין';
  if (!Phone?.trim()) errors.Phone = 'שדה חובה — יש להזין טלפון';
  else if (!isValidPhone(Phone)) errors.Phone = 'מספר טלפון לא תקין (9-10 ספרות)';
  return errors;
};

export const TextField = ({ id, label, error, className = '', required = true, ...input }) => (
  <div className="min-w-0 flex flex-col gap-gutter-xs">
    <label htmlFor={id} className="font-label text-label-lg text-light-on-surface">{label} {required && <span className="text-light-error">*</span>}</label>
    <input id={id} required={required} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
      className={`${inputBase} min-h-[44px] ${error ? '!border-light-error focus:!ring-light-error/20' : ''} ${className}`} {...input} />
    {error && <span id={`${id}-error`} className="font-label text-label-sm text-light-error">{error}</span>}
  </div>
);

export const PermissionPicker = ({ value, onChange, disabled, note }) => (
  <fieldset className="m-0 p-0 border-0 min-w-0 flex flex-col gap-gutter-xs" disabled={disabled}>
    <legend className="font-label text-label-lg text-light-on-surface p-0 mb-gutter-xs">סוג הרשאה</legend>
    {PERMISSIONS.map(({ viewOnly, icon, label, text }) => {
      const on = value === viewOnly;
      return (
        <label key={label} className={`p-gutter-md rounded-md border flex items-center gap-gutter-md transition-colors focus-within:ring-2 focus-within:ring-light-primary/40 ${disabled ? 'opacity-60' : 'cursor-pointer'} ${on ? 'border-light-primary bg-light-primary-soft' : 'border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low'}`}>
          <input type="radio" name="permission" checked={on} onChange={() => onChange(viewOnly)} className="shrink-0 w-4 h-4 m-0 accent-light-primary" />
          <Icon name={icon} className="text-light-primary text-[20px]" />
          <span className="flex flex-col gap-[2px]">
            <span className="font-label text-label-lg text-light-on-surface">{label}</span>
            <span className="font-label text-label-sm text-light-on-surface-variant">{text}</span>
          </span>
        </label>
      );
    })}
    {note && <span className="font-label text-label-sm text-light-on-surface-variant">{note}</span>}
  </fieldset>
);
