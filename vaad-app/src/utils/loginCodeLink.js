/** Reads ?code=.. (and &as=tenant) from the link in the login-code e-mail; null when it is not a usable link. */
export const parseLoginCodeLink = (search) => {
  const params = new URLSearchParams(search);
  const code = (params.get('code') || '').trim();
  return /^\d{6}$/.test(code) ? { code, tenant: params.get('as') === 'tenant' } : null;
};
