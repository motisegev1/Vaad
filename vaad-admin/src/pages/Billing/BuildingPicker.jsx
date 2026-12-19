import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { EmptyState } from '../../components/ui/kit';
import { fetchBuildings } from '../../api';

// Building rows from /api/Building/admin/buildings come as { items: [{ buildingID, address, addressNumber, city, numApartments, ... }] }.
export const buildingIdOf = (b) => b?.buildingID ?? b?.buildingId;
export const buildingLabel = (b) => (b ? `${b.address ?? ''} ${b.addressNumber ?? ''}, ${b.city ?? ''}`.trim() : '');

/*
 * The building chosen on a billing page, kept in the URL (?building=ID) so the page is linkable,
 * plus the list of all buildings for the picker.
 */
export function useBuildingSelection() {
  const [searchParams, setSearchParams] = useSearchParams();
  const buildingId = searchParams.get('building') || '';
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchBuildings(1, 1000, '')
      .then((result) => { if (active) setBuildings(Array.isArray(result?.items) ? result.items : []); })
      .catch((err) => { if (active) setError(`טעינת רשימת הבניינים נכשלה: ${err.message}`); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const setBuildingId = useCallback((id) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set('building', String(id));
      else next.delete('building');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const building = useMemo(
    () => buildings.find((b) => String(buildingIdOf(b)) === buildingId),
    [buildings, buildingId]
  );

  return { buildings, loading, error, buildingId, building, setBuildingId };
}

// Searchable building dropdown with a visible label (sits in the page toolbar).
export default function BuildingPicker({ buildings, loading, buildingId, setBuildingId }) {
  const labelId = useId();
  const options = useMemo(
    () => buildings.map((b) => ({
      value: String(buildingIdOf(b)),
      label: buildingLabel(b),
      description: b.numApartments ? `${b.numApartments} דירות` : undefined,
    })),
    [buildings]
  );

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-xs sm:gap-gutter-sm w-full sm:w-auto">
      <span id={labelId} className="font-label text-label-lg text-light-on-surface whitespace-nowrap">בחר בניין</span>
      <SearchableSelect
        value={buildingId}
        onValueChange={setBuildingId}
        options={options}
        disabled={loading}
        placeholder={loading ? 'טוען בניינים...' : '-- בחר בניין --'}
        searchable
        searchPlaceholder="חיפוש בניין..."
        noResultsText="לא נמצאו בניינים"
        aria-labelledby={labelId}
        className="w-full sm:w-80"
        triggerClassName="min-h-[40px]"
      />
    </div>
  );
}

// Card shown until a building is chosen.
export function PickBuildingPrompt({ icon, title, text }) {
  return (
    <div className="rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg">
      <EmptyState icon={icon} text={title}>
        <p className="font-body text-body-md text-light-on-surface-variant max-w-md">{text}</p>
      </EmptyState>
    </div>
  );
}
