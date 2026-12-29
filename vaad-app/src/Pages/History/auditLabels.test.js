import { AUDIT_ACTIONS, ACTION_FILTERS, changeSummary } from './auditLabels';

const removal = { action: 'Removed', entityType: 'UserApartment', changes: [{ field: 'IsActive', old: 'true', new: 'false' }] };

test('a removal has its own label and filter', () => {
  expect(AUDIT_ACTIONS.Removed.label).toBe('הוסר');
  expect(ACTION_FILTERS).toContainEqual({ value: 'Removed', label: 'הוסרו' });
});

test('the summary says where the resident was removed from and whether it can be undone', () => {
  expect(changeSummary({ ...removal, canRestore: true })).toBe('הוסר מהדירה · ניתן לשחזר');
  expect(changeSummary({ ...removal, canRestore: false })).toBe('הוסר מהדירה');
  expect(changeSummary({ ...removal, entityType: 'UserBuilding', canRestore: false })).toBe('הוסר מהבניין');
});

test('an undone removal is not described as an undone delete', () => {
  expect(changeSummary({ ...removal, action: 'Restored' })).toBe('שוחזר מהסרה');
  expect(changeSummary({ action: 'Restored', changes: null })).toBe('שוחזר מהמחיקה');
});
