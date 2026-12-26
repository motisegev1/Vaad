import React, { useLayoutEffect, useRef, useState } from 'react';
import { inputBase } from './kit';
import { applyTimeEdit, pastedTime } from '../../utils/timeInput';

/**
 * 24-hour time typed as plain text (HH:MM): no native picker, no AM/PM. Impossible digits never enter the field.
 *   <TimeInput id="start" value={time} onValueChange={setTime} onBlur={check} error={timeError} />
 * The value may be partial while typing: check it with isTime() (utils/timeInput) on blur and before saving.
 */
const TimeInput = React.forwardRef(function TimeInput({ id, value, onValueChange, onBlur, error, className = '', ...rest }, ref) {
  const inner = useRef(null);
  const caret = useRef(null);
  const [, rerender] = useState(0);

  // React moves the caret to the end when it rewrites the value; put it back where the user is typing
  useLayoutEffect(() => {
    if (caret.current === null) return;
    inner.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const edit = (raw, position, deleting) => {
    const next = applyTimeEdit(value, raw, position, deleting);
    caret.current = next.caret;
    rerender((n) => n + 1); // also when the edit was blocked, to restore the caret
    if (next.value !== value) onValueChange(next.value);
  };

  const paste = (e) => {
    e.preventDefault(); // maxLength would cut the text before it is cleaned
    const { selectionStart: start, selectionEnd: end } = e.target;
    const text = pastedTime(e.clipboardData.getData('text'));
    if (text) edit(value.slice(0, start) + text + value.slice(end), start + text.length, false);
  };

  return (
    <div className="tw w-full flex flex-col gap-gutter-xs">
      <input
        {...rest}
        ref={(node) => { inner.current = node; if (typeof ref === 'function') ref(node); else if (ref) ref.current = node; }}
        id={id}
        type="text"
        inputMode="numeric"
        maxLength={5}
        dir="ltr"
        placeholder="HH:MM"
        autoComplete="off"
        value={value}
        onChange={(e) => edit(e.target.value, e.target.selectionStart, (e.nativeEvent.inputType || '').startsWith('delete'))}
        onPaste={paste}
        onBlur={onBlur}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${inputBase} tabular-nums ${error ? '!border-light-error' : ''} ${className}`}
      />
      {error && <p id={`${id}-error`} role="alert" className="font-label text-label-md text-light-error">{error}</p>}
    </div>
  );
});

export default TimeInput;
