import React, { useState } from 'react';
import { Button, Dialog, Icon } from '../../components/ui/kit';
import { CheckStatusBadge, checkIdOf, checksOf, ils } from '../Payments/PaymentsView';
import { balanceOf, displayDate, isOverdue, purposeOf, statusOf } from './oneTimeData';
import StatusTag from './StatusTag';

const Num = ({ children, className = '' }) => <span dir="ltr" className={`inline-block tabular-nums ${className}`}>{children}</span>;

const Metric = ({ label, value, note, tone = '' }) => (
  <div className="min-w-0 px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-lowest flex flex-col gap-[2px]">
    <dt className="font-label text-label-md text-light-on-surface-variant">{label}</dt>
    <dd className={`m-0 font-headline text-title-lg ${tone}`}>
      <Num>{value}</Num>
      {note && <span className="block font-label text-label-sm">{note}</span>}
    </dd>
  </div>
);

const Fact = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="font-label text-label-sm text-light-on-surface-variant">{label}</dt>
    <dd className="m-0 font-label text-label-lg break-words">{children}</dd>
  </div>
);

/** One row: what is owed, and its payments with their receipts and checks. The actions resolve after the data was reloaded. */
export default function RowDetailsDialog({ row, onEditCollection, onRemoveCollection, onRecord, onReceipt, onCancelPayment, onCheckStatus, onClose }) {
  const [busy, setBusy] = useState('');
  const run = async (key, action) => {
    setBusy(key);
    try { await action(); } finally { setBusy(''); }
  };
  const balance = balanceOf(row);
  const status = statusOf(row);
  const late = isOverdue(row);

  return (
    <Dialog
      title={purposeOf(row)}
      badge={<StatusTag status={status} label={status === 'unpaid' ? 'ממתין' : undefined} />}
      subtitle={[`דירה ${row.apartmentNumber}`, row.tenantName].filter(Boolean).join(' • ')}
      icon="request_quote"
      size="sm:max-w-2xl"
      onClose={onClose}
      closeDisabled={!!busy}
      footer={(
        <>
          {onRemoveCollection && (
            <Button data-edit variant="dangerOutline" icon="delete" className="ml-auto" disabled={!!busy} onClick={() => run('collection', onRemoveCollection)}>מחיקת הגבייה</Button>
          )}
          <Button variant="outline" disabled={!!busy} onClick={onClose}>סגירה</Button>
          {onEditCollection && <Button data-edit icon="edit" disabled={!!busy} onClick={onEditCollection}>עריכת הגבייה</Button>}
        </>
      )}
    >
      <div className="flex flex-col gap-gutter-lg">
        <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
          <Metric label="סכום לחיוב" value={ils(row.amount)} />
          <Metric label="שולם" value={ils(row.paid)} tone={row.paid > 0 ? 'text-light-on-positive-soft' : ''} />
          <Metric label="יתרה לתשלום" value={ils(balance)} tone={balance > 0 ? 'text-light-error' : ''} />
          <Metric label="תאריך יעד" value={displayDate(row.dueDate) || '—'} note={late && 'באיחור'} tone={late ? 'text-light-error' : ''} />
        </dl>

        <section aria-label="תשלומים" className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="min-w-0">
              <h4 className="m-0 flex items-center gap-gutter-sm font-title text-title-md">
                תשלומים
                <span className="min-w-[22px] px-[6px] py-[2px] rounded-full bg-light-surface-container text-center font-label text-label-sm text-light-on-surface-variant tabular-nums">{row.payments.length}</span>
              </h4>
              <p className="m-0 text-body-md text-light-on-surface-variant">התשלומים שנרשמו לדירה בגבייה זו</p>
            </div>
            {balance > 0 && <Button data-edit variant="outline" icon="payments" iconClassName="text-light-primary" className="shrink-0" disabled={!!busy} onClick={onRecord}>תעד תשלום</Button>}
          </div>

          {row.payments.length === 0 && (
            <div className="p-gutter-lg rounded-md border border-dashed border-light-outline-variant flex items-center justify-center gap-gutter-sm text-body-md text-light-on-surface-variant">
              <Icon name="receipt_long" /> עוד לא נרשם תשלום.
            </div>
          )}
          {row.payments.map((payment) => (
            <article key={payment.paymentID} className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
              <dl className="m-0 p-gutter-md grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
                <Fact label="סכום"><Num className="font-headline text-title-md">{ils(payment.amount)}</Num></Fact>
                <Fact label="אמצעי תשלום">{payment.paymentMethod}</Fact>
                <Fact label="תאריך"><Num>{displayDate(payment.date)}</Num></Fact>
                <Fact label="מספר קבלה"><Num>#{payment.paymentID}</Num></Fact>
              </dl>
              {checksOf(payment).map((check) => {
                const cleared = check.status === 'cleared';
                const key = `check-${checkIdOf(check)}`;
                return (
                  <div key={key} className="mx-gutter-md py-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm text-body-md">
                    <span className="flex flex-wrap items-center gap-gutter-sm">
                      <span>צ׳ק <Num>{check.checkNumber}</Num> • <Num>{ils(check.amount)}</Num> • פירעון <Num>{displayDate(check.dueDate)}</Num></span>
                      <CheckStatusBadge cleared={cleared} />
                    </span>
                    <Button data-edit variant="outline" loading={busy === key} disabled={!!busy} onClick={() => run(key, () => onCheckStatus(check, cleared ? 'pending' : 'cleared'))}>
                      {cleared ? 'סמן כלא נפרע' : 'סמן כנפרע'}
                    </Button>
                  </div>
                );
              })}
              <div className="px-gutter-md py-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-end gap-gutter-sm">
                <Button data-edit variant="dangerOutline" icon="delete" loading={busy === payment.paymentID} loadingText="מבטל..." disabled={!!busy}
                  onClick={() => run(payment.paymentID, () => onCancelPayment(payment))}>ביטול תשלום</Button>
                <Button variant="outline" icon="receipt_long" iconClassName="text-light-primary" disabled={!!busy} onClick={onReceipt}>צפייה בקבלה</Button>
              </div>
            </article>
          ))}
        </section>
      </div>
    </Dialog>
  );
}
