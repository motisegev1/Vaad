/**
 * Builds an object shaped like a native change event, so custom inputs can be
 * dropped into existing handlers such as
 * `(e) => setForm({ ...form, [e.target.name]: e.target.value })`.
 */
export function makeChangeEvent({ name, id, value, type }) {
  const target = { name, id, value, type };
  return {
    target,
    currentTarget: target,
    type: 'change',
    preventDefault() {},
    stopPropagation() {},
    persist() {},
  };
}
