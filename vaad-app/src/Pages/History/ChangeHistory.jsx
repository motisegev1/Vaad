import React, { useCallback, useEffect, useState } from 'react';
import { enhancedTokenManager } from '../../utils/enhancedTokenManager';
import { getBuildingAuditLog, restoreAuditEntry } from '../../Fetch/fetchAuditLog';
import { EmptyState } from '../../components/ui/kit';
import ChangeHistoryView from './ChangeHistoryView';

// Change history of the selected building (managers / vaad members; the API enforces it).
const currentBuildingId = () => enhancedTokenManager.getUserData()?.buildingId || null;

export default function ChangeHistory() {
  const [buildingId, setBuildingId] = useState(currentBuildingId);

  useEffect(() => {
    const onChange = () => setBuildingId(currentBuildingId());
    window.addEventListener('buildingChanged', onChange);
    window.addEventListener('userDataChanged', onChange);
    return () => {
      window.removeEventListener('buildingChanged', onChange);
      window.removeEventListener('userDataChanged', onChange);
    };
  }, []);

  const loadPage = useCallback((params) => getBuildingAuditLog(buildingId, params), [buildingId]);

  if (!buildingId) {
    return (
      <div className="tw p-section" dir="rtl">
        <EmptyState icon="apartment" text="יש לבחור בניין כדי לצפות בהיסטוריית השינויים" />
      </div>
    );
  }

  return <ChangeHistoryView loadPage={loadPage} restore={restoreAuditEntry} reloadKey={buildingId} />;
}
