import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { detectColumns } from './columnMatching';
import { toast } from './feedback';

export const isEmptyCell = (cell) => cell === undefined || cell === null || cell === '';
export const rowHasData = (row) => !!row && row.some((cell) => !isEmptyCell(cell));

// Excel keeps a date as a day count (45306): written as dd/mm/yyyy, so the preview shows what the user sees in Excel
const datesToText = (sheet) => {
  Object.keys(sheet).forEach((address) => {
    const cell = sheet[address];
    if (address[0] === '!' || cell.t !== 'n' || cell.v < 10000 || !cell.z || !XLSX.SSF.is_date(cell.z)) return;
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(cell.v) * 86400000);
    const pad = (n) => String(n).padStart(2, '0');
    sheet[address] = { t: 's', v: `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}` };
  });
  return sheet;
};

// Rows and columns are counted from A1, also when the data starts further in (the dialog shows Excel's own numbers)
const toRows = (sheet) => {
  if (!sheet['!ref']) return [];
  const { e: end } = XLSX.utils.decode_range(sheet['!ref']);
  return XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: true, range: { s: { r: 0, c: 0 }, e: end } });
};

/** First sheet of a CSV / Excel file as rows of cells. An empty cell may be a hole in its row. */
export const readSpreadsheet = async (file) => {
  if (/\.csv$/i.test(file.name)) {
    // raw keeps the text as typed ("012", "1,500")
    const workbook = XLSX.read(await file.text(), { type: 'string', raw: true });
    return toRows(workbook.Sheets[workbook.SheetNames[0]]);
  }
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellNF: true });
  return toRows(datesToText(workbook.Sheets[workbook.SheetNames[0]]));
};

// Array.from: map() would keep the holes of empty cells
const toText = (row) => Array.from(row || [], (cell) => (isEmptyCell(cell) ? '' : String(cell).trim()));

/** What a field gets from the text of its cell: { value: sent to the server, shown: preview text, error?, isDefault? }. */
export const readField = (field, text) => {
  if (!text) {
    if (field.required) return { value: '', shown: '', error: `חסר ערך: ${field.label}` };
    return { value: field.emptyValue ?? '', shown: field.emptyText || '', isDefault: true };
  }
  const result = field.read ? field.read(text) : { value: text };
  return { ...result, shown: result.error ? text : String(result.shown ?? result.value) };
};

/** The file's rows as they will be saved: [{ row: the file's row number, cells: { [key]: readField() }, values, error, warning }]. */
export const buildRecords = (fields, rows, mapping, checkRow) =>
  rows.map(({ number, cells: texts }) => {
    const cells = {};
    const values = {};
    fields.forEach((field) => {
      const column = mapping[field.key];
      cells[field.key] = readField(field, column === '' ? '' : texts[Number(column)]);
      values[field.key] = cells[field.key].value;
    });
    const errors = fields.map((f) => cells[f.key].error).filter(Boolean);
    const checked = errors.length === 0 && checkRow ? checkRow(values) : null;
    return { row: number, cells, values, error: errors.join(' · ') || checked?.error || null, warning: checked?.warning || null };
  });

/**
 * State of an import dialog (see ImportDialog): the file, its header row and the column chosen for each field.
 * fields: see ImportDialog. Keep them outside the component.
 * oneOf: keys of fields of which at least one must have a column.
 * checkRow(values) -> { error } | { warning } | null: a check that needs the whole row. Memoize it (useCallback).
 * step: 'file' | 'map' | 'importing' | 'results'.
 */
export function useSpreadsheetImport(fields, { oneOf, checkRow } = {}) {
  const [step, setStep] = useState('file');
  const [file, setFile] = useState(null);
  const [isReading, setIsReading] = useState(false);
  const [rawData, setRawData] = useState([]);
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [columnMapping, setColumnMapping] = useState(() => detectColumns(fields, [])); // field key -> column index as text, '' = skip
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [results, setResults] = useState({ success: [], errors: [] });

  const headers = useMemo(() => toText(rawData[headerRowIndex]), [rawData, headerRowIndex]);
  // Rows with data under the header row
  const dataRows = useMemo(
    () => rawData
      .map((row, index) => ({ number: index + 1, cells: toText(row) }))
      .slice(headerRowIndex + 1)
      .filter((row) => rowHasData(row.cells)),
    [rawData, headerRowIndex]
  );
  // Every column that has a name or data
  const columns = useMemo(() => {
    const count = dataRows.reduce((max, row) => Math.max(max, row.cells.length), headers.length);
    return Array.from({ length: count }, (_, index) => ({ index, header: headers[index] || '', sample: dataRows[0]?.cells[index] || '' }))
      .filter(({ index, header }) => header || dataRows.some((row) => row.cells[index]));
  }, [headers, dataRows]);
  const records = useMemo(() => buildRecords(fields, dataRows, columnMapping, checkRow), [fields, dataRows, columnMapping, checkRow]);

  // A new header row means new column names, so the columns are matched again
  const selectHeaderRow = (index, data = rawData) => {
    setHeaderRowIndex(index);
    setColumnMapping(detectColumns(fields, toText(data[index])));
  };
  const autoDetect = () => selectHeaderRow(headerRowIndex);

  // A file that cannot be used leaves the previous one in place
  const loadFile = async (chosen) => {
    if (!chosen || isReading) return;
    if (!/\.(xlsx|xls|csv)$/i.test(chosen.name)) {
      toast.error('סוג קובץ לא נתמך', 'אנא בחר קובץ Excel (.xlsx, .xls) או CSV (.csv)');
      return;
    }
    setIsReading(true);
    try {
      const data = await readSpreadsheet(chosen);
      if (data.filter(rowHasData).length < 2) {
        toast.error('הקובץ ריק', 'הקובץ חייב להכיל לפחות שורת כותרת ושורת נתונים אחת');
        return;
      }
      setFile(chosen);
      setRawData(data);
      selectHeaderRow(data.findIndex(rowHasData), data); // row 1, unless the file starts with empty rows
      setStep('map');
    } catch (error) {
      toast.error('שגיאה בקריאת הקובץ', 'אנא בדוק שהקובץ תקין');
    } finally {
      setIsReading(false);
    }
  };

  const reset = () => {
    setFile(null);
    setRawData([]);
    selectHeaderRow(0, []);
    setResults({ success: [], errors: [] });
    setStep('file');
  };

  // Labels of the mandatory fields that still have no column
  const missing = fields.filter((f) => f.required && columnMapping[f.key] === '').map((f) => f.label);
  if (oneOf && oneOf.every((key) => columnMapping[key] === '')) {
    missing.push(oneOf.map((key) => fields.find((f) => f.key === key).label).join(' או '));
  }

  return {
    step, setStep, file, isReading, loadFile, reset,
    rawData, headerRowIndex, selectHeaderRow, columns, records,
    columnMapping, setColumnMapping, autoDetect, missing, oneOf: oneOf || [],
    progress, setProgress, results, setResults,
  };
}

/** Downloads rows of cells as a CSV file that Excel opens in Hebrew. */
export const downloadCsv = (fileName, rows) => {
  const quote = (cell) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
  const csv = rows.map((row) => row.map(quote).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
