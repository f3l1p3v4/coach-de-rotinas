import { createCalendarSync, calendarRange } from './calendarSync';

jest.mock('../lib/supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }));
const event = (id, date, extra = {}) => ({ id, date, ...extra });
function setup(events) {
  let snapshot = { ready: true, userId: 'a', generation: 1, data: { google_calendar_events: events } };
  const store = {
    getSnapshot: () => snapshot,
    read: jest.fn(() => snapshot.data.google_calendar_events),
    flush: jest.fn().mockResolvedValue(),
    write: jest.fn((key, value) => { snapshot = { ...snapshot, data: { ...snapshot.data, [key]: value } }; })
  };
  return { store, change: value => { snapshot = { ...snapshot, ...value }; } };
}
const date = new Date(2026, 11, 15);

test('successful synchronization removes deleted events only within the interval', async () => {
  const { store } = setup([event('old', '2026-11-02'), event('outside', '2027-02-01'), event('keep', '2026-12-01')]);
  const sync = createCalendarSync(store, jest.fn().mockResolvedValue({ events: [event('keep', '2026-12-01', { title: 'Atualizado' })] }));
  await sync.sync('token', date);
  expect(store.read()).toEqual([event('outside', '2027-02-01'), event('keep', '2026-12-01', { title: 'Atualizado' })]);
});

test.each([{ error: 'offline' }, { isUnauthorized: true }, {}])('failure or incomplete response preserves the cache: %p', async result => {
  const { store } = setup([event('old', '2026-12-01')]);
  await createCalendarSync(store, jest.fn().mockResolvedValue(result)).sync('token', date);
  expect(store.write).not.toHaveBeenCalled();
});

test('month boundaries use local midnight and exclusive end across the year', () => {
  const range = calendarRange(date);
  expect(range.startDate).toBe('2026-11-01');
  expect(range.endDate).toBe('2027-02-01');
  expect(new Date(range.start)).toEqual(new Date(2026, 10, 1));
  expect(new Date(range.end)).toEqual(new Date(2027, 1, 1));
});

test('out-of-order responses cannot overwrite the latest synchronization', async () => {
  const { store } = setup([]);
  let respondOld;
  const fetchEvents = jest.fn().mockImplementationOnce(() => new Promise(resolve => { respondOld = resolve; })).mockResolvedValueOnce({ events: [event('new', '2026-12-01')] });
  const sync = createCalendarSync(store, fetchEvents);
  const old = sync.sync('token', date);
  await sync.sync('token', date);
  respondOld({ events: [event('old', '2026-12-01')] });
  expect(await old).toEqual({ stale: true });
  expect(store.read()).toEqual([event('new', '2026-12-01')]);
});

test('late response cannot write after account or generation change', async () => {
  const { store, change } = setup([]);
  let respond;
  const sync = createCalendarSync(store, () => new Promise(resolve => { respond = resolve; }));
  const pending = sync.sync('token', date);
  change({ userId: 'b', generation: 2 });
  respond({ events: [event('old', '2026-12-01')] });
  expect(await pending).toEqual({ stale: true });
  expect(store.write).not.toHaveBeenCalled();
});

test('all-day multi-day and timed events use their full overlap with the requested range', async () => {
  const { store } = setup([
    event('all', '2026-10-30', { googleStart: { date: '2026-10-30' }, googleEnd: { date: '2026-11-02' } }),
    event('timed', '2026-10-31', { googleStart: { dateTime: new Date(2026, 9, 31, 23).toISOString() }, googleEnd: { dateTime: new Date(2026, 10, 1, 1).toISOString() } }),
    event('outside', '2026-10-01')
  ]);
  await createCalendarSync(store, jest.fn().mockResolvedValue({ events: [] })).sync('token', date);
  expect(store.read()).toEqual([event('outside', '2026-10-01')]);
});
