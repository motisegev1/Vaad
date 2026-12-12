import React, { useState, useEffect } from 'react';
import { getListManagementCompanies, deleteManagementCompany } from '../../Fetch/fetchManagementCompany';
import ManagementCompanyForm from './ManagementCompanyForm';
import ErrorPopup from '../../components/ErrorPopup/ErrorPopup';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { useApiWithErrorHandling } from '../../hooks/useApiWithErrorHandling';
import { Icon, Dialog, KpiCard, EmptyState, Spinner, btnPrimary, btnOutline, btnDanger, iconButton, inputBase, menuItem } from '../../components/ui/kit';

// Action menu (sheet): edit / delete
const ActionMenu = ({ company, onEdit, onDelete, loading }) => {
  const [isOpen, setIsOpen] = useState(false);

  const actions = [
    { label: 'עריכה', icon: 'edit', onClick: () => onEdit(company), disabled: loading },
    { label: 'מחיקה', icon: 'delete', onClick: () => onDelete(company), disabled: loading, isDanger: true }
  ];

  const handleActionClick = (action) => {
    if (!action.disabled) {
      action.onClick();
      setIsOpen(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={iconButton}
        onClick={() => setIsOpen(true)}
        disabled={loading}
        aria-label="פתח תפריט פעולות"
        title="פעולות"
      >
        <Icon name="more_vert" />
      </button>

      {isOpen && (
        <Dialog title={company.Name || 'חברת ניהול'} subtitle="פעולות" icon="shield_person" onClose={() => setIsOpen(false)}>
          <div className="flex flex-col gap-gutter-xs">
            {actions.map((action, index) => (
              <button
                key={index}
                type="button"
                onClick={() => handleActionClick(action)}
                disabled={action.disabled}
                className={`${menuItem} py-gutter-md ${action.isDanger ? '!text-light-error hover:!bg-light-error-container' : ''}`}
              >
                <Icon name={action.icon} className={action.isDanger ? 'text-light-error' : 'text-light-primary'} />
                {action.label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
};

// Clickable active/inactive pill (toggles status)
const StatusToggle = ({ company, onToggle, small = false }) => (
  <button
    type="button"
    onClick={() => onToggle(company.ManagementCompanyID)}
    title={company.IsActive ? 'לחץ להשבתה' : 'לחץ להפעלה'}
    className={`inline-flex items-center gap-[4px] px-gutter-sm py-[2px] rounded-full font-label ${small ? 'text-label-sm' : 'text-label-md'} whitespace-nowrap transition-colors duration-state-change ${
      company.IsActive
        ? 'bg-light-surface-container text-light-primary hover:bg-light-surface-container-high'
        : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container'
    }`}
  >
    <span className={`w-1.5 h-1.5 rounded-full ${company.IsActive ? 'bg-light-primary' : 'bg-light-outline'}`} aria-hidden="true" />
    {company.IsActive ? 'פעיל' : 'לא פעיל'}
  </button>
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
  const [filteredCompanies, setFilteredCompanies] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('active'); // Changed default to 'active'
  const [currentPage, setCurrentPage] = useState(1);
  const [companiesPerPage, setCompaniesPerPage] = useState(10);
  const [showForm, setShowForm] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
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
      const userData = JSON.parse(localStorage.getItem('user'));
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
      
      // Reset filters and pagination when loading new building data
      setSearchTerm('');
      setCurrentPage(1);
      
    } catch (error) {
      setCompanies([]);
      if (error.message !== 'NETWORK_ERROR') {
        alert('שגיאה בטעינת חברות הניהול: ' + error.message);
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
    setCurrentPage(1);
  }, [searchTerm, statusFilter, companies]);

  // Debug effect - keep minimal logging
  useEffect(() => {
  }, [companies, filteredCompanies]);

  // Calculate pagination AFTER filteredCompanies is set
  const indexOfLastCompany = currentPage * companiesPerPage;
  const indexOfFirstCompany = indexOfLastCompany - companiesPerPage;
  const currentCompanies = filteredCompanies.slice(indexOfFirstCompany, indexOfLastCompany);
  const totalPages = Math.ceil(filteredCompanies.length / companiesPerPage);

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
        alert('אין נתונים לייצוא');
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

      alert(exportAllPages 
        ? `יוצא בהצלחה! ${dataToExport.length} חברות ניהול`
        : `יוצא בהצלחה! ${dataToExport.length} חברות ניהול (עמוד ${currentPage})`
      );

    } catch (error) {
      alert('שגיאה בייצוא הקובץ: ' + error.message);
    } finally {
      setIsExporting(false);
    }
  };

  const paginate = (pageNumber) => {
    if (pageNumber > 0 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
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
        alert('שגיאה במחיקת חברת הניהול: ' + error.message);
      }
    }
  };

  const handleToggleActiveStatus = async (companyId) => {
    try {
      
      // Call the toggle API endpoint
      const response = await fetch(`${process.env.REACT_APP_API_URL || 'https://localhost:7204'}/api/ManagementCompany/ToggleActiveStatus`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ ManagementCompanyID: companyId })
      });

      if (!response.ok) {
        throw new Error('Failed to toggle status');
      }

      const result = await response.json();
      
      // Update the local state
      setCompanies(prev => prev.map(company => 
        company.ManagementCompanyID === companyId 
          ? { ...company, IsActive: result.isActive }
          : company
      ));
      
    } catch (error) {
      alert('שגיאה בשינוי סטטוס חברת הניהול: ' + error.message);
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
      IsActive: savedCompany.IsActive !== undefined ? savedCompany.IsActive : true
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
    const userData = JSON.parse(localStorage.getItem('user'));
    return userData?.buildingId;
  };

  // The building's current company: first active one
  const primaryCompany = companies.find(c => c.IsActive);
  const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, '')}`;
  const hasFilters = !!(searchTerm || statusFilter !== 'active');
  const emptyText = hasFilters ? 'לא נמצאו חברות ניהול התואמות לחיפוש' : 'אין חברות ניהול פעילות';

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">חברת ניהול</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">פרטי ההתקשרות עם חברת הניהול של הבניין</p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          {primaryCompany?.Phone && (
            <a href={telHref(primaryCompany.Phone)} className={btnOutline}>
              <Icon name="call" className="text-light-primary" />
              פנה לחברת הניהול
            </a>
          )}
          <button type="button" className={btnPrimary} onClick={handleAddCompany}>
            <Icon name="add" />
            הוסף חברת ניהול
          </button>
        </div>
      </div>

      {loading ? (
        <div role="status" className="flex flex-col items-center justify-center gap-gutter-md py-section rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant">
          <Spinner />
          <p className="font-label text-label-lg">טוען חברות ניהול...</p>
        </div>
      ) : (
        <>
          {/* Current company */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
            {primaryCompany ? (
              <div className="lg:col-span-8 p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-lg">
                <div className="flex items-start justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <div className="w-12 h-12 rounded-md bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
                      <Icon name="shield_person" className="text-[24px]" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <h2 className="font-headline text-title-lg text-light-on-surface break-words">{primaryCompany.Name}</h2>
                      <span className="font-body text-body-md text-light-on-surface-variant truncate">{primaryCompany.Address || 'כתובת לא צוינה'}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container text-light-primary font-label text-label-md">חברה פעילה</span>
                    <button type="button" className={iconButton} onClick={() => handleEditCompany(primaryCompany)} aria-label="עריכת חברת הניהול" title="עריכה">
                      <Icon name="edit" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className="font-label text-label-sm text-light-on-surface-variant">איש קשר</span>
                    <span className="font-label text-label-lg text-light-on-surface truncate">{primaryCompany.ContactPerson || 'לא צוין'}</span>
                  </div>
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className="font-label text-label-sm text-light-on-surface-variant">טלפון</span>
                    {primaryCompany.Phone ? (
                      <a href={telHref(primaryCompany.Phone)} className="font-mono text-mono-md text-light-primary tabular-nums hover:underline self-start" dir="ltr">{primaryCompany.Phone}</a>
                    ) : (
                      <span className="font-label text-label-lg text-light-on-surface-variant">לא צוין</span>
                    )}
                  </div>
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className="font-label text-label-sm text-light-on-surface-variant">דוא"ל</span>
                    {primaryCompany.Email ? (
                      <a href={`mailto:${primaryCompany.Email}`} className="font-label text-label-lg text-light-primary hover:underline truncate">{primaryCompany.Email}</a>
                    ) : (
                      <span className="font-label text-label-lg text-light-on-surface-variant">לא צוין</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="lg:col-span-8 rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest">
                <EmptyState icon="shield_person" text="לא הוגדרה חברת ניהול פעילה לבניין">
                  <button type="button" className={btnPrimary} onClick={handleAddCompany}>
                    <Icon name="add" />
                    הוסף חברת ניהול
                  </button>
                </EmptyState>
              </div>
            )}
            <div className="lg:col-span-4 grid grid-cols-3 lg:grid-cols-1 gap-gutter-sm lg:gap-gutter-lg">
              <div className="hidden lg:contents">
                <KpiCard label='סה"כ חברות ניהול' value={totalCompanies} icon="domain" />
                <KpiCard label="פעילות" value={activeCompanies} icon="verified" tone="primary" />
              </div>
              {[['סה"כ', totalCompanies, 'text-light-on-surface'], ['פעילות', activeCompanies, 'text-light-primary'], ['לא פעילות', inactiveCompanies, 'text-light-on-surface-variant']].map(([label, value, color]) => (
                <div key={label} className="lg:hidden p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
                  <span className={`font-headline text-title-lg tabular-nums ${color}`}>{value}</span>
                </div>
              ))}
            </div>
          </section>

          {/* All companies */}
          <section className="flex flex-col gap-gutter-md md:gap-0 md:rounded-md md:bg-light-surface-container-lowest md:border md:border-light-outline-variant md:overflow-hidden">
            <div className="md:p-gutter-lg md:border-b md:border-light-outline-variant flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">כל חברות הניהול</h2>
              <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-sm">
                <div className="relative flex-1 sm:w-72">
                  <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    placeholder="חיפוש לפי שם, איש קשר, טלפון, דוא״ל..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    aria-label="חיפוש חברות ניהול"
                    className={`${inputBase} pr-10`}
                  />
                </div>
                <div className="flex items-center gap-gutter-sm">
                  <SearchableSelect
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="סינון לפי סטטוס"
                    className="flex-1 sm:w-40"
                  >
                    <option value="all">כל הסטטוסים</option>
                    <option value="active">פעילות</option>
                    <option value="inactive">לא פעילות</option>
                  </SearchableSelect>
                  {hasFilters && (
                    <button type="button" className={`${btnOutline} text-light-on-surface-variant`} onClick={clearFilters} title="נקה מסננים">
                      <Icon name="filter_alt_off" />
                      <span className="hidden sm:inline">נקה</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={btnOutline}
                    onClick={() => setIsExportDropdownOpen(true)}
                    disabled={isExporting || filteredCompanies.length === 0}
                    title="ייצוא לאקסל"
                  >
                    {isExporting ? <Spinner className="w-4 h-4 border-2 border-light-primary" /> : <Icon name="download" className="text-light-primary" />}
                    <span className="hidden sm:inline">ייצוא</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    {['שם החברה', 'איש קשר', 'טלפון', 'דוא"ל', 'כתובת', 'סטטוס', 'פעולות'].map(h => (
                      <th key={h} scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {currentCompanies.length > 0 ? currentCompanies.map((company, index) => (
                    <tr key={`${company.ManagementCompanyID || index}-${index}`} className="hover:bg-light-surface-container-low/60 transition-colors duration-state-change">
                      <td className="px-gutter-lg py-gutter-md">
                        <button type="button" onClick={() => handleEditCompany(company)} className="font-label text-label-lg text-light-on-surface hover:text-light-primary text-right">
                          {company.Name || 'ללא שם'}
                        </button>
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface">{company.ContactPerson || <span className="text-light-on-surface-variant">לא צוין</span>}</td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md tabular-nums whitespace-nowrap">
                        {company.Phone ? <a href={telHref(company.Phone)} className="text-light-primary hover:underline" dir="ltr">{company.Phone}</a> : <span className="font-body text-light-on-surface-variant">לא צוין</span>}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-md">
                        {company.Email ? <a href={`mailto:${company.Email}`} className="text-light-primary hover:underline">{company.Email}</a> : <span className="text-light-on-surface-variant">לא צוין</span>}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant max-w-[240px] truncate" title={company.Address || ''}>{company.Address || 'לא צוין'}</td>
                      <td className="px-gutter-lg py-gutter-md"><StatusToggle company={company} onToggle={handleToggleActiveStatus} /></td>
                      <td className="px-gutter-lg py-gutter-md">
                        <div className="flex items-center gap-gutter-xs">
                          <button type="button" className={iconButton} onClick={() => handleEditCompany(company)} aria-label="עריכה" title="עריכה"><Icon name="edit" /></button>
                          <ActionMenu company={company} onEdit={handleEditCompany} onDelete={setDeleteTarget} loading={loading} />
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan="7"><EmptyState icon={hasFilters ? 'search_off' : 'shield_person'} text={emptyText} /></td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col gap-gutter-sm">
              {currentCompanies.length > 0 ? currentCompanies.map((company, index) => (
                <article key={`${company.ManagementCompanyID || index}-${index}`} className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <button type="button" onClick={() => handleEditCompany(company)} className="font-label text-label-lg text-light-on-surface hover:text-light-primary text-right truncate">
                      {company.Name || 'ללא שם'}
                    </button>
                    <StatusToggle company={company} onToggle={handleToggleActiveStatus} small />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <ContactLine icon="person">{company.ContactPerson || 'לא צוין'}</ContactLine>
                    {company.Phone && <ContactLine icon="call" href={telHref(company.Phone)} dir="ltr">{company.Phone}</ContactLine>}
                    {company.Email && <ContactLine icon="mail" href={`mailto:${company.Email}`}>{company.Email}</ContactLine>}
                    {company.Address && <ContactLine icon="location_on">{company.Address}</ContactLine>}
                  </div>
                  <div className="flex items-center justify-end gap-gutter-xs pt-gutter-xs border-t border-light-outline-variant/60">
                    <button type="button" className={iconButton} onClick={() => handleEditCompany(company)} aria-label="עריכה" title="עריכה"><Icon name="edit" /></button>
                    <button type="button" className={`${iconButton} hover:!text-light-error hover:!bg-light-error-container`} onClick={() => setDeleteTarget(company)} aria-label="מחיקה" title="מחיקה"><Icon name="delete" /></button>
                  </div>
                </article>
              )) : (
                <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest">
                  <EmptyState icon={hasFilters ? 'search_off' : 'shield_person'} text={emptyText} />
                </div>
              )}
            </div>

            {filteredCompanies.length > 0 && (
              <nav aria-label="ניווט בין עמודים" className="md:px-gutter-lg md:py-gutter-md md:border-t md:border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
                <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
                  מציג {indexOfFirstCompany + 1}–{Math.min(indexOfLastCompany, filteredCompanies.length)} מתוך {filteredCompanies.length} חברות ניהול
                </span>
                <div className="flex items-center gap-gutter-md">
                  <div className="flex items-center gap-gutter-xs">
                    <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">בעמוד:</span>
                    <SearchableSelect
                      value={companiesPerPage}
                      onChange={(e) => {
                        setCompaniesPerPage(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      aria-label="תוצאות בעמוד"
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
          </section>
        </>
      )}

      {/* Form (modal) */}
      {showForm && (
        <ManagementCompanyForm
          company={editingCompany}
          onSave={handleCompanySaved}
          onCancel={() => setShowForm(false)}
          buildingId={getBuildingId()}
        />
      )}

      {/* Export options */}
      {isExportDropdownOpen && (
        <Dialog title="ייצוא לאקסל" subtitle="בחר אילו חברות לייצא" icon="table_view" onClose={() => setIsExportDropdownOpen(false)}>
          <div className="flex flex-col gap-gutter-xs">
            <button
              type="button"
              className={`${menuItem} py-gutter-md`}
              onClick={() => { exportToExcel(false); setIsExportDropdownOpen(false); }}
              disabled={isExporting || currentCompanies.length === 0}
            >
              <Icon name="description" className="text-light-primary" />
              ייצא עמוד נוכחי ({currentCompanies.length} חברות)
            </button>
            <button
              type="button"
              className={`${menuItem} py-gutter-md`}
              onClick={() => { exportToExcel(true); setIsExportDropdownOpen(false); }}
              disabled={isExporting || filteredCompanies.length === 0}
            >
              <Icon name="library_books" className="text-light-primary" />
              ייצא את כל הנתונים ({filteredCompanies.length} חברות)
            </button>
          </div>
        </Dialog>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <Dialog
          title="מחיקת חברת ניהול"
          subtitle={deleteTarget.Name}
          icon="delete"
          iconTone="error"
          onClose={() => setDeleteTarget(null)}
          footer={(
            <>
              <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={() => setDeleteTarget(null)}>ביטול</button>
              <button
                type="button"
                className={`${btnDanger} flex-1 sm:flex-none`}
                onClick={() => {
                  const id = deleteTarget.ManagementCompanyID;
                  setDeleteTarget(null);
                  handleDeleteCompany(id);
                }}
              >
                <Icon name="delete" />
                מחק
              </button>
            </>
          )}
        >
          <p className="font-body text-body-md text-light-on-surface">האם אתה בטוח שברצונך למחוק חברת ניהול זו?</p>
        </Dialog>
      )}

      <ErrorPopup
        isOpen={errorPopup.isOpen}
        onClose={() => setErrorPopup({ isOpen: false, title: '', message: '' })}
        title={errorPopup.title}
        message={errorPopup.message}
      />
    </div>
  );
};

export default ManagementCompany;
