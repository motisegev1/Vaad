// Notification bell of the top bar (desktop + mobile): unread counter + RTL panel with the building's active alerts
// (insurance expiry, checks not cleared, new service calls), the notifications screen's list (open tasks, debts,
// manual notifications) and, when there are any, new vaad messages.
// Each alert links to its screen; "סמן הכל כנקרא" clears the counter until an alert changes or a new one appears.
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBuildingAlerts, useNotificationAlerts } from '../../hooks/useBuildingAlerts';

const MESSAGES_KEY = 'vaad-messages';

const TONES = {
  error: { icon: 'gpp_bad', chip: 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container' },
  warning: { icon: 'warning', chip: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  info: { icon: 'info', chip: 'bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container dark:text-dark-primary' },
};
const TYPE_ICONS = { insurance: 'shield', checks: 'request_quote', 'payment-checks': 'request_quote', 'service-calls': 'handyman', tasks: 'checklist', debts: 'payments', manual: 'notifications', [MESSAGES_KEY]: 'forum' };

const formatWhen = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('he-IL');
};

export default function NotificationBell({ buildingId, isMobile, iconButtonClass, hasNewMessages = false, onOpenMessages }) {
  const navigate = useNavigate();
  const [notificationAlerts, refreshNotifications] = useNotificationAlerts(buildingId);
  const { alerts, unreadCount, isRead, markRead, markAllRead } = useBuildingAlerts(buildingId, notificationAlerts);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const buttonRef = useRef(null);

  // New vaad messages keep their own read logic (VaadsMessages marks them read), shown here as one more row
  const items = hasNewMessages
    ? [...alerts, { key: MESSAGES_KEY, type: MESSAGES_KEY, severity: 'info', title: 'הודעות חדשות מהוועד', message: 'יש הודעות שעדיין לא קראת.', linkLabel: 'להודעות' }]
    : alerts;
  const unread = unreadCount + (hasNewMessages ? 1 : 0);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => { if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openItem = (item) => {
    setOpen(false);
    if (item.type === MESSAGES_KEY) { onOpenMessages?.(); return; }
    markRead([item.key]);
    navigate(item.link, { state: item.type === 'insurance' ? { focus: 'insurance' } : item.type === 'checks' || item.type === 'payment-checks' ? { pendingChecks: true } : item.type === 'service-calls' ? { filter: 'open' } : item.state });
  };

  const label = unread > 0 ? `התראות, ${unread} שלא נקראו` : 'התראות';

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        className={`${iconButtonClass} relative`}
        onClick={() => { if (!open) refreshNotifications(); setOpen(!open); }}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">notifications</span>
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-light-error text-light-on-error font-label text-[11px] leading-[18px] text-center tabular-nums ring-2 ring-light-surface-container-lowest dark:bg-dark-error dark:text-dark-on-error dark:ring-dark-surface-container-lowest"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="התראות"
          dir="rtl"
          className={`${isMobile ? 'fixed inset-x-gutter-sm top-[68px]' : 'absolute left-0 top-full mt-gutter-xs w-[380px]'} z-50 flex flex-col max-h-[70vh] rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg text-right font-body dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant`}
        >
          <div className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
            <span className="flex items-center gap-gutter-xs font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              התראות
              {unread > 0 && (
                <span className="inline-flex items-center h-5 px-2 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm tabular-nums dark:bg-dark-error-container dark:text-dark-on-error-container">
                  {unread} חדשות
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
              className="font-label text-label-md text-light-primary hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-default dark:text-dark-primary"
            >
              סמן הכל כנקרא
            </button>
          </div>

          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-gutter-sm px-gutter-lg py-gutter-xl text-center">
              <span className="w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center dark:bg-dark-surface-container-low dark:text-dark-on-surface-variant">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">notifications_off</span>
              </span>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">אין התראות פעילות כרגע</p>
            </div>
          ) : (
            <ul className="flex-1 overflow-y-auto divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {items.map((item) => {
                const tone = TONES[item.severity] || TONES.info;
                const unreadItem = item.type === MESSAGES_KEY ? true : !isRead(item);
                const when = item.type === 'insurance' ? formatWhen(item.insurance?.expiryDate) : formatWhen(item.date);
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => openItem(item)}
                      className={`w-full flex items-start gap-gutter-sm px-gutter-md py-gutter-sm text-right hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low ${unreadItem ? 'bg-light-primary-soft/30 dark:bg-dark-surface-container/40' : ''}`}
                    >
                      <span className={`mt-0.5 w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${tone.chip}`}>
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{TYPE_ICONS[item.type] || tone.icon}</span>
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className="flex items-center gap-gutter-xs">
                          <span className={`font-label text-label-lg text-light-on-surface dark:text-dark-on-surface ${unreadItem ? 'font-semibold' : ''}`}>{item.title}</span>
                          {unreadItem && <span className="w-2 h-2 shrink-0 rounded-full bg-light-primary dark:bg-dark-primary" aria-label="לא נקראה" />}
                        </span>
                        <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">{item.message}</span>
                        <span className="flex items-center justify-between gap-gutter-sm mt-0.5">
                          <span className="inline-flex items-center gap-0.5 font-label text-label-md text-light-primary dark:text-dark-primary">
                            {item.linkLabel}
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">chevron_left</span>
                          </span>
                          {when && <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums dark:text-dark-on-surface-variant">{when}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
