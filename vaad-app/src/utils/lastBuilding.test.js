import { buildingToOpen, lastBuilding } from './lastBuilding';

const list = [{ buildingID: 1 }, { buildingID: 2 }, { buildingID: 3 }];

beforeEach(() => localStorage.clear());

test('remembers a building for each user', () => {
  lastBuilding.save(7, 2);
  lastBuilding.save(8, 3);
  expect(localStorage.getItem('vaad_last_building_7')).toBe('2');
  expect(lastBuilding.read(7)).toBe(2);
  expect(lastBuilding.read(8)).toBe(3);
  expect(lastBuilding.read(9)).toBeNull();
});

test('ignores a broken value and blocked storage', () => {
  localStorage.setItem('vaad_last_building_7', 'abc');
  expect(lastBuilding.read(7)).toBeNull();
  const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(lastBuilding.read(7)).toBeNull();
  expect(() => lastBuilding.save(7, 1)).not.toThrow();
  get.mockRestore();
  set.mockRestore();
});

test('opens the saved building without asking', () => {
  expect(buildingToOpen(list, { saved: 2, fromLogin: 2 })).toEqual({ building: list[1], needsChoice: false });
  expect(buildingToOpen(list, { saved: 3, fromLogin: 1, isAdmin: true })).toEqual({ building: list[2], needsChoice: false });
});

test('a saved building that is locked for payment does not replace the one login chose', () => {
  expect(buildingToOpen(list, { saved: 3, fromLogin: 1 }).building).toBe(list[0]);
});

test('asks when nothing is saved or the access was removed', () => {
  expect(buildingToOpen(list, { saved: null, fromLogin: 2 })).toEqual({ building: list[1], needsChoice: true });
  expect(buildingToOpen(list, { saved: 99, fromLogin: 99 })).toEqual({ building: list[0], needsChoice: true });
});

test('a single building is opened without asking', () => {
  expect(buildingToOpen([list[0]], { saved: null, fromLogin: null })).toEqual({ building: list[0], needsChoice: false });
  expect(buildingToOpen([], { saved: 1, fromLogin: 1 })).toEqual({ building: null, needsChoice: false });
});
