import { subscriptionToastClosed } from './subscriptionToastClosed';

/*
 * The vaad login (`token`, `user`) in browser storage. Read and write it only through here, never localStorage directly:
 *   "remember me" on  -> localStorage: stays after the browser is closed
 *   "remember me" off -> sessionStorage: this tab only, gone when it is closed
 * A tab with its own session uses that one, even if another tab has a remembered login.
 */
const KEYS = ['token', 'user', 'refreshToken'];

export const authStorage = {
  getItem: (key) => sessionStorage.getItem(key) ?? localStorage.getItem(key),

  /** Updates the value where this login is kept. */
  setItem(key, value) {
    (sessionStorage.getItem('token') !== null ? sessionStorage : localStorage).setItem(key, value);
  },

  removeItem(key) {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  },

  /** A new login: replaces whatever login this browser had. */
  start(token, rememberMe) {
    this.clear();
    (rememberMe ? localStorage : sessionStorage).setItem('token', token);
  },

  /** A refreshed token: wherever the old one is, and nowhere else. */
  replaceToken(token) {
    const old = this.getItem('token');
    [sessionStorage, localStorage].forEach((store) => {
      if (old !== null && store.getItem('token') === old) store.setItem('token', token);
    });
  },

  isRemembered: () => sessionStorage.getItem('token') === null && localStorage.getItem('token') !== null,

  clear() {
    KEYS.forEach((key) => this.removeItem(key));
    localStorage.removeItem('rememberMe'); // written by older versions
    subscriptionToastClosed.clear();
  },
};
