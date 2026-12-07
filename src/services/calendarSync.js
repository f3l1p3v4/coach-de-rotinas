import { workspaceStore } from './workspaceStore';
import { fetchGoogleEvents } from './googleCalendarService';

const KEY = 'google_calendar_events';
const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Local midnight boundaries avoid UTC date shifts at the ends of a month.
export function calendarRange(date) {
  const start = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 2, 1);
  return { start: start.toISOString(), end: end.toISOString(), startDate: dateKey(start), endDate: dateKey(end) };
}

export function createCalendarSync(store, fetchEvents) {
  let sequence = 0;
  const account = () => {
    const snapshot = store.getSnapshot();
    if (!snapshot.ready || !snapshot.userId) throw new Error('A conta ainda não foi carregada.');
    return { userId: snapshot.userId, generation: snapshot.generation };
  };
  const current = identity => {
    const snapshot = store.getSnapshot();
    return snapshot.ready && snapshot.userId === identity.userId && snapshot.generation === identity.generation;
  };
  const save = (events, identity) => {
    if (!current(identity)) return false;
    store.write(KEY, events, identity.userId);
    return true;
  };
  const overlaps = (event, range) => {
    const start = event.googleStart;
    const end = event.googleEnd;
    if (start?.dateTime && end?.dateTime) return Date.parse(start.dateTime) < Date.parse(range.end) && Date.parse(end.dateTime) > Date.parse(range.start);
    if (start?.date && end?.date) return start.date < range.endDate && end.date > range.startDate;
    return typeof event.date === 'string' && event.date >= range.startDate && event.date < range.endDate;
  };
  return {
    async sync(token, date) {
      const identity = account();
      const request = ++sequence;
      const range = calendarRange(date);
      const result = await fetchEvents(token, range.start, range.end);
      if (request !== sequence || !current(identity)) return { stale: true };
      if (result.error || result.isUnauthorized || !Array.isArray(result.events)) return result.error || result.isUnauthorized ? result : { error: 'Resposta incompleta da Google Agenda.' };
      const cached = store.read(KEY, identity.userId);
      const events = [...new Map([...cached.filter(event => !overlaps(event, range)), ...result.events].map(event => [event.id, event])).values()];
      save(events, identity);
      await store.flush();
      if (request !== sequence || !current(identity)) return { stale: true };
      return { events: result.events };
    },
    update(updater) {
      const identity = account();
      sequence += 1;
      save(updater(store.read(KEY, identity.userId)), identity);
    }
  };
}

export const calendarSync = createCalendarSync(workspaceStore, fetchGoogleEvents);
