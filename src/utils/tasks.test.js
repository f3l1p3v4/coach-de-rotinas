import { getPendingPastDates } from './tasks';

test('groups past pending tasks by their original local date without changing data', () => {
  const tasks = [
    { id: 'a', date: '2026-12-05', status: 'pending' },
    { id: 'b', date: '2026-12-05' },
    { id: 'done', date: '2026-12-06', completed: true },
    { id: 'failed', date: '2026-12-06', status: 'failed' },
    { id: 'history', date: '2026-12-06' },
    { id: 'today', date: '2026-12-07' },
    { id: 'future', date: '2026-12-08' }
  ];
  const original = JSON.stringify(tasks);
  expect(getPendingPastDates(tasks, { 'history_2026-12-06': { status: 'completed' } }, '2026-12-07'))
    .toEqual([{ date: '2026-12-05', count: 2 }]);
  expect(JSON.stringify(tasks)).toBe(original);
});

test('counts only pending recurring occurrences, respecting history, exclusions and end date', () => {
  const tasks = [{ id: 'r', date: '2026-11-30', isRecurring: true, recurringDays: [1], deletedDates: ['2026-12-07'], recurringUntil: '2026-12-21' }];
  const history = { 'r_2026-11-30': { status: 'completed' } };
  expect(getPendingPastDates(tasks, history, '2026-12-22')).toEqual([{ date: '2026-12-14', count: 1 }]);
  expect(getPendingPastDates(tasks, { ...history, 'r_2026-12-14': { status: 'failed' } }, '2026-12-22')).toEqual([]);
});

test('uses the history state when an old task has been reopened', () => {
  expect(getPendingPastDates([{ id: 'a', date: '2026-12-31', completed: true }], { 'a_2026-12-31': { status: 'pending' } }, '2027-01-01'))
    .toEqual([{ date: '2026-12-31', count: 1 }]);
});
