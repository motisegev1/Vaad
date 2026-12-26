import { authStorage } from './authStorage';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test('remembered login is kept in localStorage', () => {
  authStorage.start('t1', true);
  authStorage.setItem('user', 'u1');
  sessionStorage.clear(); // the tab was closed
  expect(authStorage.getItem('token')).toBe('t1');
  expect(authStorage.getItem('user')).toBe('u1');
  expect(authStorage.isRemembered()).toBe(true);
});

test('login without "remember me" ends with the tab, also after a refresh and over an older remembered login', () => {
  authStorage.start('old', true);
  authStorage.setItem('user', 'old-user');
  authStorage.start('t1', false);
  authStorage.setItem('user', 'u1');
  authStorage.replaceToken('t2');
  expect(authStorage.getItem('token')).toBe('t2');
  expect(authStorage.getItem('user')).toBe('u1');
  expect(localStorage.length).toBe(0);
  sessionStorage.clear();
  expect(authStorage.getItem('token')).toBeNull();
});

test('refreshing this tab does not touch another remembered login', () => {
  authStorage.start('tab', false);
  localStorage.setItem('token', 'other');
  authStorage.replaceToken('tab2');
  expect(authStorage.getItem('token')).toBe('tab2');
  expect(localStorage.getItem('token')).toBe('other');
});

test('logout clears both', () => {
  authStorage.start('t1', false);
  localStorage.setItem('token', 'other');
  authStorage.clear();
  expect(authStorage.getItem('token')).toBeNull();
});
