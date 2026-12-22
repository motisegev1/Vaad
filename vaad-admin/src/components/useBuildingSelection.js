import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchBuildings } from '../api';

// Building rows from /api/Building/admin/buildings come as { items: [{ buildingID, address, addressNumber, city, numApartments, ... }] }.
export const buildingIdOf = (b) => b?.buildingID ?? b?.buildingId;
export const buildingLabel = (b) => (b ? `${b.address ?? ''} ${b.addressNumber ?? ''}, ${b.city ?? ''}`.trim() : '');

/*
 * A building filter kept in the URL (?building=ID) so the page is linkable, plus the list of all buildings
 * for the picker (change history page).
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
