import { roomInPlan } from '../../config/subscriptionPlans';
import { planChange, validateBuildingDetails } from './useBuildingDetails';

const errorFor = (numApartments, stored) => validateBuildingDetails({ numFloors: 4, numApartments }, { numApartments: stored }).numApartments;

test('the apartment count can be raised up to 100 and never lowered', () => {
  expect(errorFor('20', 16)).toBeFalsy();
  expect(errorFor('100', 16)).toBeFalsy();
  expect(errorFor('101', 16)).toContain('מעל 100');
  expect(errorFor('101', '')).toContain('מעל 100');
  expect(errorFor('10', 16)).toContain('16');
});

test('a building registered above the cap keeps its size but cannot grow', () => {
  expect(errorFor(150, 150)).toBeFalsy();
  expect(errorFor(151, 150)).toContain('מעל 150');
  expect(errorFor(120, 150)).toContain('להקטין');
});

test('how many apartments can still be added at the same price', () => {
  expect(roomInPlan('14')).toContain('עוד 2 דירות');
  expect(roomInPlan(16)).not.toContain('להוסיף');
  expect(roomInPlan(101)).toBeNull();
});

test('a price change is reported only when the plan changes', () => {
  expect(planChange({ numApartments: '17' }, { numApartments: 16 })).toMatchObject({ from: { price: 59 }, to: { price: 89 } });
  expect(planChange({ numApartments: '41' }, { numApartments: 40 })).toMatchObject({ from: { price: 89 }, to: { price: 149 } });
  expect(planChange({ numApartments: '30' }, { numApartments: 20 })).toBeNull();
});
