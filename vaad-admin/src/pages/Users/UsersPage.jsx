import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog, EmptyState, Icon, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, TableCard, table, clickableRow, TableEmptyRow,
  usePagination, PaginationFooter, useLazyList, LazyListFooter, ToolbarMenu, useColumnSearch,
} from '../../components/ui/TablePage';
import StatusPill from '../../components/StatusPill';
import { FormError } from '../../components/Field';
import { formatDate, fmtNumber, matches } from '../../lib/format';
import { loadUsers } from './users';

const COLUMNS = ['שם מלא', 'אימייל', 'טלפון', 'מספר דירה', 'בניין', 'עיר', 'תאריך הצטרפות'];
// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'name', label: 'שם מלא', value: (u) => u.fullName },
  { key: 'email', label: 'אימייל', value: (u) => u.email },
  { key: 'phone', label: 'טלפון', value: (u) => u.phone },
  { key: 'apartment', label: 'מספר דירה', value: (u) => u.apartmentNumber, exact: true },
  { key: 'building', label: 'בניין', value: (u) => u.buildingAddress },
  { key: 'city', label: 'עיר', value: (u) => u.buildingCity, type: 'chips' },
  { key: 'joined', label: 'תאריך הצטרפות', value: (u) => formatDate(u.createdDate) },
];
const dash = (v) => (v === null || v === undefined || v === '' ? '-' : v);
const userKey = (u, i) => (u.userID ? `user-${u.userID}` : `user-${i}-building-${u.buildingId || 'unknown'}`);

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setUsers(await loadUsers());
    } catch (err) {
      setError('שגיאה בטעינת רשימת המשתמשים: ' + (err.message || ''));
      setUsers([]);
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const searched = useMemo(
    () => users.filter((u) => matches(search, u.fullName, u.email, u.phone, u.buildingAddress)),
    [users, search]
  );
  const columnSearch = useColumnSearch(searched, SEARCH_COLUMNS);
  const filtered = columnSearch.rows;
  const pager = usePagination(filtered, { resetKeys: [search, columnSearch.key] });
  const lazy = useLazyList(filtered, { resetKeys: [search, columnSearch.key] });
  const emptyText = search || columnSearch.active ? 'לא נמצאו משתמשים התואמים את החיפוש' : 'אין משתמשים במערכת';
  const showSkeleton = loading && !loaded;

  return (
    <TablePage>
      <TableToolbar
        title="ניהול משתמשים"
        count={loaded ? filtered.length : undefined}
        search={{ value: search, onChange: setSearch, placeholder: 'חפש משתמש' }}
        columnSearch={columnSearch}
        actions={
          <ToolbarMenu
            busy={loading && loaded}
            groups={[[{ key: 'refresh', icon: 'refresh', label: 'רענון רשימה', onSelect: reload, disabled: loading }]]}
          />
        }
      />

      <FormError>{error}</FormError>

      <TableCard footer={!showSkeleton && <PaginationFooter {...pager} unit="משתמשים" desktopOnly />}>
        {showSkeleton ? (
          <SkeletonLoader label="טוען משתמשים מכל הבניינים..." variant="table" columns={7} rows={8} bare />
        ) : (
          <>
            {/* Desktop table */}
            <table className={`${table.table} hidden md:table`}>
              <thead className={table.thead}>
                <tr>{COLUMNS.map((h) => <th key={h} scope="col" className={table.th}>{h}</th>)}</tr>
              </thead>
              <tbody className={table.tbody}>
                {pager.pageItems.length === 0 ? (
                  <TableEmptyRow colSpan={COLUMNS.length}>{emptyText}</TableEmptyRow>
                ) : pager.pageItems.map((u, i) => (
                  <tr key={userKey(u, i)} {...clickableRow(() => setSelected(u), `פרטי משתמש ${u.fullName || u.email || ''}`)} className={table.tr}>
                    <td className={`${table.td} font-label text-label-lg`}>{dash(u.fullName)}</td>
                    <td className={`${table.td} text-light-on-surface-variant`} dir="ltr">{dash(u.email)}</td>
                    <td className={`${table.td} tabular-nums text-light-on-surface-variant`} dir="ltr">{dash(u.phone)}</td>
                    <td className={`${table.td} tabular-nums`}>{dash(u.apartmentNumber)}</td>
                    <td className={table.td}>{dash(u.buildingAddress)}</td>
                    <td className={`${table.td} text-light-on-surface-variant`}>{dash(u.buildingCity)}</td>
                    <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{formatDate(u.createdDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile cards, 50 at a time on scroll */}
            <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
              {lazy.visibleItems.length === 0 ? (
                <EmptyState icon="person_search" text={emptyText} />
              ) : (
                <>
                  {lazy.visibleItems.map((u, i) => (
                    <article
                      key={userKey(u, i)}
                      {...clickableRow(() => setSelected(u), `פרטי משתמש ${u.fullName || u.email || ''}`)}
                      className="flex flex-col gap-gutter-xs p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
                    >
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <span className="font-title text-title-md truncate">{dash(u.fullName)}</span>
                        {u.apartmentNumber != null && (
                          <StatusPill tone="neutral" icon="door_front">דירה {u.apartmentNumber}</StatusPill>
                        )}
                      </div>
                      <span className="text-light-on-surface-variant truncate text-right" dir="ltr">{dash(u.email)}</span>
                      <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm mt-gutter-xs border-t border-light-outline-variant text-light-on-surface-variant">
                        <span className="truncate">{u.buildingAddress}, {u.buildingCity}</span>
                        <span className="tabular-nums" dir="ltr">{dash(u.phone)}</span>
                      </div>
                    </article>
                  ))}
                  <LazyListFooter {...lazy} />
                </>
              )}
            </div>
          </>
        )}
      </TableCard>

      {selected && <UserDetailsDialog user={selected} onClose={() => setSelected(null)} />}
    </TablePage>
  );
}

/* ---------- read-only details ---------- */

const yes = (v) => v === 'כן';

function RoleBadges({ building }) {
  const roles = [
    yes(building.isManager) && <StatusPill key="m" tone="info">מנהל</StatusPill>,
    yes(building.isVaad) && <StatusPill key="v" tone="success">ועד</StatusPill>,
    yes(building.isTenant) && <StatusPill key="t" tone="neutral">דייר</StatusPill>,
  ].filter(Boolean);
  return roles.length ? <div className="flex flex-wrap gap-gutter-xs">{roles}</div> : null;
}

function InfoRow({ icon, label, children, ltr = false }) {
  return (
    <div className="flex items-center gap-gutter-sm min-w-0">
      <Icon name={icon} className="text-light-on-surface-variant" />
      <span className="font-label text-label-md text-light-on-surface-variant shrink-0">{label}</span>
      <span className="min-w-0 truncate tabular-nums" dir={ltr ? 'ltr' : undefined}>{children}</span>
    </div>
  );
}

function UserDetailsDialog({ user, onClose }) {
  const verified = user.isEmailVerified === true || user.isEmailVerified === 1;
  return (
    <Dialog
      title={user.fullName || 'פרטי משתמש'}
      subtitle={user.email}
      icon="person"
      size="sm:max-w-lg"
      onClose={onClose}
      footer={<button type="button" className={btnOutline} onClick={onClose}>סגירה</button>}
    >
      <div className="flex flex-col gap-gutter-lg">
        <section className="flex flex-col gap-gutter-sm">
          <InfoRow icon="mail" label="אימייל" ltr>{dash(user.email)}</InfoRow>
          <InfoRow icon="call" label="טלפון" ltr>{dash(user.phone)}</InfoRow>
          <InfoRow icon="event" label="תאריך הצטרפות">{formatDate(user.createdDate)}</InfoRow>
          {user.isEmailVerified !== undefined && (
            <div className="flex items-center gap-gutter-sm">
              <Icon name="verified" className="text-light-on-surface-variant" />
              <span className="font-label text-label-md text-light-on-surface-variant">אימות אימייל</span>
              {verified
                ? <StatusPill tone="success" icon="check_circle">מאומת</StatusPill>
                : <StatusPill tone="warning" icon="schedule">לא מאומת</StatusPill>}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-gutter-sm">
          <h4 className="font-title text-title-md">בניינים ({fmtNumber(user.totalBuildings ?? user.buildings.length)})</h4>
          {user.buildings.length === 0 ? (
            <p className="text-light-on-surface-variant">המשתמש אינו משויך לבניין</p>
          ) : (
            <ul className="flex flex-col divide-y divide-light-outline-variant rounded-md border border-light-outline-variant">
              {user.buildings.map((b, i) => (
                <li key={`${b.buildingId}-${i}`} className="flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm">
                  <div className="flex flex-col min-w-0">
                    {b.buildingId ? (
                      <Link to={`/buildings/${b.buildingId}`} className="font-label text-label-lg truncate text-light-primary hover:underline">
                        {b.buildingAddress || b.buildingName}
                      </Link>
                    ) : (
                      <span className="font-label text-label-lg truncate">{b.buildingAddress || b.buildingName}</span>
                    )}
                    <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">הצטרף: {formatDate(b.createdDate)}</span>
                  </div>
                  <RoleBadges building={b} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {user.apartments.length > 0 && (
          <section className="flex flex-col gap-gutter-sm">
            <h4 className="font-title text-title-md">דירות ({fmtNumber(user.totalApartments ?? user.apartments.length)})</h4>
            <ul className="flex flex-col divide-y divide-light-outline-variant rounded-md border border-light-outline-variant">
              {user.apartments.map((a, i) => (
                <li key={`${a.apartmentId}-${i}`} className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm">
                  <span className="font-label text-label-lg">דירה {dash(a.apartmentNumber)} · קומה {dash(a.floor)}</span>
                  <span className="text-light-on-surface-variant truncate">{a.buildingName}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Dialog>
  );
}
