import React from 'react';

/*
 * Clean ring spinner (Vaad AI loading system).
 * A thin ring with a light track and a coloured top segment, turning smoothly.
 *
 *   <Spinner />                              40px, primary, announces "טוען..."
 *   <Spinner size="sm" tone="onPrimary" />   inside a dark (primary) button
 *   <Spinner size="md" label="טוען פרטים" />
 *
 * Inside a button, pass `decorative` (or let <Button loading> do it): the button text already says what is happening.
 */

const SIZES = {
  sm: 'w-4 h-4 border-2', // 16px - buttons, inline status
  md: 'w-6 h-6 border-2', // 24px - small panels
  lg: 'w-10 h-10 border-[3px]', // 40px - page / dialog body
};

const TONES = {
  primary: 'border-light-outline-variant border-t-light-primary dark:border-dark-outline-variant dark:border-t-dark-primary',
  onPrimary: 'border-light-on-primary/30 border-t-light-on-primary',
  error: 'border-light-error/25 border-t-light-error',
  onError: 'border-light-on-error/30 border-t-light-on-error',
};

export default function Spinner({ size = 'lg', tone = 'primary', label = 'טוען...', decorative = false, className = '' }) {
  return (
    <span
      role={decorative ? undefined : 'status'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      className={`inline-block flex-none rounded-full animate-spin-ring motion-reduce:animate-spin-ring-slow ${SIZES[size] || SIZES.lg} ${TONES[tone] || TONES.primary} ${className}`}
    />
  );
}

/*
 * Centered spinner with an optional caption, for dialog bodies and small areas
 * whose content has no meaningful skeleton (e.g. payment / task details while they load).
 */
export function SpinnerBlock({ label = 'טוען...', size = 'lg', className = 'py-section' }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-gutter-md text-center ${className}`} role="status" aria-live="polite">
      <Spinner size={size} decorative />
      {label && <span className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">{label}</span>}
    </div>
  );
}
