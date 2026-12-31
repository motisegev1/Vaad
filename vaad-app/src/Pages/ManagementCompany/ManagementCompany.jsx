import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { getListManagementCompanies, deleteManagementCompany } from '../../Fetch/fetchManagementCompany';
import ManagementCompanyForm from './ManagementCompanyForm';
import ErrorPopup from '../../components/ErrorPopup/ErrorPopup';
import { useApiWithErrorHandling } from '../../hooks/useApiWithErrorHandling';
import { Icon, EmptyState, Button, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import { TablePage, TableToolbar, SegmentedPills, TableCard, ScrollTable, table, clickableRow, usePagination, PaginationFooter, useLazyList, LazyListFooter, ToolbarMenu, useColumnSearch } from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';

// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'name', label: 'שם החברה', value: (c) => c.Name },
  { key: 'contact', label: 'איש קשר', value: (c) => c.ContactPerson },
  { key: 'phone', label: 'טלפון', value: (c) => c.Phone },
  { key: 'email', label: 'דוא"ל', value: (c) => c.Email },
  { key: 'address', label: 'כתובת', value: (c) => c.Address },
  { key: 'status', label: 'סטטוס', value: (c) => (c.IsActive ? 'פעיל' : 'לא פעיל'), type: 'chips', options: ['פעיל', 'לא פעיל'] },
];

// Active / inactive pill (display only; status is changed in the edit dialog)
const StatusPill = ({ company, small = false }) => (
  <span
    className={`inline-flex items-center gap-[4px] px-gutter-sm py-[2px] rounded-full font-label ${small ? 'text-label-sm' : 'text-label-md'} whitespace-nowrap ${
      company.IsActive
        ? 'bg-light-positive-soft text-light-on-positive-soft'
        : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant'
    }`}
  >
    <span className={`w-1.5 h-1.5 rounded-full ${company.IsActive ? 'bg-light-positive' : 'bg-light-outline'}`} aria-hidden="true" />
    {company.IsActive ? 'פעיל' : 'לא פעיל'}
  </span>
);

const ContactLine = ({ icon, children, href, dir }) => (
  <span className="flex items-center gap-gutter-xs min-w-0 font-body text-body-md text-light-on-surface-variant">
    <Icon name={icon} className="text-[16px] shrink-0" />
    {href ? (
      <a href={href} className="text-light-primary hover:underline truncate" dir={dir}>{children}</a>
    ) : (
      <span className="truncate" dir={dir}>{children}</span>
    )}
  </span>
);

const ManagementCompany = () => {
  // State declarations - initialize all states first
  const [companies, setCompanies] = useState([]);
  const [searchedCompanies, setFilteredCompanies] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('active'); // Changed default to 'active'
  const [showForm, setShowForm] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorPopup, setErrorPopup] = useState({
    isOpen: false,
    title: '',
    message: ''
  });

  const { executeWithErrorHandling } = useApiWithErrorHandling();

  // Helper function to normalize company data from API
  const normalizeCompanyData = (apiData) => {
    if (!Array.isArray(apiData)) {
      return [];
    }

    return apiData.map(company => ({
      ManagementCompanyID: company.ManagementCompanyID || company.managementCompanyID || company.id,
      Name: company.Name || company.name || '',
      ContactPerson: company.ContactPerson || company.contactPerson || '',
      Phone: company.Phone || company.phone || '',
      Email: company.Email || company.email || '',
      Address: company.Address || company.address || '',
      BuildingID: company.BuildingID || company.buildingID || 0,
      IsActive: company.IsActive !== undefined ? company.IsActive : company.isActive !== undefined ? company.isActive : true
    }));
  };

  // Statistics - calculate after companies is available
  const totalCompanies = companies.length;
  const activeCompanies = companies.filter(c => c.IsActive).length;
  const inactiveCompanies = companies.filter(c => !c.IsActive).length;

  // Load companies data
  const loadCompanies = async () => {
    try {
      setLoading(true);
      const userData = JSON.parse(authStorage.getItem('user'));
      const buildingId = userData?.buildingId;
      
      if (!buildingId) {
        setCompanies([]);
        return;
      }

      const data = await executeWithErrorHandling(
        () => getListManagementCompanies(buildingId)
      );

      // Normalize the data to ensure consistent field names
      const normalizedData = normalizeCompanyData(data);

      setCompanies(normalizedData);
      
      // Reset filters (and with them the pagination) when loading new building data
      setSearchTerm('');
      
    } catch (error) {
      setCompanies([]);
      if (error.message !== 'NETWORK_ERROR') {
        toast.error('שגיאה בטעינת חברות הניהול', error.message);
      }
    } finally {
      setLoading(false);
    }
  };

  // Effects
  useEffect(() => {
    loadCompanies();
  }, []);

  // Add event listener for building changes
  useEffect(() => {
    const handleBuildingChange = () => {
      loadCompanies();
    };

    window.addEventListener('buildingChanged', handleBuildingChange);
    window.addEventListener('companyDataChanged', handleBuildingChange);

    return () => {
      window.removeEventListener('buildingChanged', handleBuildingChange);
      window.removeEventListener('companyDataChanged', handleBuildingChange);
    };
  }, []);

  // Filter companies based on search term and status - this effect sets filteredCompanies
  useEffect(() => {
    let filtered = companies;

    // Filter by status
    if (statusFilter === 'active') {
      filtered = filtered.filter(company => company.IsActive);
    } else if (statusFilter === 'inactive') {
      filtered = filtered.filter(company => !company.IsActive);
    }

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(company => {
        const searchLower = searchTerm.toLowerCase();
        
        // Check for active status search terms
        const isActiveSearch = 
          searchLower === 'true' || 
          searchLower === 'פעיל' || 
          searchLower === 'active' ||
          searchLower === 'פעילה';
          
        const isInactiveSearch = 
          searchLower === 'false' || 
          searchLower === 'לא פעיל' || 
          searchLower === 'inactive' ||
          searchLower === 'לא פעילה' ||
          searchLower === 'לא-פעיל' ||
          searchLower === 'לא-פעילה';
        
        // If searching for status, filter by IsActive
        if (isActiveSearch) {
          return company.IsActive === true;
        }
        
        if (isInactiveSearch) {
          return company.IsActive === false;
        }
        
        // Otherwise, search in regular fields
        return (
          company.Name?.toLowerCase().includes(searchLower) ||
          company.ContactPerson?.toLowerCase().includes(searchLower) ||
          company.Email?.toLowerCase().includes(searchLower) ||
          company.Phone?.includes(searchTerm) ||
          company.Address?.toLowerCase().includes(searchLower)
        );
      });
    }

    setFilteredCompanies(filtered);
  }, [searchTerm, statusFilter, companies]);

  const columnSearch = useColumnSearch(searchedCompanies, SEARCH_COLUMNS);
  const filteredCompanies = columnSearch.rows;

  // Calculate pagination AFTER filteredCompanies is set
  const pager = usePagination(filteredCompanies, { resetKeys: [searchTerm, statusFilter, companies, columnSearch.key] });
  const currentCompanies = pager.pageItems;
  const currentPage = pager.page;
  const lazy = useLazyList(filteredCompanies, { resetKeys: [searchTerm, statusFilter, companies, columnSearch.key] });

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('active'); // Reset to 'active' instead of 'all'
  };

  // Excel Export Function
  const exportToExcel = async (exportAllPages = false) => {
    try {
      setIsExporting(true);

      // Dynamic import of SheetJS
      const XLSX = await import('xlsx');

      // Determine which data to export
      const dataToExport = exportAllPages ? filteredCompanies : currentCompanies;

      if (dataToExport.length === 0) {
        toast.info('אין נתונים לייצוא');
        return;
      }

      // Prepare data for Excel
      const excelData = dataToExport.map((company, index) => ({
        'מספר רשומה': index + 1,
        'מזהה': company.ManagementCompanyID,
        'שם החברה': company.Name || '',
        'איש קשר': company.ContactPerson || 'לא צוין',
        'טלפון': company.Phone || 'לא צוין',
        'דוא"ל': company.Email || 'לא צוין',
        'כתובת': company.Address || 'לא צוין',
        'סטטוס': company.IsActive ? 'פעיל' : 'לא פעיל',
        'מזהה בניין': company.BuildingID || ''
      }));

      // Create workbook
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(excelData);

      // Set column widths
      const colWidths = [
        { wch: 8 },  // מספר רשומה
        { wch: 10 }, // מזהה
        { wch: 25 }, // שם החברה
        { wch: 20 }, // איש קשר
        { wch: 15 }, // טלפון
        { wch: 25 }, // דוא"ל
        { wch: 30 }, // כתובת
        { wch: 10 }, // סטטוס
        { wch: 12 }  // מזהה בניין
      ];
      ws['!cols'] = colWidths;

      // Add worksheet to workbook
      const currentDate = new Date().toLocaleDateString('he-IL');
      const sheetName = 'חברות ניהול';

      XLSX.utils.book_append_sheet(wb, ws, sheetName);

      // Generate filename
      const filename = exportAllPages
        ? `חברות_ניהול_כל_הנתונים_${currentDate.replace(/\//g, '-')}.xlsx`
        : `חברות_ניהול_עמוד_${currentPage}_${currentDate.replace(/\//g, '-')}.xlsx`;

      // Save file
      XLSX.writeFile(wb, filename);

      toast.success('הייצוא הושלם', exportAllPages
        ? `${dataToExport.length} חברות ניהול`
        : `${dataToExport.length} חברות ניהול (עמוד ${currentPage})`
      );

    } catch (error) {
      toast.error('שגיאה בייצוא הקובץ', error.message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleAddCompany = () => {
    setEditingCompany(null);
    setShowForm(true);
  };

  const handleEditCompany = (company) => {
    setEditingCompany(company);
    setShowForm(true);
  };

  // Confirmation happens in the delete dialog
  const handleDeleteCompany = async (id) => {
    try {
      await executeWithErrorHandling(
        () => deleteManagementCompany(id)
      );
      const updatedCompanies = companies.filter(company => company.ManagementCompanyID !== id);
      setCompanies(updatedCompanies);
    } catch (error) {
      if (error.message !== 'NETWORK_ERROR') {
        toast.error('שגיאה במחיקת חברת הניהול', error.message);
      }
    }
  };

  // Delete from inside the edit dialog (with confirmation)
  const requestDelete = async (company) => {
    const ok = await confirmAction({
      title: 'מחיקת חברת ניהול',
      message: `${company.Name || 'חברת הניהול'} — האם אתה בטוח שברצונך למחוק חברת ניהול זו?`,
      confirmLabel: 'מחק חברה',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await handleDeleteCompany(company.ManagementCompanyID);
    } finally {
      setDeleting(false);
      setShowForm(false);
      setEditingCompany(null);
    }
  };

  const handleCompanySaved = (savedCompany) => {
    
    // Normalize the saved company data to match our expected format
    const normalizedSavedCompany = {
      ManagementCompanyID: savedCompany.ManagementCompanyID || savedCompany.managementCompanyID,
      Name: savedCompany.Name || savedCompany.name,
      ContactPerson: savedCompany.ContactPerson || savedCompany.contactPerson,
      Phone: savedCompany.Phone || savedCompany.phone,
      Email: savedCompany.Email || savedCompany.email,
      Address: savedCompany.Address || savedCompany.address,
      BuildingID: savedCompany.BuildingID || savedCompany.buildingID,
      IsActive: savedCompany.IsActive !== undefined ? savedCompany.IsActive : savedCompany.isActive !== undefined ? savedCompany.isActive : true
    };

    if (editingCompany) {
      // Update existing company
      setCompanies(prev => {
        const updated = prev.map(c =>
          c.ManagementCompanyID === normalizedSavedCompany.ManagementCompanyID ? normalizedSavedCompany : c
        );
        return updated;
      });
    } else {
      // Add new company
      setCompanies(prev => [...prev, normalizedSavedCompany]);
    }
    
    setShowForm(false);
    setEditingCompany(null);
    
    // Optional: Force reload from API to ensure data consistency
    // setTimeout(() => loadCompanies(), 500);
  };

  // Get building ID for form
  const getBuildingId = () => {
    const userData = JSON.parse(authStorage.getItem('user'));
    return userData?.buildingId;
  };

  // The building's current company: first active one
  const primaryCompany = companies.find(c => c.IsActive);
  const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, '')}`;
  const hasFilters = !!(searchTerm || statusFilter !== 'active');
  const emptyText = hasFilters || columnSearch.active ? 'לא נמצאו חברות ניהול התואמות לחיפוש' : 'אין חברות ניהול פעילות';

  return (
    <>
      <TablePage>
        <TableToolbar
          title="חברת ניהול"
          count={loading ? undefined : totalCompanies}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש לפי שם, איש קשר, טלפון, דוא״ל...' }}
          columnSearch={columnSearch}
          filters={(
            <SegmentedPills
              ariaLabel="סינון לפי סטטוס"
              options={[
                { value: 'all', label: 'הכל', count: totalCompanies },
                { value: 'active', label: 'פעילות', count: activeCompanies },
                { value: 'inactive', label: 'לא פעילות', count: inactiveCompanies },
              ]}
              value={statusFilter}
              onChange={setStatusFilter}
            />
          )}
          actions={(
            <>
              <ToolbarMenu
                busy={isExporting}
                groups={[
                  [
                    { key: 'export-all', icon: 'download', label: 'ייצוא הכל לאקסל', meta: filteredCompanies.length, onSelect: () => exportToExcel(true), disabled: isExporting || filteredCompanies.length === 0 },
                    { key: 'export-page', icon: 'description', label: 'ייצוא העמוד הנוכחי', meta: currentCompanies.length, onSelect: () => exportToExcel(false), disabled: isExporting || currentCompanies.length === 0, desktopOnly: true },
                  ],
                  [
                    primaryCompany?.Phone && { key: 'call', icon: 'call', label: 'פנה לחברת הניהול', onSelect: () => { window.location.href = telHref(primaryCompany.Phone); } },
                  ],
                ]}
              />
              <Button data-edit icon="add" onClick={handleAddCompany}>הוסף חברת ניהול</Button>
            </>
          )}
        >
          {hasFilters && (
            <button type="button" className={`${btnOutline} text-light-on-surface-variant`} onClick={clearFilters} title="נקה מסננים">
              <Icon name="filter_alt_off" />
              <span className="hidden sm:inline">נקה</span>
            </button>
          )}
        </TableToolbar>

        <TableCard footer={<PaginationFooter {...pager} unit="חברות ניהול" summary={loading ? null : `פעילות: ${activeCompanies} • לא פעילות: ${inactiveCompanies}`} desktopOnly />}>
          {loading ? (
            <>
              <SkeletonLoader label="טוען חברות ניהול..." variant="table" columns={6} rows={5} bare className="hidden md:flex" />
              <SkeletonLoader label="טוען חברות ניהול..." rows={4} bare className="md:hidden" />
            </>
          ) : (
            <>
              {/* Desktop table */}
              <ScrollTable className="hidden md:flex">
                <thead className={table.thead}>
                  <tr>
                    {['שם החברה', 'איש קשר', 'טלפון', 'דוא"ל', 'כתובת', 'סטטוס'].map(h => (
                      <th key={h} scope="col" className={table.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className={table.tbody}>
                  {currentCompanies.length > 0 ? currentCompanies.map((company, index) => (
                    <tr key={`${company.ManagementCompanyID || index}-${index}`} {...clickableRow(() => handleEditCompany(company), `עריכת ${company.Name || 'חברת ניהול'}`)} className={table.tr}>
                      <td className={`${table.td} font-label text-label-lg text-light-on-surface`}>{company.Name || 'ללא שם'}</td>
                      <td className={`${table.td} text-light-on-surface`}>{company.ContactPerson || <span className="text-light-on-surface-variant">לא צוין</span>}</td>
                      <td className={`${table.td} font-mono text-mono-md tabular-nums whitespace-nowrap`}>
                        {company.Phone ? <a href={telHref(company.Phone)} className="text-light-primary hover:underline" dir="ltr">{company.Phone}</a> : <span className="font-body text-light-on-surface-variant">לא צוין</span>}
                      </td>
                      <td className={table.td}>
                        {company.Email ? <a href={`mailto:${company.Email}`} className="text-light-primary hover:underline">{company.Email}</a> : <span className="text-light-on-surface-variant">לא צוין</span>}
                      </td>
                      <td className={`${table.td} text-light-on-surface-variant max-w-[240px] truncate`} title={company.Address || ''}>{company.Address || 'לא צוין'}</td>
                      <td className={table.td}><StatusPill company={company} /></td>
                    </tr>
                  )) : (
                    <tr><td colSpan="6"><EmptyState icon={hasFilters || columnSearch.active ? 'search_off' : 'shield_person'} text={emptyText} /></td></tr>
                  )}
                </tbody>
              </ScrollTable>

              {/* Mobile cards */}
              <div className="md:hidden w-full overflow-x-hidden flex flex-col gap-gutter-sm p-gutter-sm">
                {lazy.visibleItems.length > 0 ? lazy.visibleItems.map((company, index) => (
                  <article
                    key={`${company.ManagementCompanyID || index}-${index}`}
                    {...clickableRow(() => handleEditCompany(company), `עריכת ${company.Name || 'חברת ניהול'}`)}
                    className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-label text-label-lg text-light-on-surface truncate">{company.Name || 'ללא שם'}</span>
                      <StatusPill company={company} small />
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <ContactLine icon="person">{company.ContactPerson || 'לא צוין'}</ContactLine>
                      {company.Phone && <ContactLine icon="call" href={telHref(company.Phone)} dir="ltr">{company.Phone}</ContactLine>}
                      {company.Email && <ContactLine icon="mail" href={`mailto:${company.Email}`}>{company.Email}</ContactLine>}
                      {company.Address && <ContactLine icon="location_on">{company.Address}</ContactLine>}
                    </div>
                  </article>
                )) : (
                  <EmptyState icon={hasFilters || columnSearch.active ? 'search_off' : 'shield_person'} text={emptyText} />
                )}
                <LazyListFooter {...lazy} />
              </div>
            </>
          )}
        </TableCard>
      </TablePage>

      {/* Form (modal): edit + active status + delete */}
      {showForm && (
        <ManagementCompanyForm
          company={editingCompany}
          onSave={handleCompanySaved}
          onCancel={() => setShowForm(false)}
          buildingId={getBuildingId()}
          onDelete={requestDelete}
          deleting={deleting}
        />
      )}

      <ErrorPopup
        isOpen={errorPopup.isOpen}
        onClose={() => setErrorPopup({ isOpen: false, title: '', message: '' })}
        title={errorPopup.title}
        message={errorPopup.message}
      />
    </>
  );
};

export default ManagementCompany;
