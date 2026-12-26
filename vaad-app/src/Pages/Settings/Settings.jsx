// Pages/Settings/Settings.jsx - account (avatar) menu → הגדרות בניין ומערכת
// Three tabs: פרטי בניין (default) · גבייה ותשלומים · הגדרות מערכת.
// Open a tab from elsewhere: navigate('/app/settings', { state: { activeTab: 'building' | 'billing' | 'system' } }).
import { authStorage } from '../../utils/authStorage';
import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon, SkeletonLoader } from '../../components/ui/kit';
import useBuildingDetails from './useBuildingDetails';
import { BankDetailsCard, BuildingInfoCard } from './BuildingCards';
import SystemSettingsTab from './SystemSettingsTab';
import ContactsCard from './ContactsCard';
import BillingSettingsCard from './BillingSettingsCard';
import { Notice } from './SettingsCard';

const TABS = [
  { id: 'building', label: 'פרטי בניין', icon: 'apartment' },
  { id: 'billing', label: 'גבייה ותשלומים', icon: 'payments' },
  { id: 'system', label: 'הגדרות מערכת', icon: 'settings' },
];

// Old tab ids still used by links elsewhere (e.g. the dashboard's "edit building" button)
const LEGACY_TABS = { editBuilding: 'building', settings: 'system' };
const resolveTab = (id) => (TABS.some((t) => t.id === id) ? id : LEGACY_TABS[id] || 'building');

const readStoredUser = () => {
  try {
    return JSON.parse(authStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
};

export default function Settings() {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(() => resolveTab(location.state?.activeTab));
  // Sent here by "הוסף תשלום" before the building's first vaad payment: the monthly fee must be set (once)
  const [feePrompt] = useState(() =>
    location.state?.requireDefaultVaadMonthly ? { returnTo: location.state.returnTo || '/app/payment' } : null);
  const [userData, setUserData] = useState(readStoredUser);
  const building = useBuildingDetails();
  const tabRefs = useRef({});

  // Tab requested through navigation state
  useEffect(() => {
    if (location.state?.activeTab) {
      setActiveTab(resolveTab(location.state.activeTab));
      window.history.replaceState({}, document.title);
    }
  }, [location.state?.activeTab]);

  useEffect(() => {
    const onBuildingChange = () => setUserData(readStoredUser());
    window.addEventListener('buildingChanged', onBuildingChange);
    return () => window.removeEventListener('buildingChanged', onBuildingChange);
  }, []);

  // Arrow keys move between tabs (RTL: ArrowLeft = next)
  const onTabKeyDown = (e) => {
    const i = TABS.findIndex((t) => t.id === activeTab);
    let next = null;
    if (e.key === 'ArrowLeft') next = TABS[(i + 1) % TABS.length];
    else if (e.key === 'ArrowRight') next = TABS[(i - 1 + TABS.length) % TABS.length];
    else if (e.key === 'Home') next = TABS[0];
    else if (e.key === 'End') next = TABS[TABS.length - 1];
    if (!next) return;
    e.preventDefault();
    setActiveTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const buildingContent = (render) =>
    building.loading ? (
      <SkeletonLoader label="טוען פרטי בניין..." rows={5} />
    ) : (
      <div className="flex flex-col gap-gutter-lg">
        {building.error && <Notice tone="error">{building.error}</Notice>}
        {render()}
      </div>
    );

  return (
    <div className="tw flex flex-col gap-gutter-lg font-body text-light-on-surface dark:text-dark-on-surface" dir="rtl">
      <header className="flex flex-col gap-gutter-xs">
        <h1 className="flex items-center gap-gutter-sm font-headline text-headline-md">
          <Icon name="settings" className="text-[24px] text-light-primary dark:text-dark-primary" />
          הגדרות בניין ומערכת
        </h1>
        <p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">פרטי הבניין ואנשי הקשר, הגדרות הגבייה וחשבון הבנק, והעדפות המערכת</p>
      </header>

      {/* Tabs: one compact row that scrolls sideways on small screens */}
      <div className="-mx-gutter-md px-gutter-md overflow-x-auto sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div role="tablist" aria-label="הגדרות" className="inline-flex min-w-full sm:min-w-0 items-center gap-1 p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
          {TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                ref={(el) => { tabRefs.current[tab.id] = el; }}
                type="button"
                role="tab"
                id={`settings-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`settings-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={onTabKeyDown}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-gutter-xs h-9 px-gutter-md rounded-full whitespace-nowrap font-label text-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
                  active
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name={tab.icon} className="text-[18px]" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" id={`settings-panel-${activeTab}`} aria-labelledby={`settings-tab-${activeTab}`}>
        {activeTab === 'building' && buildingContent(() => (
          <>
            <BuildingInfoCard building={building} />
            <ContactsCard buildingId={building.buildingId} />
          </>
        ))}
        {activeTab === 'billing' && buildingContent(() => (
          <>
            <BillingSettingsCard buildingId={building.buildingId} feePrompt={feePrompt} />
            <BankDetailsCard building={building} />
          </>
        ))}
        {activeTab === 'system' && <SystemSettingsTab userData={userData} />}
      </div>
    </div>
  );
}
