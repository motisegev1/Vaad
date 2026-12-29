/* eslint-disable testing-library/no-unnecessary-act -- plain react-dom, no Testing Library */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ChangeHistoryView from './ChangeHistoryView';
import { FeedbackHost } from '../../components/ui/feedback';

global.IS_REACT_ACT_ENVIRONMENT = true;

const removal = {
  id: 7, action: 'Removed', entityType: 'UserApartment', entityLabel: 'שיוך לדירה', entityId: '1',
  entityTitle: 'דנה כהן, דירה 1', createdAt: '2026-12-29T10:00:00Z', canRestore: true, currentResidents: ['יוסי לוי'],
  changes: [{ field: 'IsActive', old: 'true', new: 'false' }]
};

let root;
beforeEach(() => {
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  global.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
  global.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
});
afterEach(() => act(() => root.unmount()));

const lastButton = (text) => [...document.querySelectorAll('button')].filter((b) => b.textContent.includes(text)).pop();

test('a removed resident is restored from the details, after a warning about who lives there now', async () => {
  const restore = jest.fn().mockResolvedValue({ message: 'הדייר הוחזר לדירה בהצלחה' });
  const loadPage = jest.fn().mockResolvedValue({ items: [removal], total: 1 });
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(<><ChangeHistoryView loadPage={loadPage} restore={restore} reloadKey={1} /><FeedbackHost /></>));
  expect(host.textContent).toContain('הוסר מהדירה · ניתן לשחזר');

  await act(async () => host.querySelector('tbody tr').click());
  expect(document.body.textContent).toContain('לפני');
  await act(async () => lastButton('שחזר').click());
  expect(document.body.textContent).toContain('בדירה רשומים כרגע יוסי לוי');
  expect(restore).not.toHaveBeenCalled();

  await act(async () => lastButton('שחזר').click());
  expect(restore).toHaveBeenCalledWith(7);
  expect(document.body.textContent).toContain('הדייר הוחזר לדירה בהצלחה');
});
