import React, { useState } from 'react';
import { Button, Dialog } from '../../components/ui/kit';

const EmailOption = ({ checked, onChange, label, email }) => (
  <label className="flex items-center gap-gutter-sm min-h-[40px] cursor-pointer">
    <input type="radio" name="login-email" checked={checked} onChange={onChange} className="shrink-0 w-4 h-4 m-0 accent-light-primary" />
    <span className="min-w-0 flex flex-col">
      <span className="font-label text-label-lg text-light-on-surface">{label}</span>
      <span className="font-label text-label-md text-light-on-surface-variant break-all"><bdi>{email}</bdi></span>
    </span>
  </label>
);

/**
 * The phone / e-mail of a new resident or user already belongs to someone (the server's "person_exists" answer).
 * onChoose('new') - another person who shares the phone; onChoose('same', useNewEmail) - link the existing person.
 * samePrimary: "the same person" is the likely answer, so it comes first.
 * newEmail: the typed e-mail. When the person has another one, tells / asks which of them stays his login.
 */
const ExistingPersonDialog = ({ conflict, newLabel, sameLabel, onChoose, onCancel, samePrimary = false, newEmail = '' }) => {
  const byPhone = conflict.matchedBy === 'phone';
  const sameFirst = samePrimary || !byPhone;
  const [useNewEmail, setUseNewEmail] = useState(false);
  const { currentEmail, canChangeEmail } = conflict;
  const asksEmail = !!(newEmail && currentEmail && canChangeEmail);

  const same = <Button key="same" variant={sameFirst ? 'primary' : 'outline'} icon="person" onClick={() => onChoose('same', asksEmail && useNewEmail)}>{sameLabel}</Button>;
  const other = byPhone && <Button key="new" variant={sameFirst ? 'outline' : 'primary'} icon="person_add" onClick={() => onChoose('new')}>{newLabel}</Button>;

  return (
    <Dialog title={byPhone ? 'מספר הטלפון כבר קיים' : 'כתובת הדוא"ל כבר קיימת'} icon="group" onClose={onCancel} zClass="z-[1100]">
      <div className="flex flex-col gap-gutter-lg">
        <p className="text-body-lg">{conflict.message}.</p>
        {asksEmail && (
          <fieldset className="m-0 p-gutter-md border border-light-outline-variant rounded-md min-w-0 flex flex-col gap-gutter-xs">
            <legend className="px-gutter-xs font-label text-label-md text-light-on-surface-variant">אם זה אותו אדם, עם איזה דוא"ל תהיה הכניסה?</legend>
            <EmailOption checked={!useNewEmail} onChange={() => setUseNewEmail(false)} label="להשאיר את הקיים" email={currentEmail} />
            <EmailOption checked={useNewEmail} onChange={() => setUseNewEmail(true)} label="להחליף לחדש (הקיים יפסיק לעבוד)" email={newEmail} />
          </fieldset>
        )}
        {newEmail && canChangeEmail === false && (
          <p className="text-body-md text-light-on-surface-variant">
            אם זה אותו אדם, הדוא"ל הקיים {currentEmail && <bdi>{currentEmail} </bdi>}יישאר. אי אפשר להחליף אותו מכאן, כי האדם אינו רק בבניינים שבניהולך.
          </p>
        )}
        <div className="flex flex-col gap-gutter-sm">
          {sameFirst ? [same, other] : [other, same]}
          <Button variant="outline" onClick={onCancel}>{byPhone ? 'חזרה לטופס' : 'חזרה לטופס לתיקון הדוא"ל'}</Button>
        </div>
      </div>
    </Dialog>
  );
};

export default ExistingPersonDialog;
