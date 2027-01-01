import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { getListUsers } from '../../Fetch/fetchUser';
import { authenticatedFetchWithRefresh } from '../../utils/enhancedTokenManager';
import SimpleUserForm from './SimpleUserForm';
import UserDetailsDialog from './UserDetailsDialog';
import { isResident, permissionOf } from './UserFields';
import { Icon, EmptyState, Button, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import { TablePage, TableToolbar, TableCard, ScrollTable, table, clickableRow, usePagination, PaginationFooter, useLazyList, LazyListFooter, useColumnSearch } from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';
import { apiError, messageFromBody } from '../../utils/apiError';

const getRoleList = (user) => {
  const roles = [];
  if (user.IsManager === 'כן') roles.push('מנהל');
  if (user.IsVaad === 'כן') roles.push('חבר ועד');
  if (user.IsTenant === 'כן') roles.push('דייר');
  if (user.IsManager === 'כן' || user.IsVaad === 'כן') roles.push(permissionOf(user.ViewOnly).label);
  return roles;
};

// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'name', label: 'שם מלא', value: (u) => u.FullName },
  { key: 'email', label: 'דוא"ל', value: (u) => u.Email },
  { key: 'phone', label: 'טלפון', value: (u) => u.Phone },
  { key: 'apartment', label: 'דירה', value: (u) => (u.ApartmentNumber === 'לא צוין' ? '' : u.ApartmentNumber), exact: true },
  { key: 'roles', label: 'תפקיד והרשאה', value: getRoleList, type: 'chips' },
];

const RolePills = ({ user, small = false }) => {
  const roles = getRoleList(user);
  if (roles.length === 0) {
    return <span className="font-label text-label-sm text-light-on-surface-variant">לא מוגדר</span>;
  }
  return (
    <span className="inline-flex flex-wrap gap-[4px]">
      {roles.map(role => (
        <span key={role} className={`inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full bg-light-primary-soft text-light-on-primary-soft font-label ${small ? 'text-label-sm' : 'text-label-md'} whitespace-nowrap`}>
          {role === 'מנהל' && <Icon name="admin_panel_settings" className="text-[14px]" />}
          {role}
        </span>
      ))}
    </span>
  );
};

const Managers = () => {
  const [managers, setManagers] = useState([]);
  const [searchedManagers, setFilteredManagers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState(false);

  // User details modal state
  const [userDetailsModal, setUserDetailsModal] = useState({
    isOpen: false,
    user: null
  });

  // Statistics
  const totalManagers = managers.length;

  // Get building ID helper
  const getBuildingId = () => {
    const userData = JSON.parse(authStorage.getItem('user'));
    return userData?.buildingId;
  };

  // Load managers data
  useEffect(() => {
    loadManagers();
  }, []);

  // Add event listener for building changes
  useEffect(() => {
    const handleBuildingChange = () => {
      loadManagers();
    };

    window.addEventListener('buildingChanged', handleBuildingChange);
    window.addEventListener('userDataChanged', handleBuildingChange);

    return () => {
      window.removeEventListener('buildingChanged', handleBuildingChange);
      window.removeEventListener('userDataChanged', handleBuildingChange);
    };
  }, []);

  const loadManagers = async () => {
    try {
      setLoading(true);
      const userData = JSON.parse(authStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      if (!buildingId) {
        setManagers([]);
        return;
      }

      const data = await getListUsers(buildingId);

      // Managers who are not residents. Residents, also those with a manager permission, are in the residents screen
      const managersData = data.filter(user => {
        const isManager = user.isManager === 'כן' || user.IsManager === 'כן';
        const isVaad = user.isVaad === 'כן' || user.IsVaad === 'כן';
        const isTenant = user.isTenant === 'כן' || user.IsTenant === 'כן';
        return isManager && !isVaad && !isTenant;
      });

      const transformedData = managersData.map(user => ({
        UserID: user.userID || user.UserID,
        FullName: user.fullName || user.FullName,
        Email: user.email || user.Email,
        Phone: user.phone || user.Phone,
        PasswordHash: user.passwordHash || user.PasswordHash || '',
        IsVaad: user.isVaad || user.IsVaad || false,
        IsTenant: user.isTenant || user.IsTenant || false,
        IsManager: user.isManager || user.IsManager || false,
        ViewOnly: (user.viewOnly ?? user.ViewOnly) === true,
        RelationshipType: user.relationshipType || user.RelationshipType || 'בעלים',
        ApartmentNumber: user.apartmentNumber || user.ApartmentNumber || 'לא צוין',
        FloorNumber: user.floorNumber || user.FloorNumber || 'לא צוין',
        VaadMonthly: user.vaadMonthly || user.VaadMonthly || 0,
        ApartmentID: user.apartmentID || user.ApartmentID || null,
        BuildingId: user.buildingID || user.BuildingID || buildingId,
        City: user.city || user.City || 'תל אביב'
      }));

      setManagers(transformedData);
      setSearchTerm('');

    } catch (error) {
      setManagers([]);
      toast.error('שגיאה בטעינת המשתמשים', error.message);
    } finally {
      setLoading(false);
    }
  };

  // Filter managers
  useEffect(() => {
    let filtered = managers;

    if (searchTerm) {
      filtered = filtered.filter(manager => {
        const searchLower = searchTerm.toLowerCase();
        const apartmentNumber = manager.ApartmentNumber ?
          String(manager.ApartmentNumber).toLowerCase() : '';
        const floorNumber = manager.FloorNumber ?
          String(manager.FloorNumber).toLowerCase() : '';

        return (
          manager.FullName?.toLowerCase().includes(searchLower) ||
          manager.Email?.toLowerCase().includes(searchLower) ||
          manager.Phone?.includes(searchTerm) ||
          apartmentNumber.includes(searchLower) ||
          floorNumber.includes(searchLower)
        );
      });
    }

    setFilteredManagers(filtered);
  }, [searchTerm, managers]);

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
  };

  const columnSearch = useColumnSearch(searchedManagers, SEARCH_COLUMNS);
  const filteredManagers = columnSearch.rows;

  // Pagination
  const pager = usePagination(filteredManagers, { resetKeys: [searchTerm, managers, columnSearch.key] });
  const currentManagers = pager.pageItems;
  const lazy = useLazyList(filteredManagers, { resetKeys: [searchTerm, managers, columnSearch.key] });

  const handleAddManager = () => {
    setShowForm(true);
  };

  // Asks for confirmation in a dialog; the removal itself is removeUserFromBuilding.
  // A resident only loses the permission: removing him from the building would also take him off his apartment
  const handleRemoveManagerRole = async (user) => {
    const ok = await confirmAction(isResident(user) ? {
      title: 'הסרת הרשאה',
      message: `${user.FullName} לא יוכל עוד להיכנס לניהול הבניין, ויישאר דייר בדירה ${user.ApartmentNumber}.`,
      confirmLabel: 'הסר הרשאה',
    } : {
      title: 'הסרת משתמש מהבניין',
      message: `${user.FullName} יוסר מכל הדירות ומהבניין לחלוטין.`,
      confirmLabel: 'הסר מהבניין',
    });
    if (!ok) return;
    setRemoving(true);
    try {
      await removeUserFromBuilding(user);
    } finally {
      setRemoving(false);
      setUserDetailsModal({ isOpen: false, user: null });
    }
  };

  const removeUserFromBuilding = async (user) => {
    try {
      console.log('🚀 Calling RemoveUserFromBuilding API...');
      console.log('User:', user.UserID, 'Building:', getBuildingId());
      
      // Call the new API endpoint that completely removes the user from the building
      const response = await authenticatedFetchWithRefresh(`${process.env.REACT_APP_API_URL}/api/Users/${isResident(user) ? 'RemoveManagerRole' : 'RemoveUserFromBuilding'}`, {
        method: isResident(user) ? 'POST' : 'DELETE',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ 
          UserID: user.UserID, 
          BuildingID: getBuildingId() 
        })
      });

      console.log('📡 Response status:', response.status);
      console.log('📡 Response ok:', response.ok);

      if (response.ok) {
        const result = await response.json();
        console.log('✅ API Response:', result);
        toast.success(result.message || 'המשתמש הוסר מהבניין בהצלחה');
      await loadManagers();
      } else {
        throw await apiError(response, 'שגיאה בהסרת המשתמש');
      }
    } catch (error) {
      console.error('❌ Error removing user from building:', error);
      toast.error('שגיאה בהסרת המשתמש', messageFromBody(error.message, 0, 'בדוק את החיבור לאינטרנט ונסה שוב.'));
    }
  };

  // Handle row click to show user details
  const handleRowClick = (user) => {
    setUserDetailsModal({
      isOpen: true,
      user: user
    });
  };

  // The form already shows the success message (and a temporary password, if one was generated)
  const handleUserSaved = async () => {
    try {
      setShowForm(false);
      await loadManagers();
    } catch (error) {
      setShowForm(false);
      toast.info('המשתמש נשמר בהצלחה', 'יש בעיה ברענון הרשימה. אנא רענן את הדף.');
    }
  };

  const emptyText = searchTerm || columnSearch.active ? 'לא נמצאו מנהלים התואמים לחיפוש' : 'אין מנהלים בבניין זה';

  return (
    <>
      <TablePage>
        <TableToolbar
          title="משתמשים והרשאות"
          count={loading ? undefined : totalManagers}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש לפי שם, דוא״ל, טלפון או דירה...' }}
          columnSearch={columnSearch}
          actions={<Button data-edit icon="person_add" onClick={handleAddManager} aria-label="הוסף מנהל חדש">הוסף מנהל חדש</Button>}
        >
          {searchTerm && (
            <button type="button" className={`${btnOutline} text-light-on-surface-variant`} onClick={clearFilters} title="נקה מסננים" aria-label="נקה כל המסננים">
              <Icon name="filter_alt_off" />
              <span className="hidden sm:inline">נקה</span>
            </button>
          )}
        </TableToolbar>

        <TableCard footer={<PaginationFooter {...pager} unit="מנהלים" summary={loading ? null : 'משתמשים עם הרשאת ניהול בבניין'} desktopOnly />}>
          {loading ? (
            <>
              {/* Desktop: table skeleton inside the card */}
              <SkeletonLoader label="טוען מנהלים..." variant="table" columns={5} rows={Math.min(pager.pageSize, 10)} bare className="hidden md:flex" />
              {/* Mobile: manager cards skeleton */}
              <SkeletonLoader label="טוען מנהלים..." rows={4} bare className="md:hidden" />
            </>
          ) : (
            <>
              {/* Desktop table */}
              <ScrollTable className="hidden md:flex">
                <thead className={table.thead}>
                  <tr>
                    {['שם מלא', 'דוא"ל', 'טלפון', 'דירה', 'תפקיד והרשאה'].map(h => (
                      <th key={h} scope="col" className={table.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className={table.tbody}>
                  {currentManagers.length > 0 ? currentManagers.map((user, index) => (
                    <tr
                      key={`${user.UserID}-${user.Email}-${index}`}
                      {...clickableRow(() => handleRowClick(user), `פרטי ${user.FullName}`)}
                      className={table.tr}
                      title="לחץ לצפייה בפרטים"
                    >
                      <td className={`${table.td} font-label text-label-lg text-light-on-surface`}>{user.FullName}</td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface-variant`} dir="ltr" style={{ textAlign: 'right' }}>{user.Email}</td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap`} dir="ltr" style={{ textAlign: 'right' }}>{user.Phone}</td>
                      <td className={`${table.td} text-light-on-surface-variant whitespace-nowrap`}>
                        {user.ApartmentNumber && user.ApartmentNumber !== 'לא צוין' ? `דירה ${user.ApartmentNumber}` : '—'}
                      </td>
                      <td className={table.td}><RolePills user={user} /></td>
                    </tr>
                  )) : (
                    <tr><td colSpan="5"><EmptyState icon={searchTerm || columnSearch.active ? 'search_off' : 'admin_panel_settings'} text={emptyText} /></td></tr>
                  )}
                </tbody>
              </ScrollTable>

              {/* Mobile cards */}
              <div className="md:hidden w-full overflow-x-hidden flex flex-col gap-gutter-sm p-gutter-sm">
                {lazy.visibleItems.length > 0 ? lazy.visibleItems.map((user, index) => (
                  <article
                    key={`${user.UserID}-${user.Email}-${index}`}
                    {...clickableRow(() => handleRowClick(user), `פרטי ${user.FullName}`)}
                    className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-label text-label-lg text-light-on-surface truncate">{user.FullName}</span>
                      <RolePills user={user} small />
                    </div>
                    <span className="font-mono text-label-sm text-light-on-surface-variant truncate" dir="ltr" style={{ textAlign: 'right' }}>{user.Email}</span>
                    <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/60">
                      <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{user.Phone}</span>
                      <Icon name="chevron_left" className="text-light-on-surface-variant" />
                    </div>
                  </article>
                )) : (
                  <EmptyState icon={searchTerm || columnSearch.active ? 'search_off' : 'admin_panel_settings'} text={emptyText} />
                )}
                <LazyListFooter {...lazy} />
              </div>
            </>
          )}
        </TableCard>
      </TablePage>

      {/* Add form (modal) */}
      {showForm && (
        <SimpleUserForm
          onSave={handleUserSaved}
          onCancel={() => setShowForm(false)}
          forceManager={true}
        />
      )}

      {/* User card: details, edit, and removal from the building */}
      {userDetailsModal.isOpen && userDetailsModal.user && (
        <UserDetailsDialog
          user={userDetailsModal.user}
          onClose={() => { if (!removing) setUserDetailsModal({ isOpen: false, user: null }); }}
          onSaved={(user) => { setUserDetailsModal({ isOpen: true, user }); loadManagers(); }}
          onRemove={handleRemoveManagerRole}
          removing={removing}
        />
      )}
    </>
  );
};

export default Managers;
