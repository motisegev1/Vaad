import React, { useEffect, useRef, useState } from 'react';
import { Dialog, Icon, inputBase } from '../../components/ui/kit';
import Spinner from '../../components/ui/Spinner';
import { fetchBuildings } from '../../Fetch/fetchBuilding';

// Building picker.
// - System admin (no `buildings` prop): "בחר בניין לכניסה" right after login (once per browser session) and from
//   the avatar menu → "החלף בניין". Searches every building in the system on the server, by address or city.
// - Manager of several buildings (`buildings` prop): "החלף בניין" over their own buildings, filtered locally.
//   `needsPayment(building)` marks buildings whose subscription expired (selecting one leads to payment).

const PAGE_SIZE = 50;

export const buildingLabel = (b) =>
  [[b.address, b.addressNumber].filter(Boolean).join(' '), b.city].filter(Boolean).join(', ') || `בניין ${b.buildingID}`;

const matches = (b, q) =>
  !q || [b.address, b.addressNumber, b.city].filter(Boolean).join(' ').toLowerCase().includes(q.toLowerCase());

export default function AdminBuildingPicker({ currentBuildingId, onSelect, onClose, required = false, buildings = null, needsPayment = () => false }) {
  const local = Array.isArray(buildings);
  const [search, setSearch] = useState('');
  const [state, setState] = useState({ loading: true, error: '', items: [], total: 0 });
  const [active, setActive] = useState(0);
  // First login: closing is not possible yet - this flag highlights "choose a building" instead
  const [mustChoose, setMustChoose] = useState(false);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  // Local list (manager's own buildings)
  useEffect(() => {
    if (!local) return;
    const items = buildings.filter((b) => matches(b, search.trim()));
    setState({ loading: false, error: '', items, total: items.length });
    setActive(0);
  }, [local, buildings, search]);

  // Server search, debounced (admin: every building)
  useEffect(() => {
    if (local) return undefined;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    const timer = setTimeout(async () => {
      try {
        const result = await fetchBuildings(1, PAGE_SIZE, search.trim());
        if (cancelled) return;
        const items = result?.items || result?.Items || [];
        setState({ loading: false, error: '', items, total: result?.totalCount ?? result?.TotalCount ?? items.length });
        setActive(0);
      } catch (err) {
        if (!cancelled) setState({ loading: false, error: err?.message || 'שגיאה בטעינת הבניינים', items: [], total: 0 });
      }
    }, search ? 300 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [local, search]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // X, backdrop click or Escape. With a building already chosen this session: close and stay in it.
  // On the first login (required): keep the window open and point at the choice.
  const requestClose = () => {
    if (!required) { onClose(); return; }
    setMustChoose(true);
    inputRef.current?.focus();
  };

  useEffect(() => {
    const onEsc = (e) => { if (e.key === 'Escape') { e.preventDefault(); requestClose(); } };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  });

  const onKeyDown = (e) => {
    const n = state.items.length;
    if (!n) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); onSelect(state.items[active]); }
  };

  return (
    <Dialog
      title={required ? 'בחר בניין לכניסה' : 'החלף בניין'}
      subtitle={local ? 'הבניינים שאתה מנהל' : 'חיפוש לפי כתובת או עיר'}
      icon="apartment"
      size="sm:max-w-lg"
      bodyClassName="p-0 flex flex-col min-h-0 overflow-y-hidden"
      onClose={requestClose}
      zClass="z-[1100]"
    >
      {/* Search stays fixed above the list; only the list scrolls */}
      <div className="shrink-0 p-gutter-lg pb-gutter-md border-b border-light-outline-variant">
        {required && (
          <div
            role={mustChoose ? 'alert' : undefined}
            className={`mb-gutter-md flex items-start gap-gutter-xs p-gutter-sm rounded-md border font-label text-label-md transition-colors ${
              mustChoose ? 'border-red-200 bg-red-50 text-red-800' : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant'
            }`}
          >
            <Icon name={mustChoose ? 'error' : 'info'} className="text-[18px] shrink-0" />
            <span>{mustChoose ? 'יש לבחור בניין כדי להמשיך למערכת.' : 'בחרו את הבניין שתרצו לנהל כעת. אפשר להחליף בכל רגע מתפריט הפרופיל.'}</span>
          </div>
        )}
        <div className="relative">
          <Icon name="search" className="absolute top-1/2 -translate-y-1/2 right-3 text-[20px] text-light-on-surface-variant pointer-events-none" />
          <input
            ref={inputRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="למשל: הרצל או תל אביב"
            aria-label="חיפוש בניין לפי כתובת או עיר"
            aria-controls="admin-building-list"
            className={`${inputBase} pr-10 ${mustChoose ? 'border-red-300 ring-2 ring-red-100' : ''}`}
          />
        </div>
        <p className="mt-gutter-xs font-label text-label-md text-light-on-surface-variant" aria-live="polite">
          {state.loading ? 'מחפש...' : state.error ? '' : state.total > state.items.length
            ? `מוצגים ${state.items.length} מתוך ${state.total} בניינים · דייקו את החיפוש`
            : `${state.total} בניינים`}
        </p>
      </div>

      <div ref={listRef} id="admin-building-list" role="listbox" aria-label="בניינים" className="min-h-[12rem] max-h-[min(380px,55vh)] overflow-y-auto overscroll-contain p-gutter-sm pb-gutter-lg flex flex-col gap-0.5 [scrollbar-width:thin] [scrollbar-color:#CBD5E1_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
        {state.loading && !state.items.length ? (
          <div className="flex items-center justify-center py-gutter-xl"><Spinner label="טוען בניינים..." /></div>
        ) : state.error ? (
          <div className="flex flex-col items-center gap-gutter-xs py-gutter-xl text-center text-light-error">
            <Icon name="error" className="text-[28px]" />
            <span className="font-label text-label-lg">{state.error}</span>
          </div>
        ) : !state.items.length ? (
          <div className="flex flex-col items-center gap-gutter-xs py-gutter-xl text-center text-light-on-surface-variant">
            <Icon name="search_off" className="text-[28px]" />
            <span className="font-label text-label-lg">לא נמצאו בניינים</span>
          </div>
        ) : (
          state.items.map((b, i) => {
            const current = b.buildingID === currentBuildingId;
            const unpaid = !current && needsPayment(b);
            return (
              <button
                key={b.buildingID}
                type="button"
                role="option"
                aria-selected={current}
                data-index={i}
                onMouseEnter={() => setActive(i)}
                onClick={() => onSelect(b)}
                className={`w-full shrink-0 flex items-center gap-gutter-sm px-gutter-md py-gutter-sm min-h-[52px] rounded-md text-right transition-colors ${
                  i === active ? 'bg-light-surface-container-low' : ''
                } ${current ? 'text-light-primary' : 'text-light-on-surface'}`}
              >
                <Icon name="apartment" className={`text-[20px] shrink-0 ${current ? 'text-light-primary' : 'text-light-on-surface-variant'}`} />
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="font-label text-label-lg truncate">{[b.address, b.addressNumber].filter(Boolean).join(' ') || `בניין ${b.buildingID}`}</span>
                  <span className="font-label text-label-md text-light-on-surface-variant tabular-nums truncate">
                    {[b.city, b.numApartments ? `${b.numApartments} דירות` : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {current && <span className="shrink-0 px-2 py-0.5 rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-sm">נוכחי</span>}
                {unpaid && <span className="shrink-0 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-800 font-label text-label-sm">דורש תשלום</span>}
              </button>
            );
          })
        )}
      </div>
    </Dialog>
  );
}
