import React, { useState } from 'react';
import { Button, Dialog, Icon, ToggleRow } from '../../components/ui/kit';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { useDarkMode } from '../../contexts/DarkModeContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import { usePWAInstall } from '../../pwa/usePWAInstall';
import InstallVideo from '../../pwa/InstallVideo';
import IOSInstallModal from '../../pwa/IOSInstallModal';
import SendDashboardUrlComponent from '../ExternalPage/SendDashboardUrl';
import { SettingsCard, Notice } from './SettingsCard';

const isStandalone = () =>
  (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;

const isAndroid = () => /Android/i.test(navigator.userAgent || '');

function InstallCard() {
  const { isInstallable, isIOS, showIOSModal, closeIOSModal, promptInstall } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [notice, setNotice] = useState(null);
  const installed = isStandalone();

  const install = async () => {
    setInstalling(true);
    setNotice(null);
    try {
      const outcome = await promptInstall();
      if (outcome === 'accepted') setNotice({ tone: 'success', text: 'האפליקציה מותקנת...' });
      else if (outcome === 'dismissed') setNotice({ tone: 'info', text: 'ההתקנה בוטלה' });
    } catch {
      setNotice({ tone: 'error', text: 'שגיאה בהתקנת האפליקציה. נסה שוב מאוחר יותר' });
    } finally {
      setInstalling(false);
    }
  };

  const steps = isIOS
    ? ['פתחו את האתר ב-Safari', 'לחצו על כפתור השיתוף', 'בחרו "הוסף למסך הבית"']
    : isAndroid()
      ? ['לחצו על תפריט הדפדפן (⋮)', 'בחרו "התקן אפליקציה" או "הוסף למסך הבית"', 'אשרו את ההתקנה']
      : ['לחצו על סמל ההתקנה בשורת הכתובת', 'או: תפריט הדפדפן ← "התקן אפליקציה"'];

  return (
    <SettingsCard title="התקנת אפליקציה" icon="install_mobile" description="גישה מהירה מהמסך הראשי, טעינה מהירה ועבודה גם ללא אינטרנט">
      <div className="flex flex-col gap-gutter-md">
        {installed ? (
          <Notice tone="success">האפליקציה מותקנת ופועלת במצב עצמאי</Notice>
        ) : isInstallable ? (
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <span className="font-body text-body-md text-light-on-surface-variant">האפליקציה זמינה להתקנה על המכשיר שלך</span>
            <Button icon="download" onClick={install} loading={installing} loadingText="מתקין...">התקן אפליקציה</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-lg">איך מתקינים:</span>
            <ol className="flex flex-col gap-gutter-xs list-decimal ps-gutter-xl font-body text-body-md text-light-on-surface-variant">
              {steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </div>
        )}
        {!installed && (
          <details>
            <summary className="cursor-pointer font-label text-label-lg text-light-primary">סרטון הסבר: הוספה למסך הבית באייפון ובאנדרואיד</summary>
            <InstallVideo className="mt-gutter-md" />
          </details>
        )}
        {notice && <Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice>}
      </div>
      <IOSInstallModal open={showIOSModal} onClose={closeIOSModal} />
    </SettingsCard>
  );
}

function ExternalDashboardCard({ buildingId, buildingAddress }) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsCard
      title="לוח בקרה חיצוני"
      icon="tv"
      description="קישור לתצוגת נתוני הבניין במסך טלוויזיה, ללא צורך בהתחברות"
      action={<Button variant="outline" icon="send" onClick={() => setOpen(true)} className="!min-h-[36px]">שליחת קישור</Button>}
    >
      <dl className="grid grid-cols-2 gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <dt className="font-label text-label-md text-light-on-surface-variant">בניין</dt>
          <dd className="font-label text-label-lg truncate">{buildingAddress}</dd>
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <dt className="font-label text-label-md text-light-on-surface-variant">מזהה</dt>
          <dd className="font-mono text-mono-md tabular-nums">{buildingId}</dd>
        </div>
      </dl>
      {open && (
        <Dialog title="שליחת קישור לוח בקרה" icon="tv" size="sm:max-w-2xl" onClose={() => setOpen(false)}>
          <SendDashboardUrlComponent buildingId={buildingId} buildingAddress={buildingAddress} />
        </Dialog>
      )}
    </SettingsCard>
  );
}

export default function SystemSettingsTab({ userData }) {
  const { isDarkMode, toggleDarkMode } = useDarkMode();
  const { language, changeLanguage } = useLanguage();
  const { t } = useTranslation(language);
  const info = userData?.selectedBuildingInfo || {};
  const buildingAddress = info.buildingAddress || info.address || info.city || 'לא זמין';

  return (
    <div className="flex flex-col gap-gutter-lg">
      <SettingsCard title="תצוגה ושפה" icon="tune">
        <div className="flex flex-col gap-gutter-md">
          <ToggleRow
            checked={isDarkMode}
            onChange={toggleDarkMode}
            icon={isDarkMode ? 'dark_mode' : 'light_mode'}
            label={t('darkMode')}
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
            <span className="flex items-center gap-gutter-sm font-label text-label-lg">
              <Icon name="language" className="text-light-on-surface-variant" />
              {t('language')}
            </span>
            <SearchableSelect
              value={language}
              onValueChange={changeLanguage}
              aria-label={t('language')}
              searchable={false}
              className="sm:w-48"
              options={[{ value: 'he', label: t('hebrew') }, { value: 'en', label: t('english') }]}
            />
          </div>
        </div>
      </SettingsCard>

      <InstallCard />

      {userData?.buildingId && <ExternalDashboardCard buildingId={userData.buildingId} buildingAddress={buildingAddress} />}
    </div>
  );
}
