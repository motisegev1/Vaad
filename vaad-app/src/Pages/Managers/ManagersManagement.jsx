import React, { useState, useEffect } from 'react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { getListUsers } from '../../Fetch/fetchUser';
import { authenticatedFetchWithRefresh } from '../../utils/enhancedTokenManager';
import SimpleUserForm from './SimpleUserForm';
import { Icon, Dialog, KpiCard, EmptyState, Spinner, btnPrimary, btnOutline, btnDanger, iconButton, inputBase } from '../../components/ui/kit';

const getRoleList = (user) => {
  const roles = [];
  if (user.IsManager === 'כן') roles.push('מנהל');
  if (user.IsVaad === 'כן') roles.push('חבר ועד');
  if (user.IsTenant === 'כן') roles.push('דייר');
  return roles;
};

const RolePills = ({ user, small = false }) => {
  const roles = getRoleList(user);
  if (roles.length === 0) {
    return <span className="font-label text-label-sm text-light-on-surface-variant">לא מוגדר</span>;
  }
  return (
    <span className="inline-flex flex-wrap gap-[4px]">
      {roles.map(role => (
        <span key={role} className={`inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full bg-light-surface-container text-light-primary font-label ${small ? 'text-label-sm' : 'text-label-md'} whitespace-nowrap`}>
          {role === 'מנהל' && <Icon name="admin_panel_settings" className="text-[14px]" />}
          {role}
        </span>
      ))}
    </span>
  );
};

const DetailRow = ({ icon, label, value, mono = false, dir }) => (
  <div className="flex items-center gap-gutter-md py-gutter-sm">
    <span className="w-8 h-8 rounded bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center shrink-0">
      <Icon name={icon} />
    </span>
    <div className="flex flex-col min-w-0">
      <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
      <span className={`${mono ? 'font-mono text-mono-md tabular-nums' : 'font-label text-label-lg'} text-light-on-surface break-words`} dir={dir} style={dir === 'ltr' ? { textAlign: 'right' } : undefined}>{value}</span>
    </div>
  </div>
);

const DetailSection = ({ title, children }) => (
  <section className="flex flex-col">
    <h3 className="font-label text-label-md text-light-on-surface-variant pb-gutter-xs border-b border-light-outline-variant">{title}</h3>
    <div className="flex flex-col divide-y divide-light-outline-variant/60">{children}</div>
  </section>
);

// User details (read-only)
const UserDetailsModal = ({ isOpen, onClose, user, onRemove }) => {
  if (!isOpen || !user) return null;

  return (
    <Dialog
      title={user.FullName}
      subtitle={getRoleList(user).join(' • ') || 'לא מוגדר'}
      icon="person"
      onClose={onClose}
      size="sm:max-w-lg"
      footer={(
        <>
          <button type="button" onClick={() => { onClose(); onRemove(user); }} className={`${btnOutline} !text-light-error flex-1 sm:flex-none`}>
            <Icon name="person_remove" />
            הסרה מהבניין
          </button>
          <button type="button" onClick={onClose} className={`${btnPrimary} flex-1 sm:flex-none`}>סגור</button>
        </>
      )}
    >
      <div className="flex flex-col gap-gutter-lg">
        <DetailSection title="פרטי התקשרות">
          <DetailRow icon="mail" label='דוא"ל' value={user.Email || 'לא צוין'} dir={user.Email ? 'ltr' : undefined} />
          <DetailRow icon="call" label="טלפון" value={user.Phone || 'לא צוין'} mono={!!user.Phone} dir={user.Phone ? 'ltr' : undefined} />
        </DetailSection>
        <DetailSection title="פרטי הדירה">
          <DetailRow icon="door_front" label="מספר דירה" value={user.ApartmentNumber || 'לא צוין'} />
          <DetailRow icon="stairs" label="קומה" value={user.FloorNumber || 'לא צוין'} />
          <DetailRow icon="payments" label="סכום חודשי" value={`₪${user.VaadMonthly || 0}`} mono dir="ltr" />
        </DetailSection>
        <DetailSection title="מידע מערכת">
          <DetailRow icon="badge" label="מזהה משתמש" value={user.UserID || 'לא צוין'} mono />
          <DetailRow icon="home" label="מזהה דירה" value={user.ApartmentID || 'לא צוין'} mono />
          <DetailRow icon="location_city" label="עיר" value={user.City || 'לא צוין'} />
        </DetailSection>
      </div>
    </Dialog>
  );
};

const Managers = () => {
  const [managers, setManagers] = useState([]);
  const [filteredManagers, setFilteredManagers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [managersPerPage, setManagersPerPage] = useState(10);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [removeTarget, setRemoveTarget] = useState(null);

  // User details modal state
  const [userDetailsModal, setUserDetailsModal] = useState({
    isOpen: false,
    user: null
  });

  // ESC closes the confirm / details dialogs (the add form handles its own ESC)
  useEffect(() => {
    if (!removeTarget && !userDetailsModal.isOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || document.querySelector('[data-ui-popover]')) return;
      if (removeTarget) setRemoveTarget(null);
      else setUserDetailsModal({ isOpen: false, user: null });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [removeTarget, userDetailsModal.isOpen]);

  // Statistics
  const totalManagers = managers.length;

  // Get building ID helper
  const getBuildingId = () => {
    const userData = JSON.parse(localStorage.getItem('user'));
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
      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      if (!buildingId) {
        setManagers([]);
        return;
      }

      const data = await getListUsers(buildingId);

      // Filter ONLY managers (IsManager = כן) - exclude users who also have isVaad or isTenant roles
      const managersData = data.filter(user => {
        const isManager = user.isManager === 'כן' || user.IsManager === 'כן';
        const isVaad = user.isVaad === 'כן' || user.IsVaad === 'כן';
        const isTenant = user.isTenant === 'כן' || user.IsTenant === 'כן';
        
        // Only show users who are ONLY managers (no other roles)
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
        RelationshipType: user.relationshipType || user.RelationshipType || 'שוכר',
        ApartmentNumber: user.apartmentNumber || user.ApartmentNumber || 'לא צוין',
        FloorNumber: user.floorNumber || user.FloorNumber || 'לא צוין',
        VaadMonthly: user.vaadMonthly || user.VaadMonthly || 0,
        ApartmentID: user.apartmentID || user.ApartmentID || null,
        BuildingId: user.buildingID || user.BuildingID || buildingId,
        City: user.city || user.City || 'תל אביב'
      }));

      setManagers(transformedData);
      setSearchTerm('');
      setCurrentPage(1);

    } catch (error) {
      setManagers([]);
      alert('שגיאה בטעינת המשתמשים: ' + error.message);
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
    setCurrentPage(1);
  }, [searchTerm, managers]);

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
  };

  // Pagination
  const indexOfLastManager = currentPage * managersPerPage;
  const indexOfFirstManager = indexOfLastManager - managersPerPage;
  const currentManagers = filteredManagers.slice(indexOfFirstManager, indexOfLastManager);
  const totalPages = Math.ceil(filteredManagers.length / managersPerPage);

  const paginate = (pageNumber) => {
    if (pageNumber > 0 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
    }
  };

  const handleAddManager = () => {
    setEditingUser(null);
    setShowForm(true);
  };

  // Asks for confirmation in a dialog; the removal itself is removeUserFromBuilding
  const handleRemoveManagerRole = (user) => setRemoveTarget(user);

  const removeUserFromBuilding = async (user) => {
    try {
      console.log('🚀 Calling RemoveUserFromBuilding API...');
      console.log('User:', user.UserID, 'Building:', getBuildingId());
      
      // Call the new API endpoint that completely removes the user from the building
      const response = await authenticatedFetchWithRefresh(`${process.env.REACT_APP_API_URL}/api/Users/RemoveUserFromBuilding`, {
        method: 'DELETE',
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
        alert(result.message || 'המשתמש הוסר מהבניין בהצלחה');
        await loadManagers();
      } else {
        const errorData = await response.json();
        console.error('❌ API Error:', errorData);
        throw new Error(errorData.message || 'שגיאה בהסרת המשתמש');
      }
    } catch (error) {
      console.error('❌ Error removing user from building:', error);
      alert(`שגיאה: ${error.message}`);
    }
  };

  // Handle row click to show user details
  const handleRowClick = (user) => {
    setUserDetailsModal({
      isOpen: true,
      user: user
    });
  };

  const handleUserSaved = async (savedUser) => {
    try {
      const action = editingUser ? 'עודכן' : 'נוצר';
      setShowForm(false);
      setEditingUser(null);
      await loadManagers();
      alert(`משתמש ${action} בהצלחה`);
    } catch (error) {
      setShowForm(false);
      setEditingUser(null);
      alert('המשתמש נשמר בהצלחה, אך יש בעיה ברענון הרשימה. אנא רענן את הדף.');
    }
  };

  const emptyText = searchTerm ? 'לא נמצאו מנהלים התואמים לחיפוש' : 'אין מנהלים בבניין זה';

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">משתמשים והרשאות</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">משתמשים עם הרשאת ניהול לבניין (חברת ניהול)</p>
        </div>
        <button type="button" className={btnPrimary} onClick={handleAddManager} aria-label="הוסף מנהל חדש">
          <Icon name="person_add" />
          הוסף מנהל חדש
        </button>
      </div>

      <section aria-label="סיכום" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-lg">
        <KpiCard label='סה"כ מנהלים' value={totalManagers} icon="admin_panel_settings" tone="primary" sub="משתמשים עם הרשאת מנהל בלבד" />
      </section>

      {/* Users */}
      <section className="flex flex-col gap-gutter-md md:gap-0 md:rounded-md md:bg-light-surface-container-lowest md:border md:border-light-outline-variant md:overflow-hidden">
        <div className="md:p-gutter-lg md:border-b md:border-light-outline-variant flex items-center gap-gutter-sm">
          <div className="relative flex-1 md:max-w-md">
            <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="חיפוש לפי שם, דוא״ל, טלפון או דירה..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="חיפוש מנהלים"
              className={`${inputBase} pr-10`}
            />
          </div>
          {searchTerm && (
            <button type="button" className={`${btnOutline} text-light-on-surface-variant`} onClick={clearFilters} title="נקה מסננים" aria-label="נקה כל המסננים">
              <Icon name="filter_alt_off" />
              <span className="hidden sm:inline">נקה</span>
            </button>
          )}
        </div>

        {loading ? (
          <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-gutter-md py-section text-light-on-surface-variant max-md:rounded-md max-md:border max-md:border-light-outline-variant max-md:bg-light-surface-container-lowest">
            <Spinner />
            <p className="font-label text-label-lg">טוען מנהלים...</p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    {['שם מלא', 'דוא"ל', 'טלפון', 'דירה', 'תפקיד והרשאה', 'פעולות'].map(h => (
                      <th key={h} scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {currentManagers.length > 0 ? currentManagers.map((user, index) => (
                    <tr
                      key={`${user.UserID}-${user.Email}-${index}`}
                      onClick={() => handleRowClick(user)}
                      className="cursor-pointer hover:bg-light-surface-container-low/60 transition-colors duration-state-change"
                      title="לחץ לצפייה בפרטים"
                    >
                      <td className="px-gutter-lg py-gutter-md font-label text-label-lg text-light-on-surface">{user.FullName}</td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant" dir="ltr" style={{ textAlign: 'right' }}>{user.Email}</td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap" dir="ltr" style={{ textAlign: 'right' }}>{user.Phone}</td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant whitespace-nowrap">
                        {user.ApartmentNumber && user.ApartmentNumber !== 'לא צוין' ? `דירה ${user.ApartmentNumber}` : '—'}
                      </td>
                      <td className="px-gutter-lg py-gutter-md"><RolePills user={user} /></td>
                      <td className="px-gutter-lg py-gutter-md" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-gutter-xs">
                          <button type="button" className={iconButton} onClick={() => handleRowClick(user)} title="פרטים" aria-label={`פרטי ${user.FullName}`}>
                            <Icon name="visibility" />
                          </button>
                          <button
                            type="button"
                            className={`${iconButton} hover:!text-light-error hover:!bg-light-error-container`}
                            onClick={() => handleRemoveManagerRole(user)}
                            title="הסרה מהבניין"
                            aria-label={`הסרת ${user.FullName} מהבניין`}
                          >
                            <Icon name="person_remove" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan="6"><EmptyState icon={searchTerm ? 'search_off' : 'admin_panel_settings'} text={emptyText} /></td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col gap-gutter-sm">
              {currentManagers.length > 0 ? currentManagers.map((user, index) => (
                <article key={`${user.UserID}-${user.Email}-${index}`} className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <button type="button" onClick={() => handleRowClick(user)} className="text-right font-label text-label-lg text-light-on-surface hover:text-light-primary truncate">
                      {user.FullName}
                    </button>
                    <RolePills user={user} small />
                  </div>
                  <span className="font-mono text-label-sm text-light-on-surface-variant truncate" dir="ltr" style={{ textAlign: 'right' }}>{user.Email}</span>
                  <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/60">
                    <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{user.Phone}</span>
                    <button
                      type="button"
                      className={`${iconButton} hover:!text-light-error hover:!bg-light-error-container`}
                      onClick={() => handleRemoveManagerRole(user)}
                      title="הסרה מהבניין"
                      aria-label={`הסרת ${user.FullName} מהבניין`}
                    >
                      <Icon name="person_remove" />
                    </button>
                  </div>
                </article>
              )) : (
                <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest">
                  <EmptyState icon={searchTerm ? 'search_off' : 'admin_panel_settings'} text={emptyText} />
                </div>
              )}
            </div>

            {filteredManagers.length > 0 && (
              <nav aria-label="ניווט בין עמודים" className="md:px-gutter-lg md:py-gutter-md md:border-t md:border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
                <span className="font-label text-label-md text-light-on-surface-variant tabular-nums" aria-live="polite">
                  מציג {indexOfFirstManager + 1}–{Math.min(indexOfLastManager, filteredManagers.length)} מתוך {filteredManagers.length} מנהלים
                </span>
                <div className="flex items-center gap-gutter-md">
                  <div className="flex items-center gap-gutter-xs">
                    <label htmlFor="results-per-page" className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">בעמוד:</label>
                    <SearchableSelect
                      id="results-per-page"
                      value={managersPerPage}
                      onChange={(e) => {
                        setManagersPerPage(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      mono
                      className="w-[80px]"
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={20}>20</option>
                    </SearchableSelect>
                  </div>
                  <div className="flex items-center gap-gutter-xs">
                    <button type="button" onClick={() => paginate(currentPage - 1)} disabled={currentPage === 1} className={iconButton} aria-label="עמוד קודם"><Icon name="chevron_right" /></button>
                    <span className="font-mono text-label-md text-light-on-surface tabular-nums px-gutter-xs whitespace-nowrap">{currentPage} / {totalPages}</span>
                    <button type="button" onClick={() => paginate(currentPage + 1)} disabled={currentPage === totalPages} className={iconButton} aria-label="עמוד הבא"><Icon name="chevron_left" /></button>
                  </div>
                </div>
              </nav>
            )}
          </>
        )}
      </section>

      {/* Add form (modal) */}
      {showForm && (
        <SimpleUserForm
          onSave={handleUserSaved}
          onCancel={() => setShowForm(false)}
          forceManager={true}
        />
      )}

      {/* User details */}
      <UserDetailsModal
        isOpen={userDetailsModal.isOpen}
        onClose={() => setUserDetailsModal({ isOpen: false, user: null })}
        user={userDetailsModal.user}
        onRemove={handleRemoveManagerRole}
      />

      {/* Remove confirmation */}
      {removeTarget && (
        <Dialog
          title="הסרת משתמש מהבניין"
          subtitle={removeTarget.FullName}
          icon="person_remove"
          iconTone="error"
          onClose={() => setRemoveTarget(null)}
          footer={(
            <>
              <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={() => setRemoveTarget(null)}>ביטול</button>
              <button
                type="button"
                className={`${btnDanger} flex-1 sm:flex-none`}
                onClick={() => {
                  const user = removeTarget;
                  setRemoveTarget(null);
                  removeUserFromBuilding(user);
                }}
              >
                <Icon name="person_remove" />
                הסר מהבניין
              </button>
            </>
          )}
        >
          <p className="font-body text-body-md text-light-on-surface">
            האם אתה בטוח שברצונך להסיר את {removeTarget.FullName} מהבניין לחלוטין? (פעולה זו תסיר אותם מכל הדירות ומהבניין)
          </p>
        </Dialog>
      )}
    </div>
  );
};

export default Managers;
