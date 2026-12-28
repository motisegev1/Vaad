import React from 'react';
import { Button, Icon } from '../../components/ui/kit';

/* Full-screen notices for when no building can be opened. One card design for all of them. */
function Notice({ icon, tone, title, text, children }) {
  return (
    <div className="tw fixed inset-0 z-[9999] flex items-center justify-center p-gutter-lg bg-light-inverse-surface/50 font-body" dir="rtl">
      <div role="alertdialog" aria-modal="true" aria-labelledby="buildings-notice-title" aria-describedby="buildings-notice-text"
        className="w-full max-w-md p-gutter-xl rounded-xl border border-light-outline-variant bg-light-surface-container-lowest shadow-lg flex flex-col items-center gap-gutter-md text-center">
        <span className={`w-12 h-12 inline-flex items-center justify-center rounded-full ${tone}`}>
          <Icon name={icon} className="!text-[24px]" />
        </span>
        <h2 id="buildings-notice-title" className="font-headline text-title-lg text-light-on-surface">{title}</h2>
        <p id="buildings-notice-text" className="text-body-md text-light-on-surface-variant">{text}</p>
        {children}
      </div>
    </div>
  );
}

const WARNING = 'bg-light-tertiary-container text-light-on-tertiary-container';
const actions = 'w-full pt-gutter-xs flex flex-wrap justify-center gap-gutter-sm';

/** The user has no building to manage. countdown: seconds until the automatic logout (null = not shown). */
export function NoAccessNotice({ countdown, onLogout }) {
  return (
    <Notice icon="lock" tone="bg-light-error-container text-light-on-error-container" title="אין לך הרשאה לאף בניין"
      text="החשבון שלך לא מוגדר כמנהל או כחבר ועד באף בניין. לקבלת הרשאה יש לפנות למנהל המערכת.">
      {countdown !== null && (
        <span className="px-gutter-md py-gutter-xs rounded-full bg-light-surface-container font-label text-label-md text-light-on-surface-variant tabular-nums">
          {countdown === 1 ? 'יציאה אוטומטית בעוד שנייה' : `יציאה אוטומטית בעוד ${countdown} שניות`}
        </span>
      )}
      <div className={actions}><Button icon="logout" onClick={onLogout} autoFocus>יציאה עכשיו</Button></div>
    </Notice>
  );
}

/*
 * The list of buildings could not be loaded (server or network). Not a permissions problem, so there is no countdown and no
 * automatic logout. expired: the server no longer accepts the login, so trying again cannot help.
 */
export function BuildingsErrorNotice({ expired = false, retrying = false, onRetry, onLogout }) {
  if (expired) {
    return (
      <Notice icon="lock_clock" tone={WARNING} title="פג תוקף החיבור" text="יש להתחבר מחדש כדי להמשיך.">
        <div className={actions}><Button icon="login" onClick={onLogout} autoFocus>התחברות מחדש</Button></div>
      </Notice>
    );
  }
  return (
    <Notice icon="cloud_off" tone={WARNING} title="לא הצלחנו לטעון את הבניינים"
      text="ייתכן שיש תקלה זמנית בשרת או בחיבור לאינטרנט. ההרשאות שלך לא השתנו.">
      <div className={actions}>
        <Button variant="outline" onClick={onLogout} disabled={retrying}>יציאה</Button>
        <Button icon="refresh" loading={retrying} loadingText="טוען..." onClick={onRetry} autoFocus>נסה שוב</Button>
      </div>
    </Notice>
  );
}
