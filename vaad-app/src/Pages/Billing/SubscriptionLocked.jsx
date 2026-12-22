// Pages/Billing/SubscriptionLocked.jsx - the hard paywall (#/app/locked).
// Shown by App.js (LayoutWrapper) instead of the whole app while the building's subscription is locked
// (trial over / payment late past the grace days). No side menu, no bottom bar, no way back to the dashboard:
// a bare header (logo, building, user, logout) and the payment page in locked mode. The API refuses the building's
// data meanwhile (Vaad_Api Middleware/BuildingAccessMiddleware.cs, 402). Access opens by itself once the payment is
// approved (App.js re-checks every minute, or on "בדיקה אם הגישה נפתחה").
import React, { useState } from 'react';
import BrandIcon from '../../components/ui/BrandIcon';
import { Icon } from '../../components/ui/kit';
import SubscriptionPayment from './SubscriptionPayment';

const buildingLabelOf = (userData) => {
  const b = userData?.selectedBuildingInfo || userData?.currentBuilding || {};
  const address = [[b.address, b.addressNumber].filter(Boolean).join(' '), b.city].filter(Boolean).join(', ');
  return address || b.buildingName || b.displayAddress || (userData?.buildingId ? `בניין ${userData.buildingId}` : '');
};

export default function SubscriptionLocked({ userData, onLogout, onCheckAccess }) {
  const [checking, setChecking] = useState(false);
  const buildingLabel = buildingLabelOf(userData);
  const userName = userData?.name || userData?.fullName || userData?.email || '';

  const checkAccess = async () => {
    if (!onCheckAccess) return;
    setChecking(true);
    try {
      await onCheckAccess();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="tw min-h-screen bg-light-surface text-light-on-surface font-body antialiased" dir="rtl">
      <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-6xl mx-auto px-gutter-md sm:px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <BrandIcon size={36} />
            <div className="flex flex-col min-w-0">
              <span className="font-title text-title-md leading-none">וועד AI</span>
              {buildingLabel && (
                <span className="font-label text-label-md text-light-on-surface-variant truncate">{buildingLabel}</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            {userName && (
              <span className="hidden sm:inline-flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface-variant max-w-[14rem] truncate">
                <Icon name="person" className="text-[20px]" />
                {userName}
              </span>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md hover:bg-light-surface-container hover:border-light-error/40 hover:text-light-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors"
            >
              <Icon name="logout" />
              התנתק
            </button>
          </div>
        </div>
      </header>

      <main>
        <SubscriptionPayment
          locked
          buildingId={userData?.buildingId}
          onCheckAccess={checkAccess}
          checkingAccess={checking}
        />
      </main>
    </div>
  );
}
