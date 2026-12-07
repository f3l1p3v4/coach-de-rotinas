import { createGoogleEvent, deleteGoogleEvent, updateGoogleEvent } from './googleCalendarService';

jest.mock('../lib/supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }));
const response = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => jest.restoreAllMocks());

test('moves all-day events preserving the exclusive end date and multi-day duration', async () => {
  fetch.mockResolvedValueOnce(response({ start: { date: '2026-10-17' }, end: { date: '2026-10-19' } }))
    .mockResolvedValueOnce(response({ id: 'event' }));
  await updateGoogleEvent('token', 'event', { text: 'Reunião', date: '2026-10-20' });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    summary: 'Reunião', description: '', start: { date: '2026-10-20' }, end: { date: '2026-10-22' }
  });
  expect(fetch.mock.calls[1][1].method).toBe('PATCH');
});

test('preserves local start time and duration for timed events', async () => {
  const start = new Date(2026, 9, 17, 23, 30);
  fetch.mockResolvedValueOnce(response({ start: { dateTime: start.toISOString() }, end: { dateTime: new Date(+start + 7200000).toISOString() } }))
    .mockResolvedValueOnce(response({ id: 'event' }));
  await updateGoogleEvent('token', 'event', { text: 'Reunião', date: '2026-10-20' });
  const body = JSON.parse(fetch.mock.calls[1][1].body);
  const moved = new Date(body.start.dateTime);
  expect(moved.getDate()).toBe(20);
  expect(moved.getHours()).toBe(23);
  expect(new Date(body.end.dateTime) - moved).toBe(7200000);
});

test('reports Google errors instead of confirming a failed save', async () => {
  fetch.mockResolvedValueOnce(response({ error: { message: 'Sem permissão' } }, false, 403));
  await expect(updateGoogleEvent('token', 'event', { date: '2026-10-20' })).rejects.toThrow('Sem permissão');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('fetches all pages before returning a complete collection', async () => {
  const { fetchGoogleEvents } = require('./googleCalendarService');
  const item = id => ({ id, start: { date: '2026-12-01' }, end: { date: '2026-12-02' } });
  fetch.mockResolvedValueOnce(response({ items: [item('a')], nextPageToken: 'next' })).mockResolvedValueOnce(response({ items: [item('b')] }));
  const result = await fetchGoogleEvents('token', '2026-11-01T00:00:00Z', '2027-02-01T00:00:00Z');
  expect(result.events.map(event => event.id)).toEqual(['a', 'b']);
  expect(fetch.mock.calls[1][0]).toContain('pageToken=next');
  expect(result.events[0].googleEnd).toEqual({ date: '2026-12-02' });
});

test('does not return partial events if a later page fails or lacks items', async () => {
  const { fetchGoogleEvents } = require('./googleCalendarService');
  fetch.mockResolvedValueOnce(response({ items: [], nextPageToken: 'next' })).mockResolvedValueOnce(response({}));
  expect(await fetchGoogleEvents('token', '2026-11-01T00:00:00Z', '2027-02-01T00:00:00Z')).toMatchObject({ events: [], error: expect.any(String) });
});


test('creates a Google event at the chosen local time with its duration', async () => {
  fetch.mockResolvedValueOnce(response({ id: 'event' }));
  await createGoogleEvent('token', { title: 'Consulta', date: '2026-12-07', time: '14:30 - 16:15', description: 'Detalhes' });
  const body = JSON.parse(fetch.mock.calls[0][1].body);
  expect(body).toEqual({ summary: 'Consulta', description: 'Detalhes',
    start: { dateTime: new Date(2026, 11, 7, 14, 30).toISOString() },
    end: { dateTime: new Date(2026, 11, 7, 16, 15).toISOString() } });
  expect(body.start.dateTime).toBe(process.env.TZ === 'America/Campo_Grande' ? '2026-12-07T18:30:00.000Z' : new Date(2026, 11, 7, 14, 30).toISOString());
  expect(body.end.dateTime).toBe(process.env.TZ === 'America/Campo_Grande' ? '2026-12-07T20:15:00.000Z' : new Date(2026, 11, 7, 16, 15).toISOString());
});

test.each(['14:30 - 14:30', '14:30 - 13:00', '14:30 - 25:00', '14h - 16h'])(
  'rejects an invalid interval before calling Google: %s', async time => {
    await expect(createGoogleEvent('token', { title: 'Consulta', date: '2026-12-07', time })).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  }
);


test('deletes only the verified recurring occurrence and accepts an empty 204 response', async () => {
  fetch.mockResolvedValueOnce(response({ id: 'instance/1', recurringEventId: 'series', originalStartTime: { date: '2026-12-07' } }))
    .mockResolvedValueOnce({ ok: true, status: 204 });
  await deleteGoogleEvent('token', 'instance/1');
  expect(fetch.mock.calls[1][0]).toContain('instance%2F1');
  expect(fetch.mock.calls[1][1].method).toBe('DELETE');
});

test.each([
  { id: 'series', recurrence: ['RRULE:FREQ=DAILY'] },
  { id: 'series', recurringEventId: 'parent' },
  { id: 'another' },
  { id: 'series', originalStartTime: { date: '2026-12-07' } }
])('blocks deletion when event or recurrence identity is ambiguous: %p', async event => {
  fetch.mockResolvedValueOnce(response(event));
  await expect(deleteGoogleEvent('token', 'series')).rejects.toThrow('exclusão foi bloqueada');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('remote delete error is reported and a changed account is never deleted', async () => {
  fetch.mockResolvedValueOnce(response({ id: 'event' })).mockResolvedValueOnce(response({ error: { message: 'Sem permissão' } }, false, 403));
  await expect(deleteGoogleEvent('token', 'event')).rejects.toThrow('Sem permissão');
  fetch.mockReset();
  fetch.mockResolvedValueOnce(response({ id: 'event' }));
  await expect(deleteGoogleEvent('token', 'event', () => false)).rejects.toThrow('conta foi alterada');
  expect(fetch).toHaveBeenCalledTimes(1);
});
