import { isTaskForDate, resolveTaskOccurrence, completeOccurrenceHistory, resetOccurrenceHistory, setRecurringOccurrenceStatus, resetRecurringOccurrence, markOccurrenceDeleted, deleteRecurringDate, endRecurrence } from './taskOccurrences';

const today = '2026-12-07'; // Monday
const recurring = { id: 'r', isRecurring: true, date: '2026-12-07', recurringDays: ['1'], subtasks: [{ id: 's', completed: true }] };

test('selection respects local weekdays, inclusive start, exclusive end and deleted dates', () => {
  expect(isTaskForDate(recurring, '2026-11-30', {}, today)).toBe(false);
  expect(isTaskForDate(recurring, today, {}, today)).toBe(true);
  expect(isTaskForDate(recurring, '2026-12-08', {}, today)).toBe(false);
  expect(isTaskForDate(endRecurrence(recurring, '2026-12-14'), '2026-12-14', {}, today)).toBe(false);
  expect(isTaskForDate(deleteRecurringDate(recurring, today), today, {}, today)).toBe(false);
  expect(isTaskForDate(recurring, today, markOccurrenceDeleted({}, 'r', today), today)).toBe(false);
  expect(isTaskForDate({ id: 'p' }, today, {}, today)).toBe(true);
});

test('daily history takes precedence and subtasks stay isolated between occurrences', () => {
  const key = `r_${today}`;
  const history = { [key]: { status: 'failed', observation: 'não deu', subtasks: [{ id: 's', completed: true }] } };
  const task = { ...recurring, completedDates: [today] };
  expect(resolveTaskOccurrence(task, today, today, history)).toMatchObject({ status: 'failed', completed: false, observation: 'não deu', subtasks: [{ completed: true }] });
  expect(resolveTaskOccurrence(task, today, today, {})).toMatchObject({ status: 'completed', completed: true, subtasks: [{ completed: false }] });
  const calendar = { id: 'calendar-x', isCalendarEvent: true };
  expect(resolveTaskOccurrence(calendar, today, today, history)).toBe(calendar);
});

test('completion and reset affect only the selected occurrence and retain other days', () => {
  const other = '2026-12-14';
  const original = { ...recurring, completedDates: [today], failedDates: [other], status: 'completed', completed: true };
  const failed = setRecurringOccurrenceStatus(original, other, today, 'completed', 'ok');
  expect(failed).toMatchObject({ completedDates: [today, other], failedDates: [], completed: true, status: 'completed', dateObservations: { [other]: 'ok' } });
  expect(resetRecurringOccurrence(failed, other, today)).toMatchObject({ completedDates: [today], completed: true, dateObservations: {} });
  expect(original.failedDates).toEqual([other]);
  const history = completeOccurrenceHistory({ [`r_${today}`]: { startedAt: 'start' } }, 'r', today, 'completed', 'feito', 'end', recurring);
  expect(history[`r_${today}`]).toMatchObject({ status: 'completed', startedAt: 'start', completedAt: 'end', observation: 'feito' });
  expect(resetOccurrenceHistory(history, `r_${today}`)[`r_${today}`]).toMatchObject({ status: 'pending', startedAt: 'start', completedAt: null });
});

test('deleting one recurring day is idempotent and stopping a series preserves its other data', () => {
  const removed = deleteRecurringDate(recurring, today);
  expect(deleteRecurringDate(removed, today)).toBe(removed);
  expect(endRecurrence(removed, '2026-12-14')).toMatchObject({ deletedDates: [today], recurringUntil: '2026-12-14' });
});

test('selection and occurrence projection keep the manual task order', () => {
  const tasks = [{ id: 'third', date: today }, { id: 'hidden', date: '2026-12-08' }, { id: 'first', date: today }, { ...recurring, id: 'second' }];
  const visible = tasks.filter(task => isTaskForDate(task, today, {}, today)).map(task => resolveTaskOccurrence(task, today, today, {}));
  expect(visible.map(task => task.id)).toEqual(['third', 'first', 'second']);
});
