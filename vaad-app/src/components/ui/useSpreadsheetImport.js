import { useCallback, useState } from 'react';
import * as XLSX from 'xlsx';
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

/** First sheet of a CSV / Excel file as rows of cells. An empty cell may be a hole in its row. */
export const readSpreadsheet = async (file) => {
  if (/\.csv$/i.test(file.name)) {
    // raw keeps the text as typed ("012", "1,500")
    const workbook = XLSX.read(await file.text(), { type: 'string', raw: true });
    return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
  }
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellNF: true });
  return XLSX.utils.sheet_to_json(datesToText(workbook.Sheets[workbook.SheetNames[0]]), { header: 1 });
};

/**
 * State of an import dialog (see ImportDialog): the file, its header row and the column chosen for each field.
 * fields: [{ key, ... }]. Keep it outside the component.
 * step: 1 file, 2 header row + preview, 3 column mapping, 4 importing, 5 results.
 */
export function useSpreadsheetImport(fields) {
  const emptyMapping = () => Object.fromEntries(fields.map((f) => [f.key, '']));
  const [step, setStep] = useState(1);
  const [file, setFile] = useState(null);
  const [isReading, setIsReading] = useState(false);
  const [rawData, setRawData] = useState([]);
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [headers, setHeaders] = useState([]);
  const [excelData, setExcelData] = useState([]); // rows with data under the header row, every cell a trimmed string
  const [rowNumbers, setRowNumbers] = useState([]); // the file's row number of each excelData row
  const [columnMapping, setColumnMapping] = useState(emptyMapping);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [results, setResults] = useState({ success: [], errors: [] });

  // A new header row means new column names, so the chosen columns are cleared
  const selectHeaderRow = (headerIndex, data = rawData) => {
    // Array.from: map() would keep the holes of empty cells
    const text = (row) => Array.from(row || [], (cell) => (isEmptyCell(cell) ? '' : String(cell).trim()));
    const rows = data
      .map((row, index) => ({ number: index + 1, cells: text(row) }))
      .slice(headerIndex + 1)
      .filter((row) => rowHasData(row.cells));
    setHeaderRowIndex(headerIndex);
    setHeaders(text(data[headerIndex]));
    setExcelData(rows.map((row) => row.cells));
    setRowNumbers(rows.map((row) => row.number));
    setColumnMapping(emptyMapping());
  };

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
      selectHeaderRow(0, data);
      setStep(2);
    } catch (error) {
      toast.error('שגיאה בקריאת הקובץ', 'אנא בדוק שהקובץ תקין');
    } finally {
      setIsReading(false);
    }
  };

  const reset = () => {
    setFile(null);
    setRawData([]);
    setHeaders([]);
    setExcelData([]);
    setRowNumbers([]);
    setHeaderRowIndex(0);
    setColumnMapping(emptyMapping());
    setResults({ success: [], errors: [] });
    setStep(1);
  };

  /** Index of the column chosen for a field, -1 when none was chosen. */
  const columnOf = useCallback(
    (key) => (columnMapping[key] ? headers.indexOf(columnMapping[key]) : -1),
    [columnMapping, headers]
  );

  return {
    step, setStep, file, isReading, loadFile, reset,
    rawData, headerRowIndex, selectHeaderRow, headers, excelData, rowNumbers,
    columnMapping, setColumnMapping, columnOf,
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
