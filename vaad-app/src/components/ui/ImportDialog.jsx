import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon, SheetHandle, Spinner, inputBase } from './kit';
import { columnLetter } from './columnMatching';

/*
 * The one dialog for importing an Excel / CSV file: file -> column mapping with a live preview -> results.
 *   const imp = useSpreadsheetImport(FIELDS, { oneOf, checkRow });
 *   <ImportDialog imp={imp} title="..." fields={FIELDS} importLabel={(count) => `ייבא ${count} הוצאות למערכת`}
 *     onImport={...} onTemplate={...} onClose={...}
 *     createdTitle="הוצאות שנוצרו" renderSuccess={(r) => ({ title, lines: [] })} renderError={(e) => ({ title, lines: [] })} />
 * Field: { key, label, hint?, required?, extra?, sensitive?, aliases?, read?(text), emptyText?, emptyValue? }.
 *   extra - shown only on request, or when a column was matched to it. sensitive - its values are never displayed.
 *   aliases - header names for the automatic matching (see columnMatching).
 *   read(text) -> { value, shown?, error? } - what is saved, how the preview writes it, why the row cannot be imported.
 *   emptyValue / emptyText - what is saved for an empty cell, and how the preview writes it.
 * The caller runs the import on the imp.records that have no error: imp.setStep('importing'), imp.setProgress,
 * then imp.setResults({ success, errors }) and imp.setStep('results'). Every item of errors has `error` (the reason shown).
 */

const PREVIEW_ROWS = 5;
const HEADER_ROW_CHOICES = 50;

// Phones, dates, amounts and e-mails keep their left-to-right order
const isLtrText = (text) => /^[+\-₪$]?\d[\d\s()+\-./:,%₪$]*$/.test(text) || /^\S+@\S+$/.test(text);

/** Text that is read left to right (phone, date, amount) inside a Hebrew line. */
export const Ltr = ({ children }) => <bdi dir="ltr" className="whitespace-nowrap tabular-nums">{children}</bdi>;

const Value = ({ text, className = '' }) => (
  <span dir={isLtrText(text) ? 'ltr' : undefined} title={text} className={`inline-block align-middle max-w-full truncate whitespace-nowrap text-right tabular-nums ${className}`}>
    {text}
  </span>
);

// <option> holds plain text only: the isolate characters keep a phone or a date in its own direction
const isolate = (text) => `\u2068${text}\u2069`;
const cut = (text, max) => (text.length > max ? `${text.slice(0, max)}…` : text);
const columnText = ({ index, header, sample }, hideSample) => {
  const example = hideSample ? 'מוסתר' : sample ? isolate(cut(sample, 24)) : 'ריק';
  return `עמודה ${columnLetter(index)} · ${header ? `"${isolate(cut(header, 40))}"` : 'ללא כותרת'} (לדוגמה: ${example})`;
};

const Select = ({ className = '', children, ...rest }) => (
  <span className={`relative block min-w-0 ${className}`}>
    <select {...rest} className={`${inputBase} appearance-none pl-9 truncate cursor-pointer`}>{children}</select>
    <Icon name="expand_more" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none" />
  </span>
);

const Chip = ({ icon, className, children }) => (
  <span className={`max-w-full min-h-[28px] px-gutter-sm rounded inline-flex items-center gap-gutter-xs font-label text-label-lg ${className}`}>
    {icon && <Icon name={icon} className="text-[16px] shrink-0" />}
    {children}
  </span>
);

// What the first row gives to the field
const LiveValue = ({ field, cell, mapped, missing }) => {
  if (missing) return <Chip icon="error" className="bg-light-error-container text-light-on-error-container">נדרש שיוך</Chip>;
  if (!mapped) return <span className="text-body-md text-light-on-surface-variant">{field.emptyText ? `יישמר: ${field.emptyText}` : 'לא ייובא'}</span>;
  if (!cell) return null;
  if (cell.error) {
    return <Chip icon="warning" className="bg-light-error-container text-light-on-error-container"><span className="truncate" title={cell.error}>{cell.error}</span></Chip>;
  }
  if (cell.isDefault) return <span className="text-body-md text-light-on-surface-variant">ריק{field.emptyText && ` · יישמר: ${field.emptyText}`}</span>;
  return (
    <Chip className="bg-light-primary-soft text-light-on-primary-soft">
      {field.sensitive ? <span aria-label="ערך מוסתר">••••••</span> : <Value text={cell.shown} />}
    </Chip>
  );
};

const PreviewCell = ({ cell, missing }) => {
  if (missing) return <span className="text-light-error">נדרש שיוך</span>;
  if (cell.error) return <span className="text-light-error">{cell.shown ? <Value text={cell.shown} className="md:max-w-[13rem]" /> : 'חסר'}</span>;
  if (cell.isDefault) return <span className="text-light-on-surface-variant">{cell.shown || '—'}</span>;
  return <Value text={cell.shown} className="md:max-w-[13rem]" />;
};

const RowStatus = ({ record }) => {
  const [icon, tone, text] = record.error
    ? ['error', 'text-light-error', record.error]
    : record.warning
      ? ['warning', 'text-light-tertiary', record.warning]
      : ['check_circle', 'text-light-positive', 'תקין'];
  return <span className={`inline-flex items-center gap-gutter-xs whitespace-nowrap ${tone}`}><Icon name={icon} className="text-[16px]" />{text}</span>;
};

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
  imp, title, fields, importLabel, importIcon = 'upload', importingLabel = 'מייבא נתונים...',
  onImport, onTemplate, onClose, createdTitle, renderSuccess, renderError,
}) {
  const {
    step, file, isReading, loadFile, reset, rawData, headerRowIndex, selectHeaderRow, columns, records,
    columnMapping, setColumnMapping, autoDetect, missing, oneOf, progress, results,
  } = imp;
  const [isDragging, setIsDragging] = useState(false);
  const [showExtra, setShowExtra] = useState(false);
  const fileInput = useRef(null);
  const id = useId();
  const busy = step === 'importing';
  const canDrop = step === 'file' || step === 'map';

  // ESC closes the dialog (not in the middle of an import, and not when it closes a dropdown); the page behind is locked
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || busy || e.defaultPrevented || e.target.tagName === 'SELECT') return;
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

  const isMapped = (field) => columnMapping[field.key] !== '';
  const isMissing = (field) => !isMapped(field) && (field.required || (oneOf.includes(field.key) && oneOf.every((key) => columnMapping[key] === '')));
  const shownFields = fields.filter((f) => !f.extra || showExtra || isMapped(f));
  const hiddenCount = fields.length - shownFields.length;
  const mappedCount = shownFields.filter(isMapped).length;
  const previewFields = shownFields.filter((f) => !f.sensitive && (!f.extra || isMapped(f)));
  const sensitiveColumns = fields.filter((f) => f.sensitive && isMapped(f)).map((f) => columnMapping[f.key]);

  const validCount = records.filter((r) => !r.error).length;
  const invalidCount = records.length - validCount;
  const canImport = missing.length === 0 && validCount > 0;

  const onChoose = (e) => {
    const chosen = e.target.files[0];
    e.target.value = ''; // the same file can be chosen again after it was corrected
    loadFile(chosen);
  };
  const dropHandlers = canDrop && {
    onDragOver: (e) => { e.preventDefault(); setIsDragging(true); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false); },
    onDrop: (e) => {
      e.preventDefault();
      setIsDragging(false);
      loadFile(e.dataTransfer.files[0]);
    },
  };

  return createPortal(
    <div className="tw fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-light-inverse-surface/50 sm:p-gutter-lg" dir="rtl">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}title`}
        {...dropHandlers}
        className={`w-full min-w-0 ${step === 'file' ? 'sm:max-w-2xl' : 'sm:max-w-5xl'} h-[95dvh] rounded-t-lg sm:h-auto sm:max-h-[92vh] bg-light-surface-container-lowest sm:rounded-lg sm:border border-light-outline-variant overflow-hidden flex flex-col font-body text-light-on-surface`}
      >
        <SheetHandle onClose={onClose} disabled={busy} />
        <header className="shrink-0 px-gutter-lg sm:px-gutter-xl py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-md">
          <h2 id={`${id}title`} className="min-w-0 font-headline text-title-lg text-light-on-surface">{title}</h2>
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

        <input ref={fileInput} type="file" accept=".csv,.xlsx,.xls" onChange={onChoose} className="hidden" aria-label="בחירת קובץ" />

        {/* The file */}
        {step === 'map' && (
          <div className={`shrink-0 px-gutter-lg sm:px-gutter-xl py-gutter-sm border-b border-light-outline-variant flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-sm transition-colors duration-state-change ${isDragging ? 'bg-light-primary-soft' : 'bg-light-surface-container-low'}`}>
            <div className="min-w-0 basis-full md:basis-0 md:flex-1 flex items-center gap-gutter-sm">
              <Icon name="description" className="text-[22px] text-light-primary shrink-0" />
              <bdi className="truncate font-label text-label-lg" title={file?.name}>{file?.name}</bdi>
              <span className="shrink-0 text-body-md text-light-on-surface-variant tabular-nums">
                {records.length === 1 ? 'שורה אחת' : `${records.length.toLocaleString('he-IL')} שורות`}
              </span>
            </div>
            <label className="flex items-center gap-gutter-sm">
              <span className="font-label text-label-lg whitespace-nowrap">שורת כותרות</span>
              <Select value={headerRowIndex} onChange={(e) => selectHeaderRow(Number(e.target.value))} className="w-28">
                {rawData.slice(0, Math.max(HEADER_ROW_CHOICES, headerRowIndex + 1)).map((_, index) => <option key={index} value={index}>שורה {index + 1}</option>)}
              </Select>
            </label>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Button variant="outline" icon="download" onClick={onTemplate}>הורד תבנית לדוגמה</Button>
              <Button variant="outline" icon="sync" loading={isReading} loadingText="קורא..." onClick={() => fileInput.current.click()}>החלף קובץ</Button>
            </div>
          </div>
        )}

        {/* Mapping: only the fields scroll and the preview stays in view (on a very low screen everything scrolls) */}
        <div className={`scroll-thin flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col ${step === 'map' ? '' : 'p-gutter-lg sm:p-gutter-xl gap-gutter-xl'}`}>
          {step === 'file' && (
            <div className="flex-1 flex flex-col items-center justify-center gap-gutter-md">
              <button
                type="button"
                onClick={() => fileInput.current.click()}
                disabled={isReading}
                aria-busy={isReading || undefined}
                className={`w-full min-h-[240px] flex flex-col items-center justify-center gap-gutter-sm px-gutter-lg py-section rounded-md border-2 border-dashed text-center transition-colors duration-state-change hover:border-light-primary hover:bg-light-primary-soft focus-visible:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary/30 ${
                  isDragging ? 'border-light-primary bg-light-primary-soft' : 'border-light-surface-container-highest bg-light-surface-container-lowest'
                }`}
              >
                {isReading ? <Spinner size="lg" decorative /> : <Icon name="cloud_upload" className="text-[40px] text-light-primary" />}
                <span className="font-title text-title-md">{isReading ? 'קורא את הקובץ...' : 'גררו לכאן קובץ או לחצו לבחירה'}</span>
                <span className="text-body-md text-light-on-surface-variant">Excel או CSV</span>
              </button>
              <Button variant="outline" icon="download" onClick={onTemplate}>הורד תבנית לדוגמה</Button>
            </div>
          )}

          {step === 'map' && (
            <>
              <section className="scroll-thin flex-1 min-h-[180px] overflow-y-auto overflow-x-hidden px-gutter-lg sm:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-md min-w-0">
                <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-sm">
                  <h3 className="font-title text-title-md">שיוך עמודות</h3>
                  <div className="flex-1 min-w-[12rem] flex items-center gap-gutter-sm">
                    <span
                      role="progressbar"
                      aria-label="שדות משויכים"
                      aria-valuemin={0}
                      aria-valuemax={shownFields.length}
                      aria-valuenow={mappedCount}
                      className="w-24 sm:w-32 h-1.5 rounded-full bg-light-surface-container-high overflow-hidden"
                    >
                      <span className="block h-full rounded-full bg-light-primary transition-all" style={{ width: `${(mappedCount / shownFields.length) * 100}%` }} />
                    </span>
                    <span className="text-body-md text-light-on-surface-variant whitespace-nowrap">{mappedCount} מתוך {shownFields.length} שדות משויכים</span>
                  </div>
                  <Button variant="outline" icon="auto_fix_high" onClick={autoDetect}>זהה אוטומטית</Button>
                </div>

                <ul className="shrink-0 rounded-md border border-light-outline-variant divide-y divide-light-outline-variant">
                  {shownFields.map((field) => (
                    <li key={field.key} className="p-gutter-md grid grid-cols-1 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)_minmax(0,4fr)] md:items-center gap-x-gutter-lg gap-y-gutter-sm">
                      <div className="min-w-0 flex flex-col">
                        <span className="flex flex-wrap items-center gap-gutter-sm">
                          <label htmlFor={`${id}${field.key}`} className="font-label text-label-lg">{field.label}</label>
                          {field.required && <span className="px-gutter-sm rounded bg-light-primary-soft text-light-on-primary-soft font-label text-label-md leading-5">שדה חובה</span>}
                        </span>
                        {field.hint && <span className="text-body-md text-light-on-surface-variant">{field.hint}</span>}
                      </div>
                      <Select
                        id={`${id}${field.key}`}
                        value={columnMapping[field.key]}
                        aria-invalid={isMissing(field) || undefined}
                        onChange={(e) => setColumnMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      >
                        <option value="">— אל תייבא שדה זה (דלג) —</option>
                        {columns.map((column) => (
                          <option key={column.index} value={String(column.index)}>{columnText(column, sensitiveColumns.includes(String(column.index)))}</option>
                        ))}
                      </Select>
                      <div className="min-w-0 flex md:justify-end">
                        <LiveValue field={field} cell={records[0]?.cells[field.key]} mapped={isMapped(field)} missing={isMissing(field)} />
                      </div>
                    </li>
                  ))}
                </ul>
                {(hiddenCount > 0 || showExtra) && (
                  <button
                    type="button"
                    onClick={() => setShowExtra((shown) => !shown)}
                    className="self-start inline-flex items-center gap-gutter-xs min-h-[32px] rounded font-label text-label-lg text-light-primary hover:underline focus-visible:ring-2 focus-visible:ring-light-primary/40"
                  >
                    <Icon name={showExtra ? 'expand_less' : 'expand_more'} />
                    {showExtra ? 'הסתר שדות נוספים שלא שויכו' : hiddenCount === 1 ? 'הצג שדה נוסף' : `הצג ${hiddenCount} שדות נוספים`}
                  </button>
                )}
              </section>

              <section className="shrink-0 px-gutter-lg sm:px-gutter-xl py-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm min-w-0">
                <h3 className="font-title text-title-md">כך זה יישמר במערכת</h3>
                {records.length === 0 ? (
                  <p role="alert" className="text-body-md text-light-error">אין שורות נתונים מתחת לשורת הכותרות. בחרו שורת כותרות אחרת.</p>
                ) : (
                  <div className="scroll-thin rounded-md border border-light-outline-variant overflow-auto max-h-[24vh] sm:max-h-[max(120px,calc(50vh-190px))]" tabIndex={0} role="region" aria-label="תצוגה מקדימה">
                    <table className="w-full text-right border-collapse text-body-md">
                      <thead className="sticky top-0 z-10 bg-light-surface-container-low">
                        <tr>
                          {['שורה', ...previewFields.map((f) => f.label), 'מצב'].map((label) => (
                            <th key={label} scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap text-right">{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant">
                        {records.slice(0, PREVIEW_ROWS).map((record) => (
                          <tr key={record.row}>
                            <td className="px-gutter-md py-gutter-sm text-light-on-surface-variant tabular-nums">{record.row}</td>
                            {previewFields.map((f) => (
                              <td key={f.key} className="px-gutter-md py-gutter-sm whitespace-nowrap"><PreviewCell cell={record.cells[f.key]} missing={isMissing(f)} /></td>
                            ))}
                            <td className="px-gutter-md py-gutter-sm">
                              {missing.length > 0 ? <span className="text-light-on-surface-variant whitespace-nowrap">ממתין לשיוך</span> : <RowStatus record={record} />}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {records.length > PREVIEW_ROWS && (
                  <p className="text-body-md text-light-on-surface-variant">{PREVIEW_ROWS} השורות הראשונות מתוך {records.length.toLocaleString('he-IL')}</p>
                )}
              </section>
            </>
          )}

          {busy && (
            <div className="py-section flex flex-col items-center gap-gutter-lg text-center">
              <Spinner label={importingLabel} />
              <div className="w-full max-w-md h-2 rounded-full bg-light-surface-container-high overflow-hidden">
                <div className="h-full rounded-full bg-light-primary transition-all" style={{ width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%` }} />
              </div>
              <p className="text-body-md text-light-on-surface-variant">
                {progress.current > 0 ? `נשמרו ${progress.current} מתוך ${progress.total} שורות` : `שולח ${progress.total} שורות לשרת...`}
              </p>
            </div>
          )}

          {step === 'results' && (
            <>
              <div className="grid grid-cols-2 gap-gutter-md">
                <ResultCount icon="check_circle" label="נוצרו בהצלחה" value={results.success.length} className="bg-light-positive-soft text-light-on-positive-soft" />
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

        {step === 'map' && (
          <footer className="shrink-0 px-gutter-lg sm:px-gutter-xl py-gutter-md border-t border-light-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
            <p role="status" className="min-w-0 text-body-md">
              {missing.length > 0 ? (
                <span className="text-light-error">כדי לייבא יש לשייך עמודה לשדות החובה: {missing.join(', ')}</span>
              ) : invalidCount > 0 && (
                <span className="text-light-error">
                  {validCount === 0 ? 'אין שורות תקינות לייבוא. בדקו את השיוך ואת הנתונים בקובץ.' : invalidCount === 1 ? 'שורה אחת לא תקינה ולא תיובא' : `${invalidCount} שורות לא תקינות ולא ייובאו`}
                </span>
              )}
            </p>
            <Button icon={importIcon} onClick={onImport} disabled={!canImport || isReading} className="shrink-0">{importLabel(canImport ? validCount : records.length)}</Button>
          </footer>
        )}
        {step === 'results' && (
          <footer className="shrink-0 px-gutter-lg sm:px-gutter-xl py-gutter-md border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            <Button variant="outline" icon="upload_file" onClick={reset}>ייבוא קובץ נוסף</Button>
            <Button onClick={onClose}>סגור</Button>
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
}
