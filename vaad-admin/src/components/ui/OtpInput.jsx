import React, { useEffect, useRef, useState } from 'react';

export const OTP_LENGTH = 6;
export const isFullOtp = (value) => /^\d{6}$/.test(value);

/*
 * One-time code: six boxes, left to right. Typing moves on, Backspace goes back, and a whole code can be pasted
 * (or filled in by the phone from a message). value: one character per box, a space for an empty box in the middle.
 */
export default function OtpInput({ id, value, onChange, disabled, invalid, describedBy, autoFocus }) {
  const boxes = useRef([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => (value[i] || '').trim());

  const focusBox = (i) => {
    const box = boxes.current[Math.max(0, Math.min(i, OTP_LENGTH - 1))];
    box?.focus();
    box?.select();
  };
  const update = (next) => onChange(next.map((d) => d || ' ').join('').trimEnd());

  // Puts the digits in, from box `start` on; a whole code always fills all the boxes
  const insert = (start, text) => {
    const from = text.length >= OTP_LENGTH ? 0 : start;
    const next = [...digits];
    const added = text.slice(0, OTP_LENGTH - from).split('');
    added.forEach((d, k) => { next[from + k] = d; });
    update(next);
    focusBox(from + added.length);
  };

  const clearBox = (i) => {
    const next = [...digits];
    next[i] = '';
    update(next);
    focusBox(i);
  };

  const handleChange = (i, raw) => {
    let text = raw.replace(/\D/g, '');
    if (!text) {
      if (!raw) clearBox(i);
      return;
    }
    // Typed next to the digit already in the box: the new one replaces it
    if (text.length > 1 && text.length < OTP_LENGTH && digits[i]) text = text.replace(digits[i], '');
    insert(i, text);
  };

  const handleKeyDown = (i, e) => {
    const move = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: OTP_LENGTH - 1 }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      focusBox(move);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      clearBox(digits[i] ? i : Math.max(0, i - 1));
    } else if (e.key === digits[i] && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); // the same digit again changes nothing, so onChange would not move on
      focusBox(i + 1);
    }
  };

  const handlePaste = (i, e) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text');
    const code = text.replace(/\s/g, '').match(/\d{6}/)?.[0] || text.replace(/\D/g, '');
    if (code) insert(i, code);
  };

  return (
    <div dir="ltr" role="group" aria-label="קוד אימות בן 6 ספרות" className="grid grid-cols-6 gap-2">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => { boxes.current[i] = el; }}
          id={i === 0 ? id : `${id}-${i + 1}`}
          type="text"
          dir="ltr"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && i === 0}
          value={digit}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          onFocus={(e) => e.target.select()}
          disabled={disabled}
          aria-label={`ספרה ${i + 1} מתוך 6`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={`min-w-0 w-full h-14 p-0 text-center rounded-md border bg-light-surface-container-lowest font-mono text-headline-md text-light-on-surface tabular-nums focus:outline-none focus:shadow-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/30 disabled:opacity-60 ${invalid ? 'border-light-error' : digit ? 'border-light-primary' : 'border-light-outline'}`}
        />
      ))}
    </div>
  );
}

/** 45 -> "00:45" */
export const formatCountdown = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** Seconds left until `time` (ms). By the clock: phones stop timers while the user is away in the mail app. */
export function useSecondsUntil(time) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const update = () => setTick((n) => n + 1);
    update();
    if (!time || time <= Date.now()) return undefined;
    const timer = setInterval(() => {
      update();
      if (time <= Date.now()) clearInterval(timer);
    }, 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [time]);
  return time ? Math.min(3600, Math.max(0, Math.ceil((time - Date.now()) / 1000))) : 0;
}
