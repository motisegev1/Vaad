/** Reads ?email=..&code=.. from the link in the login-code e-mail; null when it is not a usable link. */
export const parseLoginCodeLink = (search) => {
  const params = new URLSearchParams(search);
  const email = (params.get('email') || '').trim();
  const code = (params.get('code') || '').trim();
  return email.includes('@') && /^\d{6}$/.test(code) ? { email, code, tenant: params.get('as') === 'tenant' } : null;
};
