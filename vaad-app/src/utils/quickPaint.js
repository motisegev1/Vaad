/*
 * "צביעה מהירה" of the payment form: a payment method is the active brush, and a click on a month paints it.
 * selected: the chosen months ("01".."12"); methods: the method id of each painted month.
 */
export const ERASER = 'clear';

/** One click on a month. The same brush on a month that already has its method, or the eraser, clears the month. */
export const paintMonth = ({ selected, methods }, month, brush, defaultMethod) => {
  const isSelected = selected.includes(month);
  const clears = brush === ERASER || (isSelected && (methods[month] || defaultMethod) === brush);
  if (clears) {
    const { [month]: _removed, ...rest } = methods;
    return { selected: selected.filter((m) => m !== month), methods: rest };
  }
  return {
    selected: isSelected ? selected : [...selected, month].sort(),
    methods: { ...methods, [month]: brush },
  };
};

/** Months and amount for each method in use, in the order of `methodList` ([{ id, name }]). */
export const methodBreakdown = (methodIds, monthlyAmount, methodList) =>
  methodList
    .map(({ id, name }) => {
      const count = methodIds.filter((m) => m === id).length;
      return { id, name, count, total: Math.round(count * monthlyAmount * 100) / 100 };
    })
    .filter((row) => row.count > 0);
