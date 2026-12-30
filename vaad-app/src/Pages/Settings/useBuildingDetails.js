import { authStorage } from '../../utils/authStorage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getBuildingById, updateBuilding } from '../../Fetch/fetchBuilding';
import { getUserBuildings } from '../../Fetch/fetchUser';
import { toInt, validateFields } from '../../utils/formValidation';
import { MAX_APARTMENTS, getPlanByApartmentCount } from '../../config/subscriptionPlans';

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
    return JSON.parse(authStorage.getItem('user') || '{}') || {};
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
        info.numFloors = pick(full.numFloors, full.NumFloors, info.numFloors);
        info.numApartments = pick(full.numApartments, full.NumApartments, info.numApartments);
        info.zipCode = pick(full.zipCode, full.ZipCode, info.zipCode);
      }
    } catch {
      // keep what we have
    }
  }

  return { info, buildingId };
}

// `current` = the stored details. The price follows the apartment count, so it can only be raised here (as on the server);
// a building registered above the cap before it existed keeps its size.
export function validateBuildingDetails(values, current) {
  const stored = toInt(current?.numApartments) ?? 0;
  return validateFields(values, {
    numFloors: { label: 'מספר קומות', type: 'int', required: true, min: 0, max: 200 },
    numApartments: { label: 'מספר דירות', type: 'int', required: true, min: 1, max: Math.max(MAX_APARTMENTS, stored),
      maxMessage: `לא ניתן להגדיל את מספר הדירות מעל ${Math.max(MAX_APARTMENTS, stored)}. וועד AI תומכת בבניינים של עד ${MAX_APARTMENTS} דירות.`,
      validate: (v) => (toInt(v) < stored ? `אי אפשר להקטין (רשומות ${stored} דירות). לשינוי יש לפנות לתמיכה.` : null) },
    zipCode: { label: 'מיקוד', maxLength: 10 },
  }).errors;
}

// The plans before and after, when the new apartment count changes the subscription price; otherwise null
export function planChange(values, current) {
  const stored = toInt(current?.numApartments);
  const next = toInt(values.numApartments);
  if (!stored || !next) return null;
  const from = getPlanByApartmentCount(stored);
  const to = getPlanByApartmentCount(next);
  return from.price === to.price ? null : { from, to };
}

export function validateBankDetails(values) {
  // Blank values are allowed (all bank fields are optional); spaces around a value are trimmed on save
  return validateFields(values, {
    accountNumber: { label: 'מספר חשבון', validate: (v) => (/^\d{6,20}$/.test(String(v).trim()) ? null : 'מספר חשבון חייב להכיל 6-20 ספרות בלבד') },
    bankNumber: { label: 'מספר סניף', validate: (v) => (/^\d{3}$/.test(String(v).trim()) ? null : 'מספר סניף חייב להיות בדיוק 3 ספרות') },
    bankName: { label: 'שם הבנק', maxLength: 100 },
    bankAccountName: { label: 'שם בעל החשבון', maxLength: 100 },
  }).errors;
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
      // Text, not a number: a house number can be "12א"
      AddressNumber: String(current?.AddressNumber || current?.addressNumber || data.addressNumber || '').trim(),
      NumFloors: toInt(next.numFloors) ?? toInt(current?.NumFloors ?? current?.numFloors),
      // Only when edited here: a stale number from the bank card must not undo a change made elsewhere
      NumApartments: (toInt(next.numApartments) !== toInt(data.numApartments) ? toInt(next.numApartments) : null)
        ?? toInt(current?.NumApartments ?? current?.numApartments) ?? toInt(data.numApartments),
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
      authStorage.setItem('user', JSON.stringify({ ...user, selectedBuildingInfo: { ...user.selectedBuildingInfo, ...next } }));
      setTimeout(() => window.dispatchEvent(new CustomEvent('buildingChanged')), 100);
    }
  }, [buildingId, data]);

  return { data, buildingId, loading, error, save, reload };
}
