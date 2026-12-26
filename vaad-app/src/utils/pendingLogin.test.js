import { pendingLogin } from './pendingLogin';

const setStandalone = (matches) => { window.matchMedia = () => ({ matches }); };

beforeEach(() => localStorage.clear());

test('the installed app goes on with a waiting login of either kind', () => {
  setStandalone(true);
  expect(pendingLogin.readForInstalledApp()).toBeNull();
  pendingLogin.save('tenant', { challenge: 'c', label: 'a@b.c' });
  expect(pendingLogin.readForInstalledApp().kind).toBe('tenant');
  pendingLogin.save('vaad', { challenge: 'c', label: 'a@b.c' });
  expect(pendingLogin.readForInstalledApp().kind).toBe('vaad');
  pendingLogin.clear();
  expect(pendingLogin.readForInstalledApp()).toBeNull();
});

test('a browser tab does not', () => {
  setStandalone(false);
  pendingLogin.save('vaad', { challenge: 'c', label: 'a@b.c' });
  expect(pendingLogin.readForInstalledApp()).toBeNull();
});
