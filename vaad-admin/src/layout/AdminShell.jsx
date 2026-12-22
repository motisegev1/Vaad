import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import BrandIcon from '../components/ui/BrandIcon';
import { Icon } from '../components/ui/kit';
import { useAuth } from '../auth/AuthContext';
import { NAV, SECONDARY_NAV, navTitle } from './nav';
import useIdleLogout from '../hooks/useIdleLogout';
import IdleLogoutDialog from '../components/IdleLogoutDialog';
import { refreshSession } from '../api/http';

const linkClass = ({ isActive }) =>
  `flex items-center gap-gutter-sm px-gutter-md min-h-[40px] rounded-md font-label text-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
    isActive ? 'bg-light-primary-soft text-light-on-primary-soft' : 'text-light-on-sidebar hover:bg-light-sidebar-hover'
  }`;

function NavList({ onNavigate }) {
  return (
    <nav aria-label="ניווט ניהול" className="flex flex-col gap-[2px]">
      {NAV.map((item) => (
        <NavLink key={item.path} to={item.path} end={item.path === '/'} className={linkClass} onClick={onNavigate}>
          <Icon name={item.icon} className="text-[20px]" />
          <span className="truncate">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-gutter-sm min-w-0">
      <BrandIcon size={32} />
      <div className="flex flex-col leading-tight min-w-0">
        <span className="font-headline text-title-lg">וועד AI</span>
        <span className="font-label text-label-sm text-light-on-surface-variant">ניהול מערכת</span>
      </div>
    </div>
  );
}

const secondaryLinkClass = ({ isActive }) =>
  `flex items-center gap-gutter-sm px-gutter-md min-h-[36px] rounded-md font-label text-label-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
    isActive ? 'bg-light-primary-soft text-light-on-primary-soft' : 'text-light-on-surface-variant hover:bg-light-sidebar-hover hover:text-light-on-sidebar'
  }`;

function UserBox({ onNavigate }) {
  const { user, logout } = useAuth();
  return (
    <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-light-sidebar-border">
      {SECONDARY_NAV.map((item) => (
        <NavLink key={item.path} to={item.path} className={secondaryLinkClass} onClick={onNavigate}>
          <Icon name={item.icon} className="text-[18px]" />
          <span className="truncate">{item.label}</span>
        </NavLink>
      ))}
      <div className="flex flex-col min-w-0 px-gutter-xs">
        <span className="font-label text-label-lg truncate">{user?.fullName || 'מנהל מערכת'}</span>
        {user?.email && <span dir="ltr" className="font-mono text-label-sm text-light-on-surface-variant truncate text-right">{user.email}</span>}
      </div>
      <a href="/" className="flex items-center gap-gutter-sm px-gutter-md min-h-[36px] rounded-md font-label text-label-lg text-light-on-sidebar hover:bg-light-sidebar-hover">
        <Icon name="open_in_new" className="text-[20px]" />
        לאפליקציית הוועד
      </a>
      <button type="button" onClick={logout} className="flex items-center gap-gutter-sm px-gutter-md min-h-[36px] rounded-md font-label text-label-lg text-light-error hover:bg-light-error-container/60">
        <Icon name="logout" className="text-[20px]" />
        התנתקות
      </button>
    </div>
  );
}

export default function AdminShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const { endSession } = useAuth();
  // Auto-logout after 10 minutes without activity (60-second warning), synced with the other tabs
  const idle = useIdleLogout({ enabled: true, onLogout: endSession, onStayActive: refreshSession });

  useEffect(() => { setDrawerOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setDrawerOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  return (
    <div dir="rtl" className="h-full flex bg-light-background">
      {/* Desktop sidebar (right side in RTL) */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col gap-gutter-xl p-gutter-lg bg-light-sidebar border-l border-light-sidebar-border">
        <Brand />
        <div className="flex-1 min-h-0 overflow-y-auto"><NavList /></div>
        <UserBox />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-[900] flex" role="dialog" aria-modal="true" aria-label="תפריט">
          <aside className="w-72 max-w-[85vw] h-full flex flex-col gap-gutter-xl p-gutter-lg bg-light-sidebar border-l border-light-sidebar-border shadow-xl">
            <div className="flex items-center justify-between gap-gutter-sm">
              <Brand />
              <button type="button" aria-label="סגור תפריט" onClick={() => setDrawerOpen(false)} className="w-9 h-9 inline-flex items-center justify-center rounded border border-light-outline-variant text-light-on-surface-variant">
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto"><NavList onNavigate={() => setDrawerOpen(false)} /></div>
            <UserBox onNavigate={() => setDrawerOpen(false)} />
          </aside>
          <button type="button" aria-label="סגור תפריט" className="flex-1 bg-light-inverse-surface/50" onClick={() => setDrawerOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top bar */}
        <header className="lg:hidden shrink-0 flex items-center gap-gutter-sm px-gutter-md h-14 border-b border-light-outline-variant bg-light-surface-container-lowest">
          <button type="button" aria-label="פתח תפריט" onClick={() => setDrawerOpen(true)} className="w-10 h-10 inline-flex items-center justify-center rounded border border-light-outline-variant">
            <Icon name="menu" className="text-[22px]" />
          </button>
          <span className="font-title text-title-lg truncate">{navTitle(location.pathname)}</span>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto flex flex-col p-gutter-md sm:p-gutter-xl">
          <Outlet />
        </main>
      </div>
      {idle.warning && (
        <IdleLogoutDialog secondsLeft={idle.secondsLeft} totalSeconds={idle.totalSeconds} onStay={idle.stay} onLogout={idle.logoutNow} />
      )}
    </div>
  );
}
