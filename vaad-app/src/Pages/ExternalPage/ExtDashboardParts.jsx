// Parts of the external dashboard (lobby TV): screen scale, rotating pages, messages that always show their full text.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const DEBTORS_PAGE_MS = 8000;
const MESSAGE_PAGE_MS = 10000;
const MESSAGE_PAGE_MAX_MS = 30000;
const READ_MS_PER_CHAR = 60;

// tv: wide screen, everything fits in 100vh. u: size in px of one layout unit (see ExtDashboard.css).
const readScreen = () => {
  const { innerWidth: w, innerHeight: h } = window;
  const tv = w >= 900 && w / h >= 1.25;
  const u = tv ? Math.min(w / 1920, h / 1080) : 2 / 3;
  return { tv, u, debtorRows: tv && h / u >= 1150 ? 4 : 3 };
};

export function useTvScreen() {
  const [screen, setScreen] = useState(readScreen);
  useEffect(() => {
    const update = () => setScreen(readScreen());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return screen;
}

// Current page of a list that changes page every `ms`; safe when a data refresh changes the number of pages
export function useRotatingPages(items, pageSize, ms) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (pages < 2) return undefined;
    const timer = setInterval(() => setTick((t) => t + 1), ms);
    return () => clearInterval(timer);
  }, [pages, ms]);
  const page = tick % pages;
  return { page, pages, shown: items.slice(page * pageSize, (page + 1) * pageSize) };
}

export function Dots({ count, active }) {
  if (count < 2) return null;
  return (
    <div className="ext-pager" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => <span key={i} className={`ext-dot ${i === active ? 'is-on' : ''}`} />)}
    </div>
  );
}

const monthsLabel = (count) => (count === 1 ? 'חודש 1' : `${count} חודשים`);
const debtTagClass = (count) => {
  if (count >= 6) return 'bg-[#BA1A1A] text-white';
  if (count >= 3) return 'bg-[#FFEDD5] text-[#C2410C] border-[#FDBA74]';
  return 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]';
};

export function DebtorsPages({ debtors, rows }) {
  const { page, pages, shown } = useRotatingPages(debtors, rows * 2, DEBTORS_PAGE_MS);
  return (
    <>
      <div key={page} className="ext-debt-grid ext-fade" style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
        {shown.map((user) => {
          const count = user.monthsUnpaidCount || 0;
          return (
            <div key={user.id} className={`ext-debt ${count >= 6 ? 'is-high' : ''}`}>
              <span className="ext-debt-apt font-headline">דירה {user.apartmentNumber}</span>
              <span className={`ext-debt-tag ${debtTagClass(count)}`}>{count > 0 ? monthsLabel(count) : 'לא זמין'}</span>
            </div>
          );
        })}
      </div>
      {pages > 1 && (
        <>
          <Dots count={pages} active={page} />
          <p className="ext-note text-center">עמוד {page + 1} מתוך {pages}</p>
        </>
      )}
    </>
  );
}

// Font sizes in layout units, the largest that fits wins
const MESSAGE_SIZES = [40, 36, 32, 28, 26, 24];
const DECISION_SIZES = [26, 24, 22, 20];

/*
 * A text shown in full. On a TV the font gets smaller until the text fits; a text that is too long even for
 * the smallest size is shown page by page, in whole lines. onPages reports how many pages there are.
 */
function FitText({ text, page, screen, sizes, onPages }) {
  const boxRef = useRef(null);
  const textRef = useRef(null);
  const [fit, setFit] = useState(null); // { size, pageHeight }

  useLayoutEffect(() => {
    const box = boxRef.current;
    const p = textRef.current;
    if (!screen.tv || !box || !p) {
      setFit(null);
      onPages(1);
      return undefined;
    }
    let stopped = false;
    const measure = () => {
      if (stopped) return;
      const height = box.clientHeight;
      if (!height) return;
      let size = sizes[0];
      for (size of sizes) {
        p.style.fontSize = `${size * screen.u}px`;
        if (p.scrollHeight <= height) break;
      }
      const line = parseFloat(getComputedStyle(p).lineHeight) || size * screen.u * 1.4;
      const pageHeight = Math.max(1, Math.floor(height / line)) * line;
      const pages = p.scrollHeight <= height ? 1 : Math.ceil((p.scrollHeight - 1) / pageHeight);
      setFit((old) => (old && old.size === size && old.pageHeight === pageHeight ? old : { size, pageHeight }));
      onPages(pages);
    };
    measure();
    document.fonts?.ready?.then(measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(box);
    return () => { stopped = true; observer?.disconnect(); };
  }, [text, screen, sizes, onPages]);

  return (
    <div ref={boxRef} className="ext-fit">
      <div style={fit ? { maxHeight: fit.pageHeight, overflow: 'hidden' } : undefined}>
        <p
          ref={textRef}
          key={page}
          className="ext-fade"
          style={fit ? { fontSize: `${fit.size * screen.u}px`, marginTop: -page * fit.pageHeight } : undefined}
        >
          {text}
        </p>
      </div>
    </div>
  );
}

// renderHeader(trailing): the card's header; the date, page and dots go there, so the text gets the whole card
export function MessagesRotator({ messages, screen, formatDate, renderHeader }) {
  const [position, setPosition] = useState({ index: 0, page: 0 });
  const [pages, setPages] = useState(1);
  const index = position.index % messages.length;
  const page = Math.min(position.page, pages - 1);
  const message = messages[index];
  const title = message.title || '';
  const body = message.body || '';

  useEffect(() => {
    if (messages.length < 2 && pages < 2) return undefined;
    // Long texts stay longer, so there is time to read them
    const ms = Math.min(MESSAGE_PAGE_MAX_MS, Math.max(MESSAGE_PAGE_MS, (body.length / pages) * READ_MS_PER_CHAR));
    const timer = setTimeout(() => {
      setPosition(page + 1 < pages ? { index, page: page + 1 } : { index: (index + 1) % messages.length, page: 0 });
    }, ms);
    return () => clearTimeout(timer);
  }, [messages.length, pages, index, page, body.length, position]);

  return (
    <>
      {renderHeader(
        <span className="ext-message-meta ext-note">
          {pages > 1 && <span>עמוד {page + 1} מתוך {pages}</span>}
          <span>{formatDate(message.createDate)}</span>
          <Dots count={messages.length} active={index} />
        </span>
      )}
      <div className="ext-card-body">
        <article key={message.id ?? index} className="ext-message ext-fade">
          <h3 className={`font-headline ${title.length > 60 ? 'is-long' : ''}`}>{title}</h3>
          <FitText text={body} page={page} screen={screen} sizes={MESSAGE_SIZES} onPages={setPages} />
        </article>
      </div>
    </>
  );
}

const MAX_DECISIONS = 3;

// The decision is one free text: every line of it is shown as a decision of its own
export const splitDecisions = (text) =>
  String(text || '').split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-–•*]|\d{1,2}[.)])\s+/, '').trim()).filter(Boolean);

export function Decisions({ text, screen }) {
  const [pages, setPages] = useState(1);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (pages < 2) return undefined;
    const timer = setInterval(() => setTick((t) => t + 1), MESSAGE_PAGE_MS);
    return () => clearInterval(timer);
  }, [pages]);
  const lines = splitDecisions(text);
  const shown = lines.slice(0, MAX_DECISIONS).map((line) => `• ${line}`);
  if (lines.length > MAX_DECISIONS) shown.push(`ועוד ${lines.length - MAX_DECISIONS} בסיכום הישיבה`);
  return <FitText text={shown.join('\n')} page={tick % pages} screen={screen} sizes={DECISION_SIZES} onPages={setPages} />;
}

const TITLE_MAX = 60;

// A task has only a description. Its title: the first line, or its first clause when the line is long; always whole words.
export const taskTitle = (description) => {
  const line = String(description || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || 'משימה';
  if (line.length <= TITLE_MAX) return line;
  const clause = line.match(/^.{8,}?(?=[.,;:!?]\s|\s[-–]\s)/)?.[0] || line;
  if (clause.length <= TITLE_MAX) return clause;
  const cut = clause.slice(0, TITLE_MAX + 1);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : TITLE_MAX).trim();
};

const TASKS_PER_PAGE = 2;

export function TasksPages({ tasks }) {
  const { page, shown } = useRotatingPages(tasks, TASKS_PER_PAGE, DEBTORS_PAGE_MS);
  return (
    <ul key={page} className="ext-tasks ext-fade">
      {shown.map((task, i) => (
        <li key={task.tasksID ?? i}>
          <span className="ext-task-title">{taskTitle(task.description)}</span>
          {task.status && <span className={`ext-task-tag ${task.status === 'בטיפול' ? 'is-active' : ''}`}>{task.status}</span>}
        </li>
      ))}
    </ul>
  );
}
