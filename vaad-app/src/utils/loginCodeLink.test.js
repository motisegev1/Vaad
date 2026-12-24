import { parseLoginCodeLink } from './loginCodeLink';

test('reads the e-mail and code from the link', () => {
  expect(parseLoginCodeLink(`?email=${encodeURIComponent('a+b@test.co.il')}&code=012345`))
    .toEqual({ email: 'a+b@test.co.il', code: '012345', tenant: false });
  expect(parseLoginCodeLink('?email=a@test.co.il&code=123456&as=tenant').tenant).toBe(true);
});

test('ignores a plain or broken link', () => {
  ['', '?email=a@test.co.il', '?code=123456', '?email=a@test.co.il&code=12345', '?email=a@test.co.il&code=abcdef']
    .forEach((search) => expect(parseLoginCodeLink(search)).toBeNull());
});
