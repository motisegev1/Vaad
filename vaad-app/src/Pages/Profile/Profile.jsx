// Pages/Profile/Profile.jsx - #/app/profile ("מידע אישי")
// Identity hero card (monogram or photo, name, role, building, join date, edit / save / cancel), then two balanced
// columns: "פרטים אישיים ויצירת קשר" (editable) and "שיוך לבניין וחשבון" (read only; 2x2 grid on mobile).
// Roles are shown only: they are changed by the building's managers / vaad (users screen), and the server ignores
// role fields when a user updates himself.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Icon, SkeletonLoader, inputBase } from '../../components/ui/kit';
import { toast } from '../../components/ui/feedback';
import { getCurrentProfile, getUserBuildings, updateUserProfile } from '../../Fetch/fetchUser';
import { deleteProfilePicture, getProfilePictureAsBlob, uploadProfilePicture } from '../../Fetch/fetchUploadImage';
import { enhancedTokenManager } from '../../utils/enhancedTokenManager';
import { isValidEmail, isValidPhone } from '../../utils/formValidation';
import { messageFromBody } from '../../utils/apiError';

const YES = (v) => v === 'כן' || v === true || v === 'true';
const PLACEHOLDER_PHONE = '000-0000000';

const formatDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d.getFullYear() <= 1970 ? '' : d.toLocaleDateString('he-IL');
};

// "נועה לוי" → "נל"; one word → first two letters
const initialsOf = (name) => {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[words.length - 1][0]}`;
};

const rolesOf = (b, local) => {
  const src = b || {};
  const roles = [];
  if (YES(src.isManager ?? src.IsManager)) roles.push('מנהל');
  if (YES(src.isVaad ?? src.IsVaad)) roles.push('חבר ועד');
  if (YES(src.isTenant ?? src.IsTenant)) roles.push('דייר');
  if (!roles.length && local) {
    if (YES(local.isManager ?? local.ismanager ?? local.userRoles?.isManager)) roles.push('מנהל');
    if (YES(local.isVaad ?? local.isvaad ?? local.userRoles?.isVaad)) roles.push('חבר ועד');
  }
  return roles.length ? roles : ['דייר'];
};

// "הרצל 12, תל אביב" → { address: 'הרצל 12', city: 'תל אביב' }
const splitAddress = (full) => {
  const s = (full || '').trim();
  const i = s.lastIndexOf(',');
  return i < 0 ? { address: s, city: '' } : { address: s.slice(0, i).trim(), city: s.slice(i + 1).trim() };
};

function Card({ title, icon, aside, children, className = '' }) {
  return (
    <section className={`min-w-0 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low dark:border-dark-outline-variant ${className}`}>
      <header className="flex items-center justify-between gap-gutter-sm px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span className="w-9 h-9 shrink-0 rounded-md flex items-center justify-center bg-light-primary-soft text-light-on-primary-soft">
            <Icon name={icon} className="text-[20px]" />
          </span>
          <h2 className="font-title text-title-lg truncate">{title}</h2>
        </div>
        {aside}
      </header>
      <div className="p-gutter-lg">{children}</div>
    </section>
  );
}

function Field({ id, label, icon, editing, value, error, children, className = '' }) {
  return (
    <div className={`flex flex-col gap-gutter-xs min-w-0 ${className}`}>
      <label htmlFor={editing ? id : undefined} className="inline-flex items-center gap-1 font-label text-label-md text-light-on-surface-variant">
        <Icon name={icon} className="text-[16px]" />
        {label}
      </label>
      {editing ? children : (
        <span className="min-h-[44px] flex items-center px-gutter-md rounded-md bg-light-surface-container-low font-label text-label-lg break-all" dir="auto">
          {value || <span className="text-light-on-surface-variant font-normal">לא הוגדר</span>}
        </span>
      )}
      {editing && error && <span id={`${id}-error`} className="font-label text-label-md text-light-error">{error}</span>}
    </div>
  );
}

function Info({ label, icon, children }) {
  return (
    <div className="flex flex-col gap-1 min-w-0 p-gutter-sm lg:p-0 rounded-md bg-light-surface-container-low lg:bg-transparent">
      <dt className="inline-flex items-center gap-1 font-label text-label-md text-light-on-surface-variant">
        <Icon name={icon} className="text-[16px]" />
        {label}
      </dt>
      <dd className="font-label text-label-lg break-words">{children || '-'}</dd>
    </div>
  );
}

export default function Profile({ userData }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ fullName: '', phone: '', email: '' });
  const [errors, setErrors] = useState({});
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef(null);
  const nameRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const local = enhancedTokenManager.getUserData() || {};
      const email = userData?.email || local.email;
      let api = {};
      if (email) {
        try { api = (await getCurrentProfile({ email })) || {}; } catch { /* local data only */ }
      }

      let building = null;
      if (local.userId) {
        try {
          const list = await getUserBuildings(local.userId);
          if (Array.isArray(list) && list.length) {
            building = list.find((b) => (b.buildingId ?? b.buildingID) === local.buildingId) || list[0];
          }
        } catch { /* fallback below */ }
      }
      const fromList = splitAddress(building?.address);
      const info = local.selectedBuildingInfo || {};

      const next = {
        userId: api.userID ?? api.UserID ?? local.userId ?? '',
        fullName: api.fullName ?? api.FullName ?? local.name ?? local.fullName ?? '',
        email: api.email ?? api.Email ?? local.email ?? '',
        phone: api.phone ?? api.Phone ?? local.phone ?? '',
        address: fromList.address || [info.address, info.addressNumber].filter(Boolean).join(' '),
        city: fromList.city || info.city || '',
        roles: rolesOf(building, local),
        joinDate: building?.createdDate || '',
        profileImagePath: api.profileImagePath ?? api.ProfileImagePath ?? local.profileImagePath ?? '',
        profilePicture: api.profilePicture ?? api.ProfilePicture ?? local.profilePicture ?? '',
      };
      if (next.phone === PLACEHOLDER_PHONE) next.phone = '';
      setProfile(next);
      setForm({ fullName: next.fullName, phone: next.phone, email: next.email });

      if (next.profileImagePath) {
        try { setPhoto(await getProfilePictureAsBlob(next.profileImagePath)); } catch { setPhoto(next.profilePicture || null); }
      } else {
        setPhoto(next.profilePicture || null);
      }
    } catch {
      setLoadError('לא הצלחנו לטעון את פרטי הפרופיל');
    } finally {
      setLoading(false);
    }
  }, [userData?.email]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (editing) nameRef.current?.focus();
  }, [editing]);

  useEffect(() => {
    if (!savedBanner) return undefined;
    const t = setTimeout(() => setSavedBanner(false), 6000);
    return () => clearTimeout(t);
  }, [savedBanner]);

  const startEdit = () => {
    setSavedBanner(false);
    setErrors({});
    setEditing(true);
  };

  const cancel = () => {
    setForm({ fullName: profile.fullName, phone: profile.phone, email: profile.email });
    setErrors({});
    setEditing(false);
  };

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };

  const save = async (e) => {
    e?.preventDefault();
    const found = {};
    if (form.fullName.trim().length < 2) found.fullName = 'יש להזין שם מלא';
    if (form.email.trim() && !isValidEmail(form.email)) found.email = 'כתובת האימייל אינה תקינה';
    // An old phone in another format does not block saving the other fields
    if (form.phone.trim() && form.phone !== profile.phone && !isValidPhone(form.phone)) found.phone = 'מספר הטלפון אינו תקין (9-10 ספרות)';
    if (!form.email.trim() && !form.phone.trim()) found.email = 'נדרש לפחות אמצעי קשר אחד - אימייל או טלפון';
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      // No BuildingID and no roles: the server updates only the user's own details
      await updateUserProfile({
        UserID: profile.userId,
        FullName: form.fullName.trim(),
        Email: form.email.trim(),
        Phone: form.phone.trim(),
        _users: [],
      });
      const next = { ...profile, fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone.trim() };
      setProfile(next);
      setEditing(false);
      setSavedBanner(true);

      const local = enhancedTokenManager.getUserData();
      if (local) {
        enhancedTokenManager.setUserData({ ...local, name: next.fullName, fullName: next.fullName, email: next.email, phone: next.phone });
        window.dispatchEvent(new CustomEvent('userDataChanged', { detail: { fromProfile: true } }));
      }
    } catch (err) {
      toast.error('השמירה נכשלה', messageFromBody(err.message, 0, 'בדוק את החיבור לאינטרנט ונסה שוב.'));
    } finally {
      setSaving(false);
    }
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpe?g|png|gif|webp)$/.test(file.type)) {
      toast.error('סוג קובץ לא נתמך', 'אפשר להעלות JPG, PNG, GIF או WEBP');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('הקובץ גדול מדי', 'גודל מקסימלי: 5MB');
      return;
    }
    const local = enhancedTokenManager.getUserData() || {};
    if (local.buildingId == null || !(local.userId || profile.userId)) {
      toast.error('לא נמצא בניין או משתמש', 'אנא התחברו מחדש');
      return;
    }
    setPhotoBusy(true);
    try {
      const res = await uploadProfilePicture(file, local.buildingId, local.userId || profile.userId);
      if (!res?.success) throw new Error(res?.message || 'ההעלאה נכשלה');
      const path = res.data?.filePath || '';
      setPhoto(URL.createObjectURL(file));
      setProfile((p) => ({ ...p, profileImagePath: path }));
      enhancedTokenManager.setUserData({ ...local, profileImagePath: path });
      window.dispatchEvent(new CustomEvent('profilePictureUpdated', { detail: { profilePictureUpdated: true, newImagePath: path } }));
      toast.success('תמונת הפרופיל עודכנה');
    } catch (err) {
      toast.error('העלאת התמונה נכשלה', err.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    try {
      const local = enhancedTokenManager.getUserData() || {};
      if (profile.profileImagePath) await deleteProfilePicture(profile.profileImagePath, local.userId || profile.userId);
      setPhoto(null);
      setProfile((p) => ({ ...p, profileImagePath: '', profilePicture: '' }));
      enhancedTokenManager.setUserData({ ...local, profileImagePath: '', profilePicture: '' });
      window.dispatchEvent(new CustomEvent('profilePictureUpdated', { detail: { profilePictureUpdated: true, removed: true } }));
      toast.success('תמונת הפרופיל הוסרה');
    } catch (err) {
      toast.error('הסרת התמונה נכשלה', err.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const shell = (children) => (
    <div className="tw flex flex-col gap-gutter-md sm:gap-gutter-lg font-body text-light-on-surface dark:text-dark-on-surface" dir="rtl">
      {children}
    </div>
  );

  if (loading) return shell(<SkeletonLoader label="טוען פרטי פרופיל..." summary rows={4} />);
  if (loadError || !profile) {
    return shell(
      <div className="flex flex-col items-center gap-gutter-md py-gutter-xl text-center">
        <Icon name="error" className="text-[40px] text-light-error" />
        <p className="font-label text-label-lg">{loadError || 'לא נמצאו פרטי פרופיל'}</p>
        <Button variant="outline" icon="refresh" onClick={load}>נסו שוב</Button>
      </div>
    );
  }

  const roleText = profile.roles.join(', ');
  const location = [profile.address, profile.city].filter(Boolean).join(', ');
  const joined = formatDate(profile.joinDate);

  const editActions = (
    <>
      <Button icon="save" type="submit" form="profile-form" loading={saving} loadingText="שומר..." className="flex-1 sm:flex-none">שמור שינויים</Button>
      <Button variant="outline" icon="close" onClick={cancel} disabled={saving} className="flex-1 sm:flex-none">ביטול</Button>
    </>
  );

  return shell(
    <>
      {/* Page header: one compact row on mobile, title + subtitle on larger screens */}
      <header className="flex items-center justify-between gap-gutter-sm">
        <div className="flex flex-col min-w-0">
          <h1 className="flex items-center gap-gutter-sm font-headline text-title-lg sm:text-headline-md">
            <Icon name="badge" className="text-[24px] sm:text-[26px] text-light-primary" />
            מידע אישי
          </h1>
          <p className="hidden sm:block font-body text-body-md text-light-on-surface-variant">הפרטים שלך ושיוך החשבון לבניין</p>
        </div>
        {!editing && (
          <Button variant="outline" icon="edit" onClick={startEdit} className="sm:hidden h-9 px-3">עריכה</Button>
        )}
      </header>

      {savedBanner && (
        <div role="status" className="flex items-center justify-between gap-gutter-sm p-gutter-md rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800">
          <span className="inline-flex items-center gap-gutter-xs font-label text-label-lg">
            <Icon name="check_circle" className="text-[20px]" />
            פרטי הפרופיל עודכנו ונשמרו בהצלחה
          </span>
          <button type="button" onClick={() => setSavedBanner(false)} aria-label="סגירת ההודעה" className="p-1 rounded-full hover:bg-emerald-100">
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>
      )}

      {/* Identity hero */}
      <section aria-label="כרטיס זהות" className="relative overflow-hidden rounded-xl border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-16 sm:h-20 bg-gradient-to-l from-light-primary-soft to-transparent" />
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-gutter-md p-gutter-md sm:p-gutter-lg">
          <div className="flex items-center gap-gutter-md min-w-0 flex-1">
            <div className="relative shrink-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden flex items-center justify-center bg-light-primary-soft border-2 border-light-primary/40 text-light-primary font-headline text-[24px] sm:text-[28px]">
                {photo ? (
                  <img src={photo} alt="תמונת פרופיל" className="w-full h-full object-cover" onError={() => setPhoto(null)} />
                ) : (
                  <span aria-hidden="true">{initialsOf(profile.fullName)}</span>
                )}
              </div>
              {editing && (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={photoBusy}
                  aria-label="החלפת תמונת פרופיל"
                  className="absolute -bottom-1 -left-1 w-8 h-8 rounded-full flex items-center justify-center bg-light-primary text-white shadow border-2 border-white disabled:opacity-60"
                >
                  <Icon name={photoBusy ? 'progress_activity' : 'photo_camera'} className={`text-[16px] ${photoBusy ? 'animate-spin' : ''}`} />
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <span className="font-headline text-title-lg sm:text-headline-md truncate">{profile.fullName || 'משתמש'}</span>
              <div className="flex flex-wrap items-center gap-x-gutter-sm gap-y-1">
                <span className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md">
                  <Icon name="verified_user" className="text-[14px]" />
                  {roleText}
                </span>
                {location && (
                  <span className="inline-flex items-center gap-1 font-label text-label-md text-light-on-surface-variant min-w-0">
                    <Icon name="location_on" className="text-[16px]" />
                    <span className="truncate">{location}</span>
                  </span>
                )}
              </div>
              {joined && (
                <span className="hidden sm:inline-flex items-center gap-1 font-label text-label-md text-light-on-surface-variant">
                  <Icon name="event" className="text-[16px]" />
                  הצטרפות: {joined}
                </span>
              )}
              {editing && photo && (
                <button type="button" onClick={removePhoto} disabled={photoBusy} className="self-start font-label text-label-md text-light-error hover:underline disabled:opacity-60">
                  הסרת תמונה
                </button>
              )}
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-gutter-sm shrink-0 self-start">
            {editing ? editActions : <Button icon="edit" onClick={startEdit}>עריכת פרטים</Button>}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-gutter-md sm:gap-gutter-lg items-start">
        <Card
          title="פרטים אישיים ויצירת קשר"
          icon="contact_page"
          aside={
            <span className={`shrink-0 inline-flex items-center gap-1 h-6 px-2.5 rounded-full font-label text-label-sm ${
              editing ? 'bg-amber-50 text-amber-800 border border-amber-300' : 'bg-light-surface-container-low text-light-on-surface-variant'
            }`}>
              <Icon name={editing ? 'edit' : 'visibility'} className="text-[14px]" />
              {editing ? 'מצב עריכה' : 'מצב צפייה'}
            </span>
          }
        >
          <form id="profile-form" onSubmit={save} noValidate className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <Field id="pf-name" label="שם מלא" icon="person" editing={editing} value={profile.fullName} error={errors.fullName}>
                <input
                  ref={nameRef} id="pf-name" type="text" autoComplete="name" value={form.fullName} onChange={set('fullName')} disabled={saving} required
                  aria-invalid={!!errors.fullName} aria-describedby={errors.fullName ? 'pf-name-error' : undefined}
                  className={`${inputBase} ${errors.fullName ? 'border-light-error' : ''}`}
                />
              </Field>
              <Field id="pf-phone" label="טלפון" icon="call" editing={editing} value={profile.phone} error={errors.phone}>
                <input
                  id="pf-phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={form.phone} onChange={set('phone')} disabled={saving}
                  aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'pf-phone-error' : undefined}
                  className={`${inputBase} text-right tabular-nums ${errors.phone ? 'border-light-error' : ''}`}
                />
              </Field>
              <Field id="pf-email" label="כתובת אימייל" icon="mail" editing={editing} value={profile.email} error={errors.email} className="sm:col-span-2">
                <input
                  id="pf-email" type="email" inputMode="email" autoComplete="email" dir="ltr" value={form.email} onChange={set('email')} disabled={saving}
                  aria-invalid={!!errors.email} aria-describedby={errors.email ? 'pf-email-error' : undefined}
                  className={`${inputBase} text-right ${errors.email ? 'border-light-error' : ''}`}
                />
              </Field>
            </div>
            {editing && (
              <>
                <p className="flex items-start gap-gutter-xs font-label text-label-md text-light-on-surface-variant">
                  <Icon name="info" className="text-[16px] shrink-0" />
                  כתובת האימייל משמשת גם לכניסה למערכת.
                </p>
                <div className="flex sm:hidden gap-gutter-sm">{editActions}</div>
                <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
              </>
            )}
          </form>
        </Card>

        <Card title="שיוך לבניין וחשבון" icon="apartment">
          <dl className="grid grid-cols-2 lg:grid-cols-1 gap-gutter-sm lg:gap-gutter-md">
            <Info label="כתובת הבניין" icon="home">{profile.address}</Info>
            <Info label="עיר" icon="location_city">{profile.city}</Info>
            <Info label="תפקיד במערכת" icon="verified_user">{roleText}</Info>
            <Info label="תאריך הצטרפות" icon="event">{joined}</Info>
          </dl>
          <p className="mt-gutter-md flex items-start gap-gutter-xs font-label text-label-sm text-light-on-surface-variant">
            <Icon name="lock" className="text-[14px] shrink-0" />
            התפקיד והשיוך לבניין מתעדכנים על ידי מנהלי הבניין.
          </p>
        </Card>
      </div>
    </>
  );
}
