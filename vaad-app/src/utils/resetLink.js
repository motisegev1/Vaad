import { isValidEmail } from './formValidation';

/** Reads ?email=..&code=.. from the link in the password-reset e-mail; null when it is not a usable link. */
export const parseResetLink = (search) => {
  const params = new URLSearchParams(search);
  const email = (params.get('email') || '').trim();
  const code = (params.get('code') || '').trim();
  return isValidEmail(email) && /^\d{6}$/.test(code) ? { email, code } : null;
};
