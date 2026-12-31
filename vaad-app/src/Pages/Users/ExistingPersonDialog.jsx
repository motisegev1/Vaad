import React from 'react';
import { Button, Dialog } from '../../components/ui/kit';

/**
 * The phone / e-mail of a new resident or user already belongs to someone (the server's "person_exists" answer).
 * onChoose('new') - another person who shares the phone; onChoose('same') - link the existing person.
 */
const ExistingPersonDialog = ({ conflict, newLabel, sameLabel, onChoose, onCancel }) => {
  const byPhone = conflict.matchedBy === 'phone';
  return (
    <Dialog title={byPhone ? 'מספר הטלפון כבר קיים' : 'כתובת הדוא"ל כבר קיימת'} icon="group" onClose={onCancel} zClass="z-[1100]">
      <div className="flex flex-col gap-gutter-lg">
        <p className="text-body-lg">{conflict.message}.</p>
        <div className="flex flex-col gap-gutter-sm">
          {byPhone && <Button icon="person_add" onClick={() => onChoose('new')}>{newLabel}</Button>}
          <Button variant={byPhone ? 'outline' : 'primary'} icon="person" onClick={() => onChoose('same')}>{sameLabel}</Button>
          <Button variant="outline" onClick={onCancel}>{byPhone ? 'חזרה לטופס' : 'חזרה לטופס לתיקון הדוא"ל'}</Button>
        </div>
      </div>
    </Dialog>
  );
};

export default ExistingPersonDialog;
