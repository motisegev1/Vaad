import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon, Spinner } from './kit';
import SearchableSelect from './SearchableSelect';
import { isEmptyCell, rowHasData } from './useSpreadsheetImport';

/*
 * The one dialog for importing an Excel / CSV file: file -> header row + preview -> column mapping -> results.
 *   const imp = useSpreadsheetImport(FIELDS);
 *   <ImportDialog imp={imp} title="..." fields={FIELDS} guide={{ required: [...], optional: [...] }}
 *     mappingNote="..." canImport={...} importLabel="ייבוא 3 הוצאות" onImport={...} onTemplate={...} onClose={...}
 *     createdTitle="הוצאות שנוצרו" renderSuccess={(r) => ({ title, lines: [] })} renderError={(e) => ({ title, lines: [] })} />
 * Field: { key, label, required?, hint?, emptyText?, format?(text), hiddenInPreview? }.
 *   emptyText / format - what the step 3 preview shows for an empty cell / instead of the cell's text.
 * The caller runs the import: imp.setStep(4), imp.setProgress, then imp.setResults({ success, errors }) and imp.setStep(5).
 * Every item of errors has `error` (the reason shown to the user).
 */

const PREVIEW_ROWS = 10;
const PREVIEW_COLUMNS = 8;

const STEPS = ['בחירת קובץ', 'שורת כותרות ותצוגה מקדימה', 'התאמת עמודות וייבוא'];

// Phones, dates, amounts and e-mails keep their left-to-right order on one line; long texts are cut
const isLtrText = (text) => /^[+\-₪$]?\d[\d\s()+\-./:,%₪$]*$/.test(text) || /^\S+@\S+$/.test(text);

/** Text that is read left to right (phone, date, amount) inside a Hebrew line. */
export const Ltr = ({ children }) => <bdi dir="ltr" className="whitespace-nowrap tabular-nums">{children}</bdi>;

const CellText = ({ value }) => {
  if (isEmptyCell(value)) return <span className="text-light-outline">ריק</span>;
  const text = String(value);
  return (
    <span dir={isLtrText(text) ? 'ltr' : undefined} title={text} className="inline-block align-middle max-w-full md:max-w-[13rem] truncate whitespace-nowrap text-right tabular-nums">
      {text}
    </span>
  );
};

const Stepper = ({ active, finished, enabled, locked, onSelect }) => (
  <nav aria-label="שלבי הייבוא" className="shrink-0 px-gutter-sm sm:px-gutter-xl py-gutter-md border-b border-light-outline-variant bg-light-surface-container-low/50">
    <ol className="grid grid-cols-3 gap-gutter-xs">
      {STEPS.map((label, i) => {
        const step = i + 1;
        const done = step < active || finished;
        const current = step === active && !finished;
        return (
          <li key={label} className="min-w-0">
            <button
              type="button"
              onClick={() => onSelect(step)}
              disabled={locked || !enabled[step]}
              aria-current={step === active ? 'step' : undefined}
              className={`w-full h-full flex flex-col sm:flex-row items-center sm:justify-center gap-gutter-xs sm:gap-gutter-sm p-gutter-xs rounded font-label text-label-sm sm:text-label-lg text-center sm:text-start enabled:hover:bg-light-surface-container-high focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
                current ? 'text-light-on-surface' : done ? 'text-light-on-primary-soft' : 'text-light-on-surface-variant'
              }`}
            >
              <span className={`w-6 h-6 shrink-0 rounded-full inline-flex items-center justify-center text-label-md tabular-nums ${
                current ? 'bg-light-primary text-light-on-primary' : done ? 'bg-light-primary-soft text-light-on-primary-soft' : 'bg-light-surface-container-high text-light-on-surface-variant'
              }`}>
                {done ? <Icon name="check" className="text-[16px]" /> : step}
              </span>
              <span>{label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  </nav>
);

const GuideColumn = ({ icon, title, items, className = '' }) => (
  <div className={`min-w-0 p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-xs ${className}`}>
    <h3 className="flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface">
      <Icon name={icon} className="text-light-primary" />
      {title}
    </h3>
    <ul className="flex flex-col gap-gutter-xs text-body-md text-light-on-surface-variant">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  </div>
);

const FileBar = ({ file, stats, children }) => (
  <div className="shrink-0 p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low/50 flex flex-col sm:flex-row sm:items-center gap-gutter-md">
    <div className="min-w-0 flex-1 flex items-center gap-gutter-sm">
      <Icon name="description" className="text-[24px] text-light-primary shrink-0" />
      <div className="min-w-0">
        <div className="truncate font-label text-label-lg" title={file?.name}><bdi>{file?.name}</bdi></div>
        <div className="text-body-md text-light-on-surface-variant tabular-nums">{stats.map(([label, value]) => `${label}: ${value}`).join(' · ')}</div>
      </div>
    </div>
    {children}
  </div>
);

const ResultCount = ({ icon, label, value, className }) => (
  <div className={`p-gutter-md rounded-md flex items-center gap-gutter-sm ${className}`}>
    <Icon name={icon} className="text-[24px]" />
    <span className="font-headline text-headline-md tabular-nums">{value}</span>
    <span className="font-label text-label-lg">{label}</span>
  </div>
);

const ResultList = ({ title, children }) => (
  <section className="flex flex-col gap-gutter-sm min-w-0">
    <h3 className="font-title text-title-md">{title}</h3>
    <ul className="rounded-md border border-light-outline-variant divide-y divide-light-outline-variant text-body-md">{children}</ul>
  </section>
);

const ResultItem = ({ title, lines = [], error }) => (
  <li className="p-gutter-md flex flex-col gap-gutter-xs min-w-0">
    <span className="font-semibold break-words">{title}</span>
    {lines.filter(Boolean).map((line, i) => <span key={i} className="text-light-on-surface-variant break-words">{line}</span>)}
    {error && <span className="text-light-error break-words whitespace-pre-line">{error}</span>}
  </li>
);

export default function ImportDialog({
  imp, title, fields, guide, mappingNote, canImport, importLabel, importIcon = 'upload', importingLabel = 'מייבא נתונים...',
  onImport, onTemplate, onClose, createdTitle, renderSuccess, renderError,
}) {
  const {
    step: currentStep, setStep: setCurrentStep, file, isReading, loadFile, reset,
    rawData, headerRowIndex, selectHeaderRow, headers, excelData, columnMapping, setColumnMapping, columnOf, progress, results,
  } = imp;
  const [isDragging, setIsDragging] = useState(false);
  const id = useId();
  const busy = currentStep === 4;

  // ESC closes the dialog (not in the middle of an import, and not while a dropdown is open); the page behind is locked
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || busy || e.defaultPrevented || document.querySelector('[data-ui-popover]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, busy]);

  const canPreview = rawData.length > 0;
  const canMap = headers.some(Boolean) && excelData.length > 0;
  const activeStep = Math.min(currentStep, 3); // the progress and results screens belong to step 3
  const stepEnabled = { 1: true, 2: canPreview, 3: canPreview && canMap };

  const previewRows = rawData.slice(0, PREVIEW_ROWS);
  const columnCount = Math.max(0, ...previewRows.map((row) => row.length));
  const shownColumns = Array.from({ length: Math.min(columnCount, PREVIEW_COLUMNS) }, (_, i) => i);
  const mappedFields = fields
    .filter((f) => !f.hiddenInPreview && columnMapping[f.key])
    .map((f) => ({ ...f, index: columnOf(f.key) }));
  const mappedValue = (row, field) => {
    const value = row[field.index] || '';
    return (value && field.format ? field.format(value) : value) || field.emptyText || 'לא צוין';
  };

  const onChoose = (e) => {
    const chosen = e.target.files[0];
    e.target.value = ''; // the same file can be chosen again after it was corrected
    loadFile(chosen);
  };
  const onDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    loadFile(e.dataTransfer.files[0]);
  };

  return createPortal(
    <div className="tw fixed inset-0 z-[1000] flex items-stretch sm:items-center justify-center bg-light-inverse-surface/50 sm:p-gutter-lg" dir="rtl">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}title`}
        className="w-full min-w-0 sm:max-w-5xl h-full sm:h-auto sm:max-h-[92vh] bg-light-surface-container-lowest sm:rounded-lg sm:border border-light-outline-variant overflow-hidden flex flex-col font-body text-light-on-surface"
      >
        <header className="shrink-0 px-gutter-lg sm:px-gutter-xl py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <Icon name="upload_file" className="text-[26px] text-light-primary shrink-0" />
            <h2 id={`${id}title`} className="font-headline text-title-md sm:text-title-lg text-light-on-surface">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="סגור חלון"
            className="w-9 h-9 shrink-0 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low inline-flex items-center justify-center disabled:opacity-50"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <Stepper active={activeStep} finished={currentStep === 5} enabled={stepEnabled} locked={currentStep > 3} onSelect={setCurrentStep} />

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg">
          {/* Step 1: file */}
          {currentStep === 1 && (
            <>
              <section className="grid grid-cols-2 rounded-md border border-light-outline-variant bg-light-surface-container-low/50">
                <GuideColumn icon="check_circle" title="שדות חובה" items={guide.required} />
                <GuideColumn
                  icon="add_circle"
                  title="שדות אופציונליים"
                  className="border-s border-light-outline-variant"
                  items={guide.optional}
                />
              </section>

              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false); }}
                onDrop={onDrop}
              >
                <input type="file" accept=".csv,.xlsx,.xls" onChange={onChoose} disabled={isReading} className="sr-only peer" id={`${id}file`} />
                <label
                  htmlFor={`${id}file`}
                  aria-busy={isReading || undefined}
                  className={`flex flex-col items-center justify-center gap-gutter-xs px-gutter-lg py-section rounded-md border-2 border-dashed text-center cursor-pointer transition-colors duration-state-change hover:border-light-primary hover:bg-light-primary-soft peer-focus-visible:border-light-primary peer-focus-visible:ring-2 peer-focus-visible:ring-light-primary/30 ${
                    isDragging ? 'border-light-primary bg-light-primary-soft' : 'border-light-surface-container-highest bg-light-surface-container-lowest'
                  }`}
                >
                  {isReading ? <Spinner size="lg" decorative /> : <Icon name="cloud_upload" className="text-[40px] text-light-primary" />}
                  <span className="font-title text-title-md">{isReading ? 'קורא את הקובץ...' : 'גררו לכאן קובץ או לחצו לבחירה'}</span>
                  <span className="text-body-md text-light-on-surface-variant">
                    קבצים נתמכים: <bdi dir="ltr">.csv, .xlsx, .xls</bdi>
                  </span>
                </label>
              </div>

              {file && (
                <div className="flex items-center gap-gutter-sm min-w-0 text-body-md text-light-on-surface-variant">
                  <Icon name="description" className="text-light-primary" />
                  <span className="shrink-0">הקובץ שנטען:</span>
                  <bdi className="truncate font-semibold text-light-on-surface">{file.name}</bdi>
                </div>
              )}
            </>
          )}

          {/* Step 2: header row + preview */}
          {currentStep === 2 && (
            <>
              <FileBar file={file} stats={[['שורות בקובץ', rawData.length], ['שורות נתונים', excelData.length]]}>
                <div className="flex items-center gap-gutter-sm">
                  <span className="font-label text-label-lg whitespace-nowrap">שורת כותרות</span>
                  <SearchableSelect
                    value={headerRowIndex + 1}
                    onChange={(e) => selectHeaderRow(parseInt(e.target.value) - 1)}
                    aria-label="שורת כותרות"
                    searchPlaceholder="חיפוש שורה..."
                    className="flex-1 sm:flex-none sm:w-36"
                  >
                    {rawData.map((_, index) => (
                      <option key={index} value={index + 1}>
                        שורה {index + 1}
                      </option>
                    ))}
                  </SearchableSelect>
                </div>
              </FileBar>

              <section className="flex flex-col gap-gutter-sm min-w-0">
                <h3 className="font-title text-title-md">תצוגה מקדימה</h3>

                <div className="hidden md:block rounded-md border border-light-outline-variant overflow-x-auto">
                  <table className="w-full text-right border-collapse text-body-md">
                    <tbody className="divide-y divide-light-outline-variant">
                      {previewRows.map((row, rowIndex) => {
                        const isHeader = rowIndex === headerRowIndex;
                        const Cell = isHeader ? 'th' : 'td';
                        return (
                          <tr key={rowIndex} className={isHeader ? 'bg-light-primary-soft text-light-on-primary-soft' : rowIndex < headerRowIndex ? 'opacity-50' : ''}>
                            <td className="w-px px-gutter-md py-gutter-sm text-label-md font-label tabular-nums whitespace-nowrap text-light-on-surface-variant border-e border-light-outline-variant">
                              {rowIndex + 1}
                              {isHeader && <span className="text-light-on-primary-soft"> · כותרות</span>}
                            </td>
                            {shownColumns.map((i) => (
                              <Cell key={i} className={`px-gutter-md py-gutter-sm whitespace-nowrap text-right ${isHeader ? 'font-semibold' : ''}`}>
                                <CellText value={row[i]} />
                              </Cell>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile: every row is a wrapping line, so nothing scrolls sideways */}
                <ol className="md:hidden rounded-md border border-light-outline-variant divide-y divide-light-outline-variant overflow-hidden">
                  {previewRows.map((row, rowIndex) => {
                    const isHeader = rowIndex === headerRowIndex;
                    return (
                      <li key={rowIndex} className={`flex gap-gutter-sm p-gutter-sm text-body-md ${isHeader ? 'bg-light-primary-soft text-light-on-primary-soft font-semibold' : rowIndex < headerRowIndex ? 'opacity-50' : ''}`}>
                        <span className="shrink-0 w-7 text-center font-label text-label-md leading-5 tabular-nums text-light-on-surface-variant">{rowIndex + 1}</span>
                        <span className="min-w-0 flex-1 flex flex-wrap gap-x-gutter-md gap-y-gutter-xs">
                          {isHeader && <span className="w-full font-label text-label-sm">שורת הכותרות</span>}
                          {shownColumns.filter((i) => !isEmptyCell(row[i])).map((i) => <CellText key={i} value={row[i]} />)}
                          {!rowHasData(row) && <CellText />}
                        </span>
                      </li>
                    );
                  })}
                </ol>

                {(rawData.length > PREVIEW_ROWS || columnCount > PREVIEW_COLUMNS) && (
                  <p className="text-body-md text-light-on-surface-variant">
                    {[
                      rawData.length > PREVIEW_ROWS && `${PREVIEW_ROWS} השורות הראשונות מתוך ${rawData.length}`,
                      columnCount > PREVIEW_COLUMNS && `${PREVIEW_COLUMNS} העמודות הראשונות מתוך ${columnCount}`,
                    ].filter(Boolean).join(' · ')}. הייבוא כולל את כל הקובץ.
                  </p>
                )}
              </section>

              <section className="flex flex-col gap-gutter-sm min-w-0">
                <h3 className="font-title text-title-md">עמודות שזוהו ({headers.filter(Boolean).length})</h3>
                {canMap ? (
                  <ul className="flex flex-wrap gap-gutter-sm">
                    {Array.from(headers, (header, index) => header && (
                      <li key={index} className="max-w-full truncate px-gutter-md h-7 leading-7 rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md">
                        {header}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p role="alert" className="text-body-md text-light-error">
                    {excelData.length === 0 ? 'אין שורות נתונים מתחת לשורה שנבחרה. בחרו שורת כותרות אחרת.' : 'השורה שנבחרה ריקה. בחרו את השורה שבה מופיעים שמות העמודות.'}
                  </p>
                )}
              </section>
            </>
          )}

          {/* Step 3: column mapping */}
          {currentStep === 3 && (
            <>
              <FileBar file={file} stats={[['שורת כותרות', headerRowIndex + 1], ['שורות נתונים', excelData.length]]} />

              <section className="flex flex-col gap-gutter-md">
                <p className="text-body-md text-light-on-surface-variant">
                  לכל שדה בחרו את העמודה המתאימה בקובץ. {mappingNote}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">
                  {fields.map((field) => (
                    <div key={field.key} className="min-w-0 flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg">
                        {field.label}
                        {field.required && <span className="text-light-error"> (חובה)</span>}
                      </span>
                      <SearchableSelect
                        value={columnMapping[field.key]}
                        onChange={(e) => setColumnMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        aria-label={field.label}
                        placeholder="בחר עמודה"
                        searchPlaceholder="חיפוש עמודה..."
                      >
                        <option value="">בחר עמודה</option>
                        {Array.from(headers, (header, index) => header && <option key={index} value={header}>{header}</option>)}
                      </SearchableSelect>
                      {field.hint && <span className="font-label text-label-sm text-light-on-surface-variant">{field.hint}</span>}
                    </div>
                  ))}
                </div>
              </section>

              {mappedFields.length > 0 && (
                <section className="flex flex-col gap-gutter-sm min-w-0">
                  <h3 className="font-title text-title-md">כך ייקלטו השורות הראשונות</h3>
                  <div className="hidden md:block rounded-md border border-light-outline-variant overflow-x-auto">
                    <table className="w-full text-right border-collapse text-body-md">
                      <thead className="bg-light-surface-container-low">
                        <tr>
                          {mappedFields.map((f) => (
                            <th key={f.key} className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap text-right">{f.label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant">
                        {excelData.slice(0, 3).map((row, index) => (
                          <tr key={index}>
                            {mappedFields.map((f) => (
                              <td key={f.key} className="px-gutter-md py-gutter-sm whitespace-nowrap"><CellText value={mappedValue(row, f)} /></td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="md:hidden flex flex-col gap-gutter-sm">
                    {excelData.slice(0, 3).map((row, index) => (
                      <li key={index} className="p-gutter-md rounded-md border border-light-outline-variant grid grid-cols-[auto_minmax(0,1fr)] gap-x-gutter-md gap-y-gutter-xs text-body-md">
                        {mappedFields.map((f) => (
                          <React.Fragment key={f.key}>
                            <span className="text-light-on-surface-variant">{f.label}</span>
                            <CellText value={mappedValue(row, f)} />
                          </React.Fragment>
                        ))}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {/* Importing */}
          {currentStep === 4 && (
            <div className="py-section flex flex-col items-center gap-gutter-lg text-center">
              <Spinner label={importingLabel} />
              <div className="w-full max-w-md h-2 rounded-full bg-light-surface-container-high overflow-hidden">
                <div className="h-full rounded-full bg-light-primary transition-all" style={{ width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%` }} />
              </div>
              <p className="text-body-md text-light-on-surface-variant tabular-nums">
                {progress.current >= excelData.length && progress.total > 0
                  ? 'שולח לשרת...'
                  : `מעבד ${progress.current} מתוך ${progress.total} שורות`}
              </p>
            </div>
          )}

          {/* Results */}
          {currentStep === 5 && (
            <>
              <div className="grid grid-cols-2 gap-gutter-md">
                <ResultCount icon="check_circle" label="נוצרו בהצלחה" value={results.success.length} className="bg-light-primary-soft text-light-on-primary-soft" />
                <ResultCount
                  icon="error"
                  label="שגיאות"
                  value={results.errors.length}
                  className={results.errors.length ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-surface-container-low text-light-on-surface-variant'}
                />
              </div>

              {results.errors.length > 0 && (
                <ResultList title="שורות שלא נקלטו">
                  {results.errors.map((e, index) => <ResultItem key={index} {...renderError(e)} error={e.error} />)}
                </ResultList>
              )}

              {results.success.length > 0 && (
                <ResultList title={createdTitle}>
                  {results.success.map((r, index) => <ResultItem key={index} {...renderSuccess(r)} />)}
                </ResultList>
              )}
            </>
          )}
        </div>

        {currentStep !== 4 && (
          <footer className="shrink-0 px-gutter-lg sm:px-gutter-xl py-gutter-md border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            {currentStep === 1 && (
              <>
                <Button variant="outline" icon="download" onClick={onTemplate}>הורד תבנית CSV לדוגמה</Button>
                {canPreview && <Button onClick={() => setCurrentStep(2)}>המשך</Button>}
              </>
            )}
            {currentStep === 2 && (
              <>
                <Button variant="outline" onClick={() => setCurrentStep(1)}>חזור</Button>
                <Button onClick={() => setCurrentStep(3)} disabled={!canMap}>המשך להתאמת עמודות</Button>
              </>
            )}
            {currentStep === 3 && (
              <>
                <Button variant="outline" onClick={() => setCurrentStep(2)}>חזור</Button>
                <Button icon={importIcon} onClick={onImport} disabled={!canImport}>{importLabel}</Button>
              </>
            )}
            {currentStep === 5 && (
              <>
                <Button variant="outline" icon="upload_file" onClick={reset}>העלאה חדשה</Button>
                <Button onClick={onClose}>סגור</Button>
              </>
            )}
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
}
