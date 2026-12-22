import React, { useCallback, useMemo } from 'react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import ChangeHistoryView from '../../components/ChangeHistoryView';
import { getAdminAuditLog, restoreAuditEntry } from '../../api';
import { buildingIdOf, buildingLabel, useBuildingSelection } from '../../components/useBuildingSelection';

// Change history of the whole system, with an optional building filter (?building=ID).
export default function AuditLogPage() {
  const { buildings, loading, buildingId, setBuildingId } = useBuildingSelection();

  const buildingOptions = useMemo(
    () => [{ value: '', label: 'כל הבניינים' }, ...buildings.map((b) => ({ value: String(buildingIdOf(b)), label: buildingLabel(b) }))],
    [buildings]
  );

  const loadPage = useCallback(
    (params) => getAdminAuditLog({ ...params, buildingId: buildingId || undefined }),
    [buildingId]
  );

  return (
    <ChangeHistoryView
      showBuilding
      loadPage={loadPage}
      restore={restoreAuditEntry}
      reloadKey={buildingId}
      toolbarExtra={(
        <SearchableSelect
          value={buildingId}
          onValueChange={setBuildingId}
          options={buildingOptions}
          disabled={loading}
          searchable
          searchPlaceholder="חיפוש בניין..."
          noResultsText="לא נמצאו בניינים"
          aria-label="סינון לפי בניין"
          className="w-56"
          triggerClassName="!rounded-full"
        />
      )}
    />
  );
}
