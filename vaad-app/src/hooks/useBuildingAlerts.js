// Active alerts of a building (insurance expiry, checks not cleared, new service calls) + per-user read state.
// Alerts are computed by the server, so one disappears by itself once its cause is gone (e.g. the policy was renewed).
// Read state lives in localStorage per user; an alert's key changes when its content changes, so it shows as unread again.
import { authStorage } from '../utils/authStorage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ALERTS_CHANGED_EVENT, getBuildingAlerts } from '../Fetch/fetchBuildingInsurance';
import {
  MANUAL_NOTIFICATIONS_EVENT, SYSTEM_NOTIFICATIONS_EVENT, getManualNotifications, loadSystemNotifications, toBellAlerts,
} from '../utils/systemNotifications';

const POLL_MS = 2 * 60 * 1000;
const READ_EVENT = 'buildingAlertsReadChanged';
const MAX_READ_KEYS = 300;

const readUser = () => {
  try { return JSON.parse(authStorage.getItem('user') || 'null'); } catch { return null; }
};

const readStorageKey = () => `bildi.alertsRead.${readUser()?.userId ?? 'anon'}`;

const loadReadKeys = () => {
  try {
    const list = JSON.parse(localStorage.getItem(readStorageKey()) || '[]');
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
};

const storeReadKeys = (keys) => {
  try {
    localStorage.setItem(readStorageKey(), JSON.stringify([...keys].slice(-MAX_READ_KEYS)));
  } catch { /* storage full / private mode */ }
  window.dispatchEvent(new Event(READ_EVENT));
};

/** The building the user works in now (localStorage user.buildingId), following building switches. */
export function useCurrentBuildingId() {
  const [buildingId, setBuildingId] = useState(() => readUser()?.buildingId || null);
  useEffect(() => {
    const onChange = () => {
      const next = readUser()?.buildingId || null;
      setBuildingId((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('buildingChanged', onChange);
    window.addEventListener('userDataChanged', onChange);
    return () => {
      window.removeEventListener('buildingChanged', onChange);
      window.removeEventListener('userDataChanged', onChange);
    };
  }, []);
  return buildingId;
}

const NONE = [];

/** extraAlerts: rows computed by the caller, with the same read / unread handling. */
export function useBuildingAlerts(buildingId, extraAlerts = NONE) {
  const [serverAlerts, setAlerts] = useState([]);
  const alerts = useMemo(() => [...serverAlerts, ...extraAlerts], [serverAlerts, extraAlerts]);
  const [loading, setLoading] = useState(false);
  const [readKeys, setReadKeys] = useState(loadReadKeys);

  const refresh = useCallback(async () => {
    if (!buildingId) { setAlerts([]); return; }
    setLoading(true);
    try {
      setAlerts(await getBuildingAlerts(buildingId));
    } finally {
      setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => {
    let cancelled = false;
    if (!buildingId) { setAlerts([]); return undefined; }
    const run = async () => {
      const list = await getBuildingAlerts(buildingId);
      if (!cancelled) setAlerts(list);
    };
    run();
    const interval = setInterval(run, POLL_MS);
    window.addEventListener(ALERTS_CHANGED_EVENT, run);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener(ALERTS_CHANGED_EVENT, run);
    };
  }, [buildingId]);

  // Keep several hook users (bell, dashboard) and the user switch in step
  useEffect(() => {
    const sync = () => setReadKeys(loadReadKeys());
    window.addEventListener(READ_EVENT, sync);
    window.addEventListener('userDataChanged', sync);
    return () => {
      window.removeEventListener(READ_EVENT, sync);
      window.removeEventListener('userDataChanged', sync);
    };
  }, []);

  const isRead = useCallback((alert) => readKeys.has(alert.key), [readKeys]);
  const unreadCount = useMemo(() => alerts.filter((a) => !readKeys.has(a.key)).length, [alerts, readKeys]);

  const markRead = useCallback((keys) => {
    const next = loadReadKeys();
    keys.filter(Boolean).forEach((k) => next.add(k));
    setReadKeys(next);
    storeReadKeys(next);
  }, []);

  const markAllRead = useCallback(() => markRead(alerts.map((a) => a.key)), [alerts, markRead]);

  const insuranceAlert = useMemo(() => alerts.find((a) => a.type === 'insurance') || null, [alerts]);

  return { alerts, loading, refresh, unreadCount, isRead, markRead, markAllRead, insuranceAlert };
}

const NOTIFICATIONS_POLL_MS = 5 * 60 * 1000;

/** The notifications screen's list as bell rows: [rows, refresh]. */
export function useNotificationAlerts(buildingId) {
  const [system, setSystem] = useState({ buildingId: null, items: NONE });
  const [manual, setManual] = useState(getManualNotifications);
  const building = useRef(buildingId);
  building.current = buildingId;

  const refresh = useCallback(async () => {
    if (!buildingId) return;
    try {
      const items = await loadSystemNotifications(buildingId);
      if (building.current === buildingId) setSystem({ buildingId, items });
    } catch { /* keep what is shown, the next round tries again */ }
  }, [buildingId]);

  useEffect(() => {
    refresh();
    const interval = setInterval(() => { if (!document.hidden) refresh(); }, NOTIFICATIONS_POLL_MS);
    return () => clearInterval(interval);
  }, [refresh]);

  useEffect(() => {
    const onManual = () => setManual(getManualNotifications());
    const onLoaded = (e) => setSystem(e.detail);
    window.addEventListener(MANUAL_NOTIFICATIONS_EVENT, onManual);
    window.addEventListener(SYSTEM_NOTIFICATIONS_EVENT, onLoaded);
    return () => {
      window.removeEventListener(MANUAL_NOTIFICATIONS_EVENT, onManual);
      window.removeEventListener(SYSTEM_NOTIFICATIONS_EVENT, onLoaded);
    };
  }, []);

  // Never the rows of the previous building while the new one loads
  const rows = useMemo(
    () => (buildingId ? toBellAlerts(system.buildingId === buildingId ? system.items : NONE, manual, buildingId) : NONE),
    [system, manual, buildingId]
  );
  return [rows, refresh];
}
