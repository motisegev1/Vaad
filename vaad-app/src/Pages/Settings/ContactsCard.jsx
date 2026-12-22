// "אנשי קשר" card (פרטי בניין tab): the building's managers and vaad members, read from the tenants list.
// Roles are edited in the tenants / managers screens - this card only shows who to contact.
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import { getListUsers } from '../../Fetch/fetchUser';
import { SettingsCard } from './SettingsCard';

const roleOf = (u) => [u.IsManager === 'כן' && 'מנהל', u.IsVaad === 'כן' && 'חבר ועד'].filter(Boolean).join(' · ');

export default function ContactsCard({ buildingId }) {
  const navigate = useNavigate();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!buildingId) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    getListUsers(buildingId)
      .then((users) => {
        if (!active) return;
        const seen = new Set();
        const list = (Array.isArray(users) ? users : [])
          .filter((u) => u.IsManager === 'כן' || u.IsVaad === 'כן')
          .filter((u) => (seen.has(u.UserID) ? false : seen.add(u.UserID)));
        setContacts(list);
      })
      .catch(() => { if (active) setError('לא ניתן לטעון את אנשי הקשר'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [buildingId]);

  return (
    <SettingsCard
      icon="contacts"
      title="אנשי קשר"
      description="מנהלי הבניין וחברי הוועד"
      action={(
        <button type="button" className={btnOutline} onClick={() => navigate('/app/users')}>
          <Icon name="manage_accounts" />
          ניהול תפקידים
        </button>
      )}
    >
      {loading ? (
        <SkeletonLoader label="טוען אנשי קשר..." rows={2} bare />
      ) : error ? (
        <p className="text-body-md text-light-error">{error}</p>
      ) : contacts.length === 0 ? (
        <p className="text-body-md text-light-on-surface-variant">לא הוגדרו מנהלים או חברי ועד. ניתן להגדיר תפקיד במסך הדיירים, בעריכת דייר.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          {contacts.map((c) => (
            <li key={c.UserID} className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm">
              <span className="flex flex-col min-w-0">
                <span className="font-label text-label-lg text-light-on-surface truncate dark:text-dark-on-surface">{c.FullName}</span>
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {roleOf(c)}{c.ApartmentNumber ? ` · דירה ${c.ApartmentNumber}` : ''}
                </span>
              </span>
              <span className="flex items-center gap-gutter-md">
                {c.Phone && (
                  <a href={`tel:${c.Phone}`} dir="ltr" className="inline-flex items-center gap-gutter-xs font-mono text-mono-md text-light-primary tabular-nums hover:underline">
                    <Icon name="call" className="text-[16px]" />
                    {c.Phone}
                  </a>
                )}
                {c.Email && !c.Email.includes('@temp-vaad.com') && (
                  <a href={`mailto:${c.Email}`} dir="ltr" className="inline-flex items-center gap-gutter-xs text-body-md text-light-primary hover:underline">
                    <Icon name="mail" className="text-[16px]" />
                    {c.Email}
                  </a>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  );
}
