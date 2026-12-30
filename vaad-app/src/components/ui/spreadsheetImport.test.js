import * as XLSX from 'xlsx';
import { columnLetter, detectColumns } from './columnMatching';
import { buildRecords, readSpreadsheet } from './useSpreadsheetImport';
import { TENANT_FIELDS, formatPhone } from '../../Pages/Users/ExcelUpload';
import { EXPENSE_FIELDS } from '../../Pages/Expenses/ExpenseExcelUpload';

const matched = (fields, headers) => Object.fromEntries(
  Object.entries(detectColumns(fields, headers)).filter(([, column]) => column !== '').map(([key, column]) => [key, headers[column]])
);

test('column letters', () => {
  expect([0, 25, 26, 51, 52, 701, 702].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
});

test('tenant headers in Hebrew and in English', () => {
  expect(matched(TENANT_FIELDS, ['שם מלא', 'קומה', "מס' דירה", 'טלפון', 'דוא"ל', 'בעלים / שוכר'])).toEqual({
    tenantName: 'שם מלא', floorNumber: 'קומה', apartmentNumber: "מס' דירה", tenantPhone: 'טלפון', email: 'דוא"ל', relationshipType: 'בעלים / שוכר',
  });
  expect(matched(TENANT_FIELDS, ['Full Name', 'Floor', 'Apartment', 'Mobile', 'E-mail', 'Type'])).toEqual({
    tenantName: 'Full Name', floorNumber: 'Floor', apartmentNumber: 'Apartment', tenantPhone: 'Mobile', email: 'E-mail', relationshipType: 'Type',
  });
});

test("the owner's columns are not taken for the tenant's", () => {
  expect(matched(TENANT_FIELDS, ['טלפון בעלים', 'שם הבעלים', 'שם הדייר', 'טלפון הדייר', 'דירה'])).toEqual({
    ownerPhone: 'טלפון בעלים', ownerName: 'שם הבעלים', tenantName: 'שם הדייר', tenantPhone: 'טלפון הדייר', apartmentNumber: 'דירה',
  });
  expect(matched(TENANT_FIELDS, ['שם הבניין', 'כתובת'])).toEqual({});
});

test('expense headers', () => {
  expect(matched(EXPENSE_FIELDS, ['תאריך', 'פירוט', 'סכום כולל מע"מ', 'סוג הוצאה', 'ספק', 'אופן תשלום', 'מספר חשבונית'])).toEqual({
    date: 'תאריך', description: 'פירוט', amount: 'סכום כולל מע"מ', category: 'סוג הוצאה', vendor: 'ספק', paymentMethod: 'אופן תשלום', invoiceNumber: 'מספר חשבונית',
  });
});

test('expense rows as they are saved', () => {
  const headers = ['תאריך', 'תיאור', 'סכום', 'קטגוריה', 'אמצעי תשלום'];
  const rows = [
    ['31/01/2026', 'תיקון', '₪1,500', 'גינון', 'צ׳ק'],
    ['31/02/2026', '', 'abc'],
    ['1.2.2026', 'חשמל', '80.5'],
  ].map((cells, i) => ({ number: i + 2, cells }));
  const [ok, bad, defaults] = buildRecords(EXPENSE_FIELDS, rows, detectColumns(EXPENSE_FIELDS, headers));
  expect(ok).toMatchObject({ row: 2, error: null, values: { date: '2026-01-31T12:00:00', amount: 1500, category: 'אחר', paymentMethod: "צ'ק", vendor: '' } });
  expect(ok.cells.date.shown).toBe('31/01/2026');
  expect(bad.error).toBe('תאריך לא תקין: "31/02/2026" · חסר ערך: תיאור ההוצאה · סכום לא תקין: "abc"');
  expect(defaults).toMatchObject({ error: null, values: { amount: 80.5, category: 'תחזוקה שוטפת', paymentMethod: 'מזומן' } });
});

test('tenant rows as they are saved', () => {
  const mapping = detectColumns(TENANT_FIELDS, ['שם', 'דירה', 'קומה', 'נייד', 'יחס']);
  const build = (cells) => buildRecords(TENANT_FIELDS, [{ number: 2, cells }], mapping, () => ({ warning: 'w' }))[0];
  expect(build(['דנה', '5', 'קרקע', '521234567', 'שוכרת'])).toMatchObject({ error: null, warning: 'w', values: { floorNumber: 0, tenantPhone: '052-1234567', relationshipType: 'שוכר' } });
  expect(build(['דנה', '5', '']).values).toMatchObject({ floorNumber: '', tenantPhone: '', relationshipType: 'בעלים' });
  expect(build(['דנה', '', '1.5'])).toMatchObject({ warning: null, error: 'קומה חייבת להיות מספר שלם: 1.5 · חסר ערך: מספר דירה' });
});

test('phones', () => {
  expect(['+972-52-123-4567', '0521234567', '31234567', '077-1234567', '12345'].map(formatPhone))
    .toEqual(['052-1234567', '052-1234567', '03-1234567', '077-1234567', null]);
});

test('rows and columns are counted from A1 even when the data starts further in', async () => {
  const sheet = XLSX.utils.aoa_to_sheet([['שם', 'דירה'], ['דנה', 5]], { origin: 'B3' });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'a');
  const data = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  const rows = await readSpreadsheet({ name: 'a.xlsx', arrayBuffer: async () => data });
  expect(rows).toHaveLength(4);
  expect(rows[2][1]).toBe('שם');
  expect(rows[3][2]).toBe(5);
});
