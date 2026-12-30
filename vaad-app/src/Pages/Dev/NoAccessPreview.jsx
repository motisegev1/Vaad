import React from 'react';
import { useLocation } from 'react-router-dom';
import { BuildingsErrorNotice, NoAccessNotice } from '../Layout/BuildingsNotice';

/**
 * Development-only page: the notices shown when no building can be opened. Nothing happens on its own here (no logout).
 *   /#/dev/no-access           no permissions, with the countdown stopped
 *   /#/dev/no-access?error     the buildings could not be loaded
 *   /#/dev/no-access?expired   the login expired
 */
export default function NoAccessPreview() {
  const { search } = useLocation();
  const log = (name) => () => console.log('action', name);
  return (
    <div dir="rtl" className="h-screen bg-light-surface">
      {search ? <BuildingsErrorNotice expired={search === '?expired'} onRetry={log('retry')} onLogout={log('logout')} />
        : <NoAccessNotice countdown={5} onLogout={log('logout')} />}
    </div>
  );
}
