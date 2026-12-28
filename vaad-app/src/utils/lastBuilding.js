/*
 * The building each user last worked in, on this device. Stays after logout, so the next login opens the same building.
 * It is only a preference: the caller checks that the user may still enter the building.
 */
const keyOf = (userId) => `vaad_last_building_${userId}`;

export const lastBuilding = {
  /** The building's id, or null when nothing valid is saved. */
  read(userId) {
    try {
      const id = Number(localStorage.getItem(keyOf(userId)));
      return Number.isInteger(id) && id > 0 ? id : null;
    } catch {
      return null; // storage is blocked in this browser
    }
  },

  save(userId, buildingId) {
    if (!userId || !buildingId) return;
    try {
      localStorage.setItem(keyOf(userId), String(buildingId));
    } catch { /* storage is blocked or full: the building is chosen again next time */ }
  },
};

/**
 * The building to open when the app loads.
 * fromLogin: the building of the current login (login already prefers the saved one, unless it is locked for payment).
 * An admin's saved building can be one they are not a member of, which login does not know, so for them it comes first.
 * needsChoice: nothing valid is saved and there is more than one building - the user should be asked.
 */
export const buildingToOpen = (buildings, { saved, fromLogin, isAdmin }) => {
  const find = (id) => buildings.find((b) => b.buildingID === id);
  const savedBuilding = find(saved);
  const building = (isAdmin ? savedBuilding || find(fromLogin) : find(fromLogin) || savedBuilding) || buildings[0] || null;
  return { building, needsChoice: !savedBuilding && buildings.length > 1 };
};
