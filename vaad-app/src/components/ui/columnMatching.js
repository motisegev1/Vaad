/*
 * Which column of an imported file belongs to which field, by the header names.
 * Field aliases are Hebrew / English header names. One that starts with "=" fits only the whole header
 * ("=שם" does not match "שם הבניין"); the others also match inside a longer header ("סכום" in "סכום כולל מע״מ").
 */

// Lower case, no quotes / punctuation / notes in brackets, and no leading ה ("שם הדייר" = "שם דייר")
export const normalizeHeader = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/["'׳״`’”]/g, '')
    .replace(/[^a-z0-9\u05d0-\u05ea]+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => (word.length > 3 ? word.replace(/^ה/, '') : word))
    .join(' ');

const EXACT = 1000;

const matchScore = (header, alias) => {
  const name = normalizeHeader(alias);
  if (header === name) return EXACT;
  if (alias[0] === '=') return 0;
  return ` ${header} `.includes(` ${name} `) ? name.length : 0;
};

/** { [field.key]: column index as text, '' when no column fits }. The best matches are taken first, each column once. */
export const detectColumns = (fields, headers) => {
  const names = headers.map(normalizeHeader);
  const matches = [];
  fields.forEach((field) => names.forEach((name, column) => {
    if (!name) return;
    const score = Math.max(0, ...[field.label, ...(field.aliases || [])].map((alias) => matchScore(name, alias)));
    if (score > 0) matches.push({ key: field.key, column, score });
  }));
  matches.sort((a, b) => b.score - a.score || a.column - b.column);

  const mapping = Object.fromEntries(fields.map((f) => [f.key, '']));
  const taken = new Set();
  matches.forEach(({ key, column }) => {
    if (mapping[key] !== '' || taken.has(column)) return;
    mapping[key] = String(column);
    taken.add(column);
  });
  return mapping;
};

/** 0 -> A, 25 -> Z, 26 -> AA */
export const columnLetter = (index) => {
  let letters = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
};
