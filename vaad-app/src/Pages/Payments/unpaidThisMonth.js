/*
 * "לא שילמו החודש": the payment groups (apartment + year) without a payment for the current month, plus every apartment
 * with residents that has no payment at all this year - it has no group, so the payments alone never show it.
 */
const text = (item, name) => String(item[name] ?? item[name[0].toUpperCase() + name.slice(1)] ?? '').trim();
const numberOf = (group) => String(group.apartmentNumber ?? '').trim();

export const unpaidThisMonth = (groups, residents, today = new Date()) => {
  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  const thisYear = groups.filter((g) => g.year === year);
  const withPayments = new Set(thisYear.map(numberOf));

  const missing = new Map();
  (residents || []).forEach((resident) => {
    const apartmentNumber = text(resident, 'apartmentNumber');
    if (!apartmentNumber || withPayments.has(apartmentNumber)) return;
    missing.set(apartmentNumber, [...(missing.get(apartmentNumber) || []), resident]);
  });

  return [
    ...thisYear.filter((g) => !g.months.includes(month)),
    ...[...missing].map(([apartmentNumber, people]) => {
      const emails = people.map((p) => text(p, 'email')).filter(Boolean);
      return {
        apartmentNumber,
        year,
        tenantName: people.map((p) => text(p, 'fullName')).filter(Boolean).join(', '),
        tenantEmail: emails[0] || '',
        tenantEmails: emails.map((e) => e.toLowerCase()),
        buildingNumber: '',
        months: [],
        totalAmount: 0,
        paymentMethods: [],
        paymentTypes: [],
        paymentDetails: [],
        emailsSent: 0,
      };
    }),
  ].sort((a, b) => numberOf(a).localeCompare(numberOf(b), 'he', { numeric: true }));
};
