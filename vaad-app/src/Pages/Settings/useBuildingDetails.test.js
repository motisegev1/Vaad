import { validateBuildingDetails } from './useBuildingDetails';

const error = (numApartments, savedCount) =>
  validateBuildingDetails({ numFloors: '3', numApartments, zipCode: '' }, { numApartments: savedCount }).numApartments;

test('a building cannot grow past 100 apartments', () => {
  expect(error('100', 80)).toBeUndefined();
  expect(error('101', 80)).toContain('מעל 100');
  expect(error('101', '')).toContain('מעל 100');
});

test('a building that is already larger can keep or lower its count, not raise it', () => {
  expect(error(150, 150)).toBeUndefined();
  expect(error('120', 150)).toBeUndefined();
  expect(error('151', 150)).toContain('מעל 150');
});
