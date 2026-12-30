import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toBlob } from 'html-to-image';
import { Dialog, Button, SpinnerBlock, btnOutline, Icon } from '../ui/kit';
import DebtReportImageCard, { formatReportDate } from './DebtReportImageCard';

/*
 * Turns the debt report into a PNG and lets the user send it to WhatsApp as an image.
 * There is no WhatsApp API on the server, so everything happens in the browser:
 *  - phones / tablets that can share files: native share sheet (pick WhatsApp) via navigator.share({ files })
 *  - desktop: copy the image to the clipboard (then paste it in WhatsApp Web) or download the PNG.
 */

const WHATSAPP_WEB = 'https://web.whatsapp.com/';

// Phones/tablets vs desktop: on Windows/macOS the share button opens the OS share sheet, where WhatsApp
// appears only if the WhatsApp desktop app is installed - the hint text says so.
const isMobileDevice = () => {
  if (typeof navigator === 'undefined') return false;
  if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') return navigator.userAgentData.mobile;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

async function renderPng(node) {
  // Fonts must be ready, or the image falls back to system fonts.
  if (document.fonts?.ready) await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const options = { pixelRatio: 3, cacheBust: true, backgroundColor: '#FFFFFF' };
  // The first pass warms html-to-image's font/image cache (Safari often drops fonts on the first render).
  await toBlob(node, options);
  return toBlob(node, options);
}

export default function DebtReportShareDialog({ apartments, buildingName, bank, onClose, onDone }) {
  const cardRef = useRef(null);
  const [date] = useState(() => new Date());
  const [blob, setBlob] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);

  // The notice is at the top of the dialog, which may be scrolled down to the end of the report
  const noticeRef = useRef(null);
  useEffect(() => { if (notice) noticeRef.current?.scrollIntoView({ block: 'nearest' }); }, [notice]);

  const today = formatReportDate(date);
  const fileName = `debt-report-${today.replace(/\./g, '-')}.png`;

  const file = useMemo(() => (blob ? new File([blob], fileName, { type: 'image/png' }) : null), [blob, fileName]);
  const previewUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : ''), [blob]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  const canShareFiles = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
  const isMobile = isMobileDevice();
  const canCopy = !!(navigator.clipboard?.write && typeof window.ClipboardItem !== 'undefined');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const png = await renderPng(cardRef.current);
        if (!cancelled) {
          if (!png) throw new Error('empty image');
          setBlob(png);
        }
      } catch (e) {
        if (!cancelled) setError('לא הצלחנו ליצור את תמונת הדוח. נסו שוב.');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const share = useCallback(async () => {
    setBusy('share');
    try {
      // Only the file: with text next to it, some share targets take the text and drop the image (the title and date are in the image)
      await navigator.share({ files: [file] });
      onDone?.('shared');
      onClose();
    } catch (e) {
      if (e?.name !== 'AbortError') setNotice({ tone: 'error', text: 'השיתוף נכשל. אפשר להוריד את התמונה ולשלוח אותה ידנית.' });
    } finally {
      setBusy('');
    }
  }, [file, onClose, onDone]);

  const copy = useCallback(async () => {
    setBusy('copy');
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      // WhatsApp Web can't receive an image from a link (only text), and a page can't paste into another site. So the
      // steps are shown first and the user opens WhatsApp from them: a tab opened here would hide the instructions.
      setNotice({
        tone: 'success',
        text: 'התמונה הועתקה. נשאר להדביק אותה ב־WhatsApp:',
        steps: [
          'לחצו על "פתיחת WhatsApp Web" ובחרו את הקבוצה או איש הקשר',
          'לחצו על תיבת ההודעה והדביקו את התמונה (Ctrl+V, במק ⌘+V)',
          'בחלון התמונה שנפתח לחצו שליחה',
        ],
        whatsapp: true,
      });
      onDone?.('copied');
    } catch (e) {
      setNotice({ tone: 'error', text: 'הדפדפן לא איפשר העתקה. הורידו את התמונה ושלחו אותה כקובץ.' });
    } finally {
      setBusy('');
    }
  }, [blob, onDone]);

  const download = useCallback(() => {
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setNotice({ tone: 'success', text: `התמונה נשמרה (${fileName}). צרפו אותה בצ׳אט ב־WhatsApp.`, whatsapp: true });
    onDone?.('downloaded');
  }, [previewUrl, fileName, onDone]);

  const ready = !!blob;

  const footer = (
    <div className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm [&_button]:whitespace-nowrap">
      <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={onClose} disabled={!!busy}>סגירה</button>
      {ready && (
        <>
          <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={download} disabled={!!busy}>
            <Icon name="download" />
            <span>הורדת PNG</span>
          </button>
          {canCopy && (
            <Button variant={canShareFiles ? 'outline' : 'primary'} className="w-full sm:w-auto" icon="content_copy" loading={busy === 'copy'} loadingText="מעתיק..." disabled={!!busy} onClick={copy}>
              העתקת התמונה ל־WhatsApp Web
            </Button>
          )}
          {canShareFiles && (
            <Button className="w-full sm:w-auto" icon="share" loading={busy === 'share'} loadingText="פותח שיתוף..." disabled={!!busy} onClick={share}>
              שיתוף ל־WhatsApp
            </Button>
          )}
        </>
      )}
    </div>
  );

  return (
    <>
      {/* Off-screen render target for the PNG */}
      {createPortal(
        <div aria-hidden="true" style={{ position: 'fixed', top: 0, left: -10000, pointerEvents: 'none' }}>
          <DebtReportImageCard ref={cardRef} apartments={apartments} buildingName={buildingName} date={date} bank={bank} />
        </div>,
        document.body
      )}

      <Dialog
        title="שליחת דוח חובות ב־WhatsApp"
        subtitle={`${apartments.length === 1 ? 'דירה 1' : `${apartments.length} דירות`} • ${today}`}
        icon="image"
        onClose={onClose}
        closeDisabled={!!busy}
        size="sm:max-w-2xl"
        bodyClassName="p-gutter-lg flex flex-col gap-gutter-md overflow-y-auto"
        footer={footer}
      >
        {notice && (
          <div ref={noticeRef} role="status" className={`flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-md text-body-md ${notice.tone === 'error' ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-positive-soft text-light-on-positive-soft'}`}>
            <div className="flex flex-col gap-1">
              <span className={notice.steps ? 'font-semibold' : ''}>{notice.text}</span>
              {notice.steps && (
                <ol className="list-decimal pr-5 space-y-0.5">
                  {notice.steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
              )}
            </div>
            {notice.whatsapp && (
              <a href={WHATSAPP_WEB} target="_blank" rel="noopener noreferrer" className="shrink-0 inline-flex items-center justify-center min-h-[40px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2">
                פתיחת WhatsApp Web
              </a>
            )}
          </div>
        )}
        {!ready && !error && <SpinnerBlock label="מכין את תמונת הדוח..." />}
        {error && (
          <div role="alert" className="px-gutter-md py-gutter-sm rounded-md bg-light-error-container text-light-on-error-container text-body-md">{error}</div>
        )}
        {ready && (
          <>
            <p className="text-body-md text-light-on-surface-variant">
              {canShareFiles
                ? (isMobile
                  ? 'הדוח מוכן כתמונה. לחצו על "שיתוף ל־WhatsApp" ובחרו את הקבוצה או איש הקשר.'
                  : 'הדוח מוכן כתמונה. לחצו על "שיתוף ל־WhatsApp" ובחלון השיתוף בחרו WhatsApp — התמונה תצורף אוטומטית. אם WhatsApp לא מופיע שם, צריך להתקין את אפליקציית WhatsApp למחשב (Microsoft Store), או להשתמש ב"העתקת התמונה ל־WhatsApp Web".')
                : 'הדוח מוכן כתמונה. לחצו על "העתקת התמונה ל־WhatsApp Web", ואז הדביקו אותה בצ׳אט (Ctrl+V). אפשר גם להוריד את הקובץ.'}
            </p>
            <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-gutter-sm flex justify-center">
              <img src={previewUrl} alt="תצוגה מקדימה של דוח החובות" className="w-full max-w-[440px] h-auto rounded-md shadow-sm" />
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
