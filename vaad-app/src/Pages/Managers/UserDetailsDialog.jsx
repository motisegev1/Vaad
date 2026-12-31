import React, { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Icon, btnOutline } from '../../components/ui/kit';
import { confirmAction, toast } from '../../components/ui/feedback';
import { updateUserManager } from '../../Fetch/fetchUser';
import { getUserData } from '../../utils/getUserData';
import { messageFromBody } from '../../utils/apiError';
import { PermissionPicker, TextField, footerColumns, isResident, permissionOf, validateUser } from './UserFields';

const formatAddress = ({ address, addressNumber, city } = {}) =>
  [[address, addressNumber].filter(Boolean).join(' '), city].filter(Boolean).join(', ');

const storedAddress = () => {
  const { address = '', addressNumber = '', city = '' } = getUserData()?.selectedBuildingInfo || {};
  return { address: address || '', addressNumber: String(addressNumber || ''), city: city || '' };
};

const Row = ({ icon, label, children }) => (
  <div className="flex items-center gap-gutter-md py-gutter-sm">
    <span className="w-9 h-9 rounded bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center shrink-0"><Icon name={icon} /></span>
    <div className="flex-1 min-w-0 flex flex-col">
      <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
      {children}
    </div>
  </div>
);
const valueClass = 'font-label text-label-lg text-light-on-surface break-words';

/**
 * A user of the building: details, and editing of them.
 * onSaved(user) - after a successful save, with the new values; the dialog goes back to the details.
 */
const UserDetailsDialog = ({ user, onClose, onSaved, onRemove, removing = false }) => {
  const [building, setBuilding] = useState(storedAddress);
  const [form, setForm] = useState(null); // null = details, otherwise the edited values
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const permissionRef = useRef(null);
  const busy = saving || removing;
  const isSelf = String(getUserData()?.userId) === String(user.UserID);
  const permission = permissionOf(user.ViewOnly);

  const edit = (toPermission) => {
    setErrors({});
    setForm({ FullName: user.FullName || '', Email: user.Email || '', Phone: user.Phone || '', ViewOnly: !!user.ViewOnly, ...building });
    if (toPermission) requestAnimationFrame(() => {
      permissionRef.current?.scrollIntoView({ block: 'nearest' });
      permissionRef.current?.querySelector('input:checked')?.focus();
    });
  };

  // ESC: from editing back to the details, from the details out (an open confirmation swallows its own ESC)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || busy || document.querySelector('[data-ui-popover]')) return;
      if (form) setForm(null);
      else onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, form, onClose]);

  const field = (name) => ({
    name, value: form[name], error: errors[name], disabled: saving,
    onChange: (e) => { setForm({ ...form, [name]: e.target.value }); if (errors[name]) setErrors({ ...errors, [name]: '' }); },
  });

  const save = async (e) => {
    e.preventDefault();
    const found = validateUser(form);
    if (!form.address.trim()) found.address = 'שדה חובה';
    if (!form.addressNumber.trim()) found.addressNumber = 'שדה חובה';
    if (!form.city.trim()) found.city = 'שדה חובה';
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const next = { address: form.address.trim(), addressNumber: form.addressNumber.trim(), city: form.city.trim() };
    const addressChanged = Object.keys(next).some((key) => next[key] !== building[key]);
    if (addressChanged && !(await confirmAction({
      tone: 'primary',
      icon: 'location_on',
      title: 'שינוי כתובת הבניין',
      message: `הכתובת תשתנה ל"${formatAddress(next)}" עבור כל הבניין וכל המשתמשים והדיירים בו, ולא רק עבור ${form.FullName.trim()}.`,
      confirmLabel: 'שינוי הכתובת ושמירה',
    }))) return;

    setSaving(true);
    try {
      const saved = await updateUserManager({
        UserID: user.UserID,
        BuildingId: getUserData()?.buildingId,
        FullName: form.FullName.trim(),
        Email: form.Email.trim(),
        Phone: form.Phone.trim(),
        ViewOnly: form.ViewOnly,
        ...(addressChanged && { Address: next.address, AddressNumber: next.addressNumber, City: next.city }),
      });
      toast.success('השינויים נשמרו בהצלחה');
      setForm(null);
      if (addressChanged) {
        setBuilding(next);
        window.dispatchEvent(new CustomEvent('buildingAdded')); // Layout reloads the buildings: the new address in the header
      }
      onSaved({ ...user, FullName: saved.fullName, Email: saved.email, Phone: saved.phone, ViewOnly: saved.viewOnly });
    } catch (error) {
      toast.error('השינויים לא נשמרו', messageFromBody(error.message, 0, 'בדוק את החיבור לאינטרנט ונסה שוב.'));
    } finally {
      setSaving(false);
    }
  };

  if (form) {
    return (
      <Dialog
        sheet
        title="עריכת משתמש"
        subtitle={user.FullName}
        icon="edit"
        onClose={onClose}
        closeDisabled={busy}
        size="sm:max-w-lg"
        footer={(
          <div className={footerColumns}>
            <button type="button" className={btnOutline} disabled={saving} onClick={() => setForm(null)}>ביטול</button>
            <Button data-edit type="submit" form="edit-user-form" icon="check" loading={saving} loadingText="שומר...">שמירת שינויים</Button>
          </div>
        )}
      >
        <form id="edit-user-form" onSubmit={save} noValidate className="flex flex-col gap-gutter-lg">
          <TextField id="edit-name" label="שם מלא" type="text" autoComplete="off" {...field('FullName')} />
          <TextField id="edit-email" label='דוא"ל' type="email" dir="ltr" autoComplete="off" className="text-right" {...field('Email')} />
          <TextField id="edit-phone" label="טלפון" type="tel" dir="ltr" autoComplete="off" className="font-mono tabular-nums text-right" {...field('Phone')} />
          <div className="flex flex-col gap-gutter-xs">
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,9rem)] gap-gutter-sm">
              <TextField id="edit-street" label="רחוב" type="text" maxLength={200} autoComplete="off" {...field('address')} />
              <TextField id="edit-number" label="מספר" type="text" maxLength={10} autoComplete="off" {...field('addressNumber')} />
              <div className="col-span-2 sm:col-span-1"><TextField id="edit-city" label="עיר" type="text" maxLength={100} autoComplete="off" {...field('city')} /></div>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant">זו כתובת הבניין: שינוי שלה חל על כל מי שמשויך אליו.</span>
          </div>
          <div ref={permissionRef}>
            <PermissionPicker value={form.ViewOnly} onChange={(ViewOnly) => setForm({ ...form, ViewOnly })} disabled={saving || isSelf}
              note={isSelf && 'אי אפשר לשנות את ההרשאה של עצמך'} />
          </div>
        </form>
      </Dialog>
    );
  }

  return (
    <Dialog
      sheet
      title="פרטי משתמש"
      icon="person"
      onClose={onClose}
      closeDisabled={busy}
      size="sm:max-w-lg"
      actions={<Button data-edit variant="outline" icon="edit" className="!min-h-[36px]" disabled={busy} onClick={() => edit(false)}>עריכה</Button>}
      footer={(
        <div className={`${footerColumns} ${isSelf ? '!grid-cols-1' : 'sm:!justify-between'} [html[data-view-only]_&]:grid-cols-1`}>
          {!isSelf && <Button data-edit variant="dangerOutline" icon="person_remove" className="whitespace-nowrap" onClick={() => onRemove(user)} loading={removing} loadingText="מסיר...">{isResident(user) ? 'הסרת ההרשאה' : 'הסרה מהבניין'}</Button>}
          <button type="button" onClick={onClose} disabled={busy} className={btnOutline}>סגירה</button>
        </div>
      )}
    >
      <div className="flex flex-col divide-y divide-light-outline-variant/60">
        <Row icon="person" label="שם מלא"><span className={valueClass}>{user.FullName}</span></Row>
        <Row icon="mail" label='דוא"ל'><span className={valueClass}><bdi>{user.Email || 'לא צוין'}</bdi></span></Row>
        <Row icon="call" label="טלפון"><span className={`${valueClass} tabular-nums`}><bdi>{user.Phone || 'לא צוין'}</bdi></span></Row>
        <Row icon="location_on" label="כתובת הבניין"><span className={valueClass}>{formatAddress(building) || 'לא צוין'}</span></Row>
        <div className="flex items-center gap-gutter-sm">
          <div className="flex-1 min-w-0">
            <Row icon={permission.icon} label="סוג הרשאה">
              <span className="self-start my-[2px] px-gutter-sm py-[2px] rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md">{permission.label}</span>
              <span className="font-label text-label-sm text-light-on-surface-variant">{permission.text}</span>
            </Row>
          </div>
          {!isSelf && <button data-edit type="button" disabled={busy} onClick={() => edit(true)} className="shrink-0 min-h-[40px] px-gutter-sm rounded border-0 bg-transparent font-label text-label-md text-light-primary hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40">שינוי הרשאה</button>}
        </div>
      </div>
    </Dialog>
  );
};

export default UserDetailsDialog;
