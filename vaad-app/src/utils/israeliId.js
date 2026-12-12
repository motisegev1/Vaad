// Israeli national ID (תעודת זהות) check digit. Client-side check only:
// the ID itself is sent to the server, which stores a hash and never returns it.
export const normalizeIsraeliId = (value) => String(value || '').replace(/\D/g, '');

export const isValidIsraeliId = (value) => {
  const digits = normalizeIsraeliId(value);
  if (digits.length < 5 || digits.length > 9) return false;
  const id = digits.padStart(9, '0');
  if (id === '000000000') return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(id[i]) * ((i % 2) + 1);
    if (d > 9) d -= 9;
    sum += d;
  }
  return sum % 10 === 0;
};
