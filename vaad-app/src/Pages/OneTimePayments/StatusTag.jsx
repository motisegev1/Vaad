import React from 'react';
import { STATUS_LABELS } from './oneTimeData';

const TONES = {
  paid: 'bg-light-positive-soft text-light-on-positive-soft',
  partial: 'bg-light-tertiary-container text-light-on-tertiary-container',
  unpaid: 'bg-light-error-container text-light-on-error-container',
};

/** label: another wording for the status */
export default function StatusTag({ status, label = STATUS_LABELS[status] }) {
  return <span className={`inline-flex items-center px-gutter-sm py-[2px] rounded-full font-label text-label-md whitespace-nowrap ${TONES[status]}`}>{label}</span>;
}
