import React from 'react';
import { Icon } from './ui/kit';

const TONES = {
  success: 'bg-light-primary-soft text-light-on-primary-soft border-light-primary/20',
  error: 'bg-light-error-container text-light-on-error-container border-light-error/20',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  info: 'bg-sky-50 text-sky-800 border-sky-200',
  neutral: 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant',
};

// Small status chip: <StatusPill tone="success" icon="check_circle">שולם</StatusPill>
export default function StatusPill({ tone = 'neutral', icon, children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-[3px] px-gutter-sm py-[2px] rounded-full border font-label text-label-md whitespace-nowrap ${TONES[tone] || TONES.neutral} ${className}`}>
      {icon && <Icon name={icon} className="text-[14px]" />}
      {children}
    </span>
  );
}
