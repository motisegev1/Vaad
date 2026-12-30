import React from 'react';
import { Icon } from '../../components/ui/kit';
import { CHOICES } from './meetingLabels';

const SELECTED = {
  For: 'bg-light-positive text-light-on-positive border-light-positive',
  Against: 'bg-light-error text-light-on-error border-light-error',
  Abstain: 'bg-light-on-surface-variant text-white border-light-on-surface-variant',
};

/** בעד / נגד / נמנע. Voting again changes the vote while the item is open. */
export default function VoteButtons({ value, onVote, disabled, label }) {
  return (
    <div role="group" aria-label={`הצבעה: ${label}`} className="grid grid-cols-3 gap-gutter-sm">
      {CHOICES.map((c) => (
        <button key={c.value} type="button" aria-pressed={value === c.value} disabled={disabled} onClick={() => onVote(c.value)}
          className={`min-h-[44px] px-gutter-sm rounded border inline-flex items-center justify-center gap-gutter-xs font-label text-label-lg transition-colors duration-state-change disabled:cursor-not-allowed ${
            value === c.value ? SELECTED[c.value] : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50'}`}>
          <Icon name={c.icon} />{c.label}
        </button>
      ))}
    </div>
  );
}
