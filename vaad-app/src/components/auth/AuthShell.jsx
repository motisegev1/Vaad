import React from 'react';
import BrandIcon from '../ui/BrandIcon';
import Spinner from '../ui/Spinner';

/**
 * Shared split-screen shell for the auth screens (register, email verification,
 * forgot password). Design: Stitch vaad_10/11, vaad_24/25, vaad_28/29.
 *
 * Desktop: form panel on the right (RTL), building photo with a dark overlay on the left.
 * Mobile:  compact header + form, no photo.
 */
export const AUTH_IMAGE = {
    webp: `${process.env.PUBLIC_URL}/images/auth-building.webp`,
    jpg: `${process.env.PUBLIC_URL}/images/auth-building.jpg`,
};

export function AuthIcon({ name, className = '' }) {
    return <span className={`material-symbols-outlined text-[18px] ${className}`} aria-hidden="true">{name}</span>;
}

/** Building photo + overlay; fills its (relative) parent. */
export function AuthBackdrop({ overlay = 'bg-light-inverse-surface/75' }) {
    return (
        <>
            <picture className="absolute inset-0">
                <source srcSet={AUTH_IMAGE.webp} type="image/webp" />
                <img src={AUTH_IMAGE.jpg} alt="" className="w-full h-full object-cover" loading="eager" decoding="async" />
            </picture>
            <div className={`absolute inset-0 ${overlay}`} aria-hidden="true" />
        </>
    );
}

function Brand({ compact = false, subtitle, onClick }) {
    const content = (
        <>
            <BrandIcon size={compact ? 32 : 40} />
            <div className="flex flex-col text-right">
                <span className={`font-headline ${compact ? 'text-title-md leading-tight' : 'text-title-lg'} text-light-on-surface`}>וועד AI</span>
                <span className={`font-label ${compact ? 'text-label-sm' : 'text-label-md'} text-light-on-surface-variant`}>{subtitle}</span>
            </div>
        </>
    );
    const cls = `flex items-center ${compact ? 'gap-gutter-sm' : 'gap-gutter-md'}`;
    return onClick
        ? <button type="button" onClick={onClick} className={cls} aria-label="וועד AI - דף הבית">{content}</button>
        : <div className={cls}>{content}</div>;
}

/**
 * @param chip           desktop header chip text (e.g. "הקמת בניין חדש")
 * @param mobileSubtitle text under the brand on mobile
 * @param topAction      { label, onClick } link in the header (mobile) / footer (desktop)
 * @param onBrandClick   optional: brand lockup becomes a "home" button
 * @param showcase       { chip, title, text, features: [{ icon, label }] }
 * @param width          max width class of the form column
 */
const backButtonClass = 'inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md rounded-full border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container hover:border-light-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0 transition-colors';

export default function AuthShell({ chip, mobileSubtitle, topAction, onBrandClick, showcase, width = 'max-w-md', footerEnd, children }) {
    return (
        <div className="tw min-h-screen bg-light-surface text-light-on-surface font-body antialiased" dir="rtl">
            <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12">
                <main className="lg:col-span-6 min-w-0 bg-light-surface-container-lowest flex flex-col justify-between lg:px-section lg:py-section lg:border-l border-light-outline-variant">
                    {/* Desktop header */}
                    <header className="hidden lg:flex items-center justify-between gap-gutter-md">
                        <Brand subtitle="ניהול ועד בית חכם" onClick={onBrandClick} />
                        <div className="flex items-center gap-gutter-sm">
                            {chip && (
                                <span className="px-gutter-md py-gutter-xs rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md">{chip}</span>
                            )}
                            {topAction && (
                                <button type="button" onClick={topAction.onClick} className={backButtonClass}>
                                    <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">arrow_forward</span>
                                    {topAction.label}
                                </button>
                            )}
                        </div>
                    </header>

                    {/* Mobile header */}
                    <header className="lg:hidden sticky top-0 z-20 bg-light-surface-container-lowest px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-md">
                        <Brand compact subtitle={mobileSubtitle || chip} onClick={onBrandClick} />
                        {topAction && (
                            <button type="button" onClick={topAction.onClick} className={backButtonClass}>
                                <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">arrow_forward</span>
                                {topAction.mobileLabel || topAction.label}
                            </button>
                        )}
                    </header>

                    <section className={`w-full ${width} mx-auto px-gutter-lg lg:px-0 py-gutter-xl flex flex-col gap-gutter-xl`}>
                        {children}
                    </section>

                    <footer className="mx-gutter-lg lg:mx-0 mb-gutter-lg lg:mb-0 flex items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                        <span className="font-label text-label-sm text-light-on-surface-variant">© {new Date().getFullYear()} וועד AI — ניהול ועד בית. כל הזכויות שמורות</span>
                        {footerEnd !== undefined ? footerEnd : null}
                    </footer>
                </main>

                {/* Architectural showcase (desktop only) */}
                {showcase && (
                    <aside className="hidden lg:flex lg:col-span-6 lg:sticky lg:top-0 lg:h-screen self-start relative bg-light-inverse-surface overflow-hidden flex-col justify-between p-section" aria-hidden="true">
                        <AuthBackdrop />
                        <div className="relative z-10 flex items-center justify-between">
                            {showcase.chip && (
                                <span className="px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-md">{showcase.chip}</span>
                            )}
                        </div>
                        <div className="relative z-10 flex flex-col gap-gutter-xl max-w-lg">
                            <div className="flex flex-col gap-gutter-md">
                                <h2 className="font-display text-display-lg text-light-on-primary text-balance">{showcase.title}</h2>
                                <p className="font-body text-body-lg text-light-inverse-on-surface text-pretty">{showcase.text}</p>
                            </div>
                            {showcase.features?.length > 0 && (
                                <div className="grid grid-cols-3 gap-gutter-md">
                                    {showcase.features.map(f => (
                                        <div key={f.label} className="p-gutter-md rounded-md bg-light-surface-container-lowest/95 border border-light-outline-variant flex flex-col gap-gutter-xs">
                                            <AuthIcon name={f.icon} className="!text-[20px] text-light-primary" />
                                            <span className="font-label text-label-md text-light-on-surface">{f.label}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </aside>
                )}
            </div>
        </div>
    );
}

/* ---------- shared form atoms for the auth screens ---------- */

export function authInputClass(hasError, { icon = true, toggle = false, mono = false } = {}) {
    return [
        'min-w-0 w-full py-gutter-sm rounded border bg-light-surface-container-lowest text-light-on-surface',
        mono ? 'font-mono text-mono-md' : 'font-body text-body-md',
        'placeholder:font-body placeholder:text-body-md placeholder:text-light-on-surface-variant focus:shadow-none focus:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary/30 disabled:opacity-60',
        icon ? 'pr-10' : 'pr-gutter-md',
        toggle ? 'pl-10' : 'pl-gutter-md',
        hasError ? 'border-light-error' : 'border-light-outline-variant',
    ].join(' ');
}

export function AuthFieldIcon({ name }) {
    return <AuthIcon name={name} className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />;
}

export function AuthNotice({ tone, icon, title, children }) {
    const tones = {
        error: 'bg-light-error-container text-light-on-error-container border-light-error/30',
        success: 'bg-light-positive-soft text-light-on-positive-soft border-light-positive/30',
        warning: 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]',
        info: 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant',
    };
    return (
        <div role={tone === 'error' ? 'alert' : 'status'} className={`p-gutter-md rounded-md border flex items-start gap-gutter-sm ${tones[tone]}`}>
            <AuthIcon name={icon} className={`!text-[20px] shrink-0 ${tone === 'info' ? 'text-light-secondary' : ''}`} />
            <div className="min-w-0 flex-1 flex flex-col gap-gutter-xs">
                {title && <span className="font-label text-label-lg">{title}</span>}
                {children && <div className={`font-body text-body-md ${tone === 'success' && title ? 'text-light-on-surface' : ''}`}>{children}</div>}
            </div>
        </div>
    );
}

export function AuthHero({ icon, title, text }) {
    return (
        <div className="flex flex-col gap-gutter-md">
            {icon && (
                <div className="w-12 h-12 lg:w-14 lg:h-14 rounded-md lg:rounded-lg bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center border border-light-outline-variant">
                    <AuthIcon name={icon} className="!text-[24px] lg:!text-[28px]" />
                </div>
            )}
            <div className="flex flex-col gap-gutter-xs">
                <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">{title}</h1>
                {text && <p className="font-body text-body-md text-light-on-surface-variant text-pretty">{text}</p>}
            </div>
        </div>
    );
}

export function AuthPrimaryButton({ icon, loading, loadingText, children, disabled, ...rest }) {
    return (
        <button
            type="submit"
            {...rest}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            className="w-full py-gutter-md px-gutter-xl rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-gutter-sm hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-60 disabled:cursor-not-allowed [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90"
        >
            {loading ? (
                <span className="inline-flex items-center justify-center w-5 h-5 shrink-0">
                    <Spinner size="sm" tone="onPrimary" decorative />
                </span>
            ) : (
                <AuthIcon name={icon} className="!text-[20px]" />
            )}
            <span>{loading ? loadingText : children}</span>
        </button>
    );
}

/** The system's address on the verification e-mails (Brevo:SenderEmail on the server). */
export const OFFICIAL_SENDER = 'noreply@vaad-ai.co.il';

/** What to do when the verification e-mail is not in the inbox. Fits any mail provider. */
export function SpamSteps() {
    const steps = [
        { title: 'בדקו בתיקיית הספאם / Junk', text: 'לפעמים המייל הראשון ממערכת חדשה מגיע לשם, או ללשונית "קידומי מכירות".' },
        { title: 'חפשו את השולח הרשמי', text: <span dir="ltr" className="inline-block max-w-full break-all font-mono text-mono-md text-light-on-surface select-all">{OFFICIAL_SENDER}</span> },
        { title: 'סמנו את ההודעה כ"לא ספאם"', text: 'כך גם הקבלות וההתראות הבאות יגיעו ישר לתיבת הדואר הנכנס.' },
    ];
    return (
        <section aria-labelledby="spam-steps-title" className="p-gutter-lg rounded-md border border-amber-300 bg-amber-50 flex flex-col gap-gutter-md">
            <h2 id="spam-steps-title" className="flex items-center gap-gutter-sm font-label text-label-lg text-amber-900">
                <AuthIcon name="mark_email_unread" className="!text-[20px] shrink-0" />
                לא רואים את המייל?
            </h2>
            <ol className="flex flex-col gap-gutter-md">
                {steps.map((s, i) => (
                    <li key={s.title} className="flex items-start gap-gutter-sm">
                        <span className="w-6 h-6 shrink-0 rounded-full bg-amber-800 text-white inline-flex items-center justify-center font-mono text-label-md tabular-nums" aria-hidden="true">{i + 1}</span>
                        <div className="min-w-0 flex flex-col">
                            <span className="font-label text-label-lg text-light-on-surface">{s.title}</span>
                            <span className="font-body text-body-md text-light-on-surface-variant">{s.text}</span>
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}

export function AuthPasswordToggle({ shown, onToggle }) {
    return (
        <button type="button" onClick={onToggle} aria-label={shown ? 'הסתר סיסמה' : 'הצג סיסמה'} className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:text-light-primary">
            <AuthIcon name={shown ? 'visibility_off' : 'visibility'} />
        </button>
    );
}

export function PasswordRules({ id, password, rules }) {
    const list = rules || [
        { ok: password.length >= 8, text: 'לפחות 8 תווים' },
        { ok: /[a-z]/.test(password), text: 'אות קטנה באנגלית' },
        { ok: /[0-9]/.test(password), text: 'ספרה אחת לפחות' },
    ];
    return (
        <div id={id} className="p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">דרישות הסיסמה</span>
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm" aria-live="polite">
                {list.map(r => (
                    <li key={r.text} className={`flex items-center gap-gutter-xs ${r.ok ? 'text-light-primary' : 'text-light-on-surface-variant'}`}>
                        <AuthIcon name={r.ok ? 'check_circle' : 'radio_button_unchecked'} className="!text-[16px]" />
                        <span className="font-body text-body-md">{r.text}</span>
                        <span className="sr-only">{r.ok ? '(תקין)' : '(חסר)'}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
