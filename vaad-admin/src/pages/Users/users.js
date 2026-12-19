// Data rules of the old admin "users" tab (fetchAllUsers in vaad-app AdminDashboard.jsx).
import { getAllUsersAdmin } from '../../api';

const NOT_SET = 'לא צוין';

// Earliest join date over the user's active buildings (null when unknown).
function joinDate(buildings) {
  const dates = (buildings || [])
    .map((b) => (b?.createdDate ? new Date(b.createdDate) : null))
    .filter((d) => d && !Number.isNaN(d.getTime()));
  if (dates.length === 0) return null;
  return new Date(Math.min(...dates.map((d) => d.getTime()))).toISOString();
}

function transformUser(user) {
  return {
    userID: user.userID,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    isEmailVerified: user.isEmailVerified,
    // Primary building for display
    buildingAddress: user.primaryBuilding?.buildingName || NOT_SET,
    buildingCity: user.buildings?.[0]?.city || NOT_SET,
    buildingId: user.primaryBuilding?.buildingId,
    apartmentNumber: user.apartments?.[0]?.apartmentNumber ?? null,
    createdDate: joinDate(user.buildings),
    totalBuildings: user.totalBuildings,
    totalApartments: user.totalApartments,
    isManager: user.primaryBuilding?.isManager || 'לא',
    isVaad: user.primaryBuilding?.isVaad || 'לא',
    isTenant: user.primaryBuilding?.isTenant || 'לא',
    buildings: user.buildings || [],
    apartments: user.apartments || [],
  };
}

// Every user in the system. When the API reports email verification, only verified users are kept.
export async function loadUsers() {
  const response = await getAllUsersAdmin();
  const users = (response?.users || []).map(transformUser);
  const hasEmailVerification = users.some((u) => u.isEmailVerified !== undefined);
  return hasEmailVerification
    ? users.filter((u) => u.isEmailVerified === true || u.isEmailVerified === 1)
    : users;
}
