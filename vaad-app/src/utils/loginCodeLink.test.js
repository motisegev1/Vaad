import { parseLoginCodeLink } from './loginCodeLink';
import { pendingLogin } from './pendingLogin';

test('reads the code from the link', () => {
  expect(parseLoginCodeLink('?code=012345')).toEqual({ code: '012345', tenant: false });
  expect(parseLoginCodeLink('?code=123456&as=tenant')).toEqual({ code: '123456', tenant: true });
});

test('ignores a plain or broken link', () => {
  ['', '?email=a@test.co.il', '?code=12345', '?code=abcdef'].forEach((s) => expect(parseLoginCodeLink(s)).toBeNull());
});

test('a pending login is found only for its own kind, and not after 30 minutes', () => {
  pendingLogin.save('vaad', { challenge: 'c', label: 'a@test.co.il', rememberMe: false });
  expect(pendingLogin.read('vaad')).toMatchObject({ challenge: 'c', rememberMe: false });
  expect(pendingLogin.read('tenant')).toBeNull();
  const now = Date.now();
  jest.spyOn(Date, 'now').mockReturnValue(now + 31 * 60 * 1000);
  expect(pendingLogin.read('vaad')).toBeNull();
  jest.restoreAllMocks();
});
