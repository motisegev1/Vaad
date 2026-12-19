// Builds a SearchableSelect option for a tenant (two-line row: name / "דירה X • קומה Y").
// Users from api/users/GetUsers carry apartmentNumber and floorNumber; other shapes are tolerated.

const firstDefined = (...values) => values.find((v) => v !== undefined && v !== null && String(v).trim() !== '');

export const tenantName = (user) =>
  firstDefined(
    user.fullName,
    user.FullName,
    user.name,
    [user.firstName, user.lastName].filter(Boolean).join(' '),
    user.email
  ) || '';

export const tenantApartment = (user) => firstDefined(user.apartmentNumber, user.ApartmentNumber, user.apartment_number);

export const tenantFloor = (user) => firstDefined(user.floorNumber, user.FloorNumber, user.floor, user.Floor, user.apartment_floor);

/**
 * @returns {{ value: string, label: string, description?: string, keywords: string, selectedLabel: string }}
 *   label: the name (first line); description: "דירה 13 • קומה 3" (second line);
 *   keywords: extra search text (apartment / floor); selectedLabel: text of the closed field.
 */
export function tenantOption(user, value) {
  const name = tenantName(user);
  const apartment = tenantApartment(user);
  const floor = tenantFloor(user);
  const parts = [];
  if (apartment !== undefined) parts.push(`דירה ${apartment}`);
  if (floor !== undefined) parts.push(`קומה ${floor}`);
  return {
    value: String(value),
    label: name,
    description: parts.join(' • ') || undefined,
    keywords: [...parts, apartment, floor].filter((v) => v !== undefined).join(' '),
    selectedLabel: apartment !== undefined ? `${name} — דירה ${apartment}` : name,
  };
}
