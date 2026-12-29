/*
 * When the next verification e-mail may be asked for. Kept in localStorage: the user leaves the page to read the mail,
 * and a refresh must not lose the countdown. The server enforces the same wait (LoginCodeService.ResendSeconds).
 */
import { resendTime } from './pendingLogin';

const KEY = 'verificationResend';
const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

export const verificationResend = {
  /** An e-mail went out (or the server said how long is left). Returns the time (ms) from which another may be sent. */
  save(email, seconds) {
    const resendAt = resendTime(seconds);
    localStorage.setItem(KEY, JSON.stringify({ email, resendAt }));
    return resendAt;
  },

  /** 0 when nothing is known about this address. */
  read(email) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      return saved && same(saved.email, email) ? saved.resendAt : 0;
    } catch {
      return 0;
    }
  },
};
