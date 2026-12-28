/*
 * The buildings whose "subscription must be paid" message the user closed. Kept in sessionStorage, and cleared when the
 * page is (re)loaded and on every login / logout (authStorage.clear), so the message comes back then.
 */
const KEY = 'vaad_subscription_toast_closed';

const read = () => {
  try {
    const ids = JSON.parse(sessionStorage.getItem(KEY));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
};

export const subscriptionToastClosed = {
  has: (buildingId) => read().includes(buildingId),

  add(buildingId) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify([...new Set([...read(), buildingId])]));
    } catch { /* storage is blocked: closed until the layout is opened again */ }
  },

  clear() {
    try {
      sessionStorage.removeItem(KEY);
    } catch { /* storage is blocked */ }
  },
};

subscriptionToastClosed.clear(); // sessionStorage survives a reload, the closing should not
