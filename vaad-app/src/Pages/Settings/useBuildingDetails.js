import { useCallback, useEffect, useRef, useState } from 'react';
import { getBuildingById, updateBuilding } from '../../Fetch/fetchBuilding';
import { getUserBuildings } from '../../Fetch/fetchUser';

// Building details for the settings screen (building card + bank card).
// Loading logic is the one EditBuilding used: the user's current building from getUserBuildings
// (with localStorage fallbacks), then bank fields + create date from getBuildingById.
// save(values) always sends the FULL building, so saving one card never wipes the other card's fields.

export const EMPTY_BUILDING = {
  address: '',
  city: '',
  addressNumber: '',
  numFloors: '',
  numApartments: '',
  zipCode: '',
  accountNumber: '',
  bankNumber: '',
  bankName: '',
  bankAccountName: '',
  createDate: '',
};

const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}') || {};
  } catch {
    return {};
  }
};

// "Herzl 12, Tel Aviv" -> { street: 'Herzl', number: '12', city: 'Tel Aviv' }
function parseAddress(fullAddress) {
  if (!fullAddress) return { street: '', number: '', city: '' };
  const parts = fullAddress.split(',');
  if (parts.length === 2) {
    const streetPart = parts[0].trim();
    const city = parts[1].trim();
    const words = streetPart.split(' ');
    const last = words[words.length - 1];
    if (/^\d+$/.test(last)) return { street: words.slice(0, -1).join(' '), number: last, city };
    return { street: streetPart, number: '', city };
  }
  return { street: fullAddress, number: '', city: '' };
}

const pick = (...values) => values.find((v) => v !== undefined && v !== null && v !== '') ?? '';

async function loadBuilding() {
  const user = readStoredUser();
  const selected = user.selectedBuildingInfo || {};
  const cached = user.currentBuilding || {};
  let info = { ...EMPTY_BUILDING };
  let buildingId = null;

  try {
    const buildings = await getUserBuildings(user.userId);
    if (buildings && buildings.length > 0) {
      const b = buildings.find((x) => x.buildingId === user.buildingId || x.buildingID === user.buildingId) || buildings[0];
      const parsed = parseAddress(b.address || b.Address || '');
      info = {
        ...info,
        address: pick(parsed.street, b.street, b.Street, selected.address),
        city: pick(parsed.city, b.city, b.City, selected.city),
        addressNumber: pick(parsed.number, b.addressNumber, b.AddressNumber, selected.addressNumber),
        numFloors: pick(b.numFloors, b.NumFloors, b.floors, b.Floors, selected.numFloors, cached.numFloors),
        numApartments: pick(b.numApartments, b.NumApartments, b.apartments, b.Apartments, selected.numApartments, cached.numApartments),
        zipCode: pick(b.zipCode, b.ZipCode, selected.zipCode),
        createDate: pick(b.createDate, b.CreateDate),
      };
      buildingId = b.buildingId || b.buildingID || b.BuildingID;
    }
  } catch {
    // Fallback: the building cached in localStorage
    if (user.selectedBuildingInfo || user.currentBuilding) {
      info = {
        ...info,
        address: pick(selected.address),
        city: pick(selected.city),
        addressNumber: pick(selected.addressNumber),
        numFloors: pick(selected.numFloors, selected.NumFloors, selected.floors, cached.numFloors, cached.NumFloors, cached.floors),
        numApartments: pick(selected.numApartments, selected.NumApartments, selected.apartments, cached.numApartments, cached.NumApartments, cached.apartments),
        zipCode: pick(selected.zipCode),
        accountNumber: pick(selected.accountNumber),
        bankNumber: pick(selected.bankNumber),
        bankName: pick(selected.bankName),
        bankAccountName: pick(selected.bankAccountName),
        createDate: pick(selected.createDate, selected.CreateDate),
      };
      buildingId = user.buildingId || user.buildingID;
    }
  }

  // Bank fields and create date come from the full building record
  if (buildingId) {
    try {
      const full = await getBuildingById(buildingId);
      if (full) {
        info.accountNumber = pick(full.accountNumber, full.AccountNumber);
        info.bankNumber = pick(full.bankNumber, full.BankNumber);
        info.bankName = pick(full.bankName, full.BankName);
        info.bankAccountName = pick(full.bankAccountName, full.BankAccountName);
        info.createDate = pick(full.createDate, full.CreateDate, info.createDate);
      }
    } catch {
      // keep what we have
    }
  }

  return { info, buildingId };
}

export function validateBuildingDetails(values) {
  const errors = {};
  if (!values.numFloors || Number.isNaN(Number(values.numFloors)) || Number(values.numFloors) <= 0) {
    errors.numFloors = 'מספר קומות חייב להיות מספר חיובי';
  }
  if (!values.numApartments || Number.isNaN(Number(values.numApartments)) || Number(values.numApartments) <= 0) {
    errors.numApartments = 'מספר דירות חייב להיות מספר חיובי';
  }
  return errors;
}

export function validateBankDetails(values) {
  const errors = {};
  if (values.accountNumber && !/^\d{6,20}$/.test(values.accountNumber)) {
    errors.accountNumber = 'מספר חשבון חייב להכיל 6-20 ספרות בלבד';
  }
  if (values.bankNumber && !/^\d{3}$/.test(values.bankNumber)) {
    errors.bankNumber = 'מספר סניף חייב להיות בדיוק 3 ספרות';
  }
  return errors;
}

export default function useBuildingDetails() {
  const [data, setData] = useState(EMPTY_BUILDING);
  const [buildingId, setBuildingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadedOnce = useRef(false);

  // Skeleton only on the first load; later reloads (building switch, after save) update in place.
  const reload = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    setError('');
    try {
      const { info, buildingId: id } = await loadBuilding();
      setData(info);
      setBuildingId(id);
      loadedOnce.current = true;
    } catch {
      setError('שגיאה בטעינת פרטי הבניין');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  // Building switched in the header
  useEffect(() => {
    window.addEventListener('buildingChanged', reload);
    return () => window.removeEventListener('buildingChanged', reload);
  }, [reload]);

  // Throws on failure (the card shows the message). `values` are merged over the current data.
  const save = useCallback(async (values) => {
    if (!buildingId) throw new Error('לא נמצא מזהה בניין');
    const next = { ...data, ...values };
    const current = await getBuildingById(buildingId);
    const trim = (v) => (typeof v === 'string' ? v.trim() : v);

    await updateBuilding(buildingId, {
      BuildingID: buildingId,
      CreateDate: next.createDate || current?.CreateDate || current?.createDate || new Date().toISOString(),
      // Address fields are fixed: always the stored values
      Address: current?.Address || current?.address || data.address,
      City: current?.City || current?.city || data.city,
      AddressNumber: current?.AddressNumber || current?.addressNumber || data.addressNumber,
      NumFloors: parseInt(next.numFloors, 10),
      NumApartments: parseInt(next.numApartments, 10),
      ZipCode: trim(next.zipCode) || current?.ZipCode || current?.zipCode || '',
      AccountNumber: trim(next.accountNumber) || null,
      BankNumber: trim(next.bankNumber) || null,
      BankName: trim(next.bankName) || null,
      BankAccountName: trim(next.bankAccountName) || null,
    });

    setData(next);

    // Keep the cached building in localStorage in sync and tell the rest of the app
    const user = readStoredUser();
    if (user && Object.keys(user).length) {
      localStorage.setItem('user', JSON.stringify({ ...user, selectedBuildingInfo: { ...user.selectedBuildingInfo, ...next } }));
      setTimeout(() => window.dispatchEvent(new CustomEvent('buildingChanged')), 100);
    }
  }, [buildingId, data]);

  return { data, buildingId, loading, error, save, reload };
}
