import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

let googleAccessToken = null;
let googleTokenUserId = null;
let googleAuthEpoch = 0;

// OAuth credentials stay in memory; application data is stored in Supabase.
if (supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    googleAuthEpoch += 1;
    const userId = session?.user?.id || null;
    if (event === 'SIGNED_OUT' || userId !== googleTokenUserId) googleAccessToken = null;
    googleTokenUserId = userId;
    if (session?.provider_token) {
      googleAccessToken = session.provider_token;
    }
  });
}

/**
 * Inicia o login OAuth com o Google solicitando os escopos de leitura/escrita no Google Calendar.
 */
export async function signInWithGoogleCalendar() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase não está configurado.');
  }

  const redirectUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'https://www.googleapis.com/auth/calendar.events',
      redirectTo: redirectUrl,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent'
      }
    }
  });

  if (error) throw error;
  return data;
}

/**
 * Recupera o Access Token da sessão atual do Supabase.
 */
export async function getGoogleAccessToken() {
  if (!isSupabaseConfigured || !supabase) {
    return googleAccessToken;
  }
  
  const epoch = googleAuthEpoch;
  const { data: { session } } = await supabase.auth.getSession();
  if (epoch !== googleAuthEpoch) return null;
  const userId = session?.user?.id || null;
  if (userId !== googleTokenUserId) googleAccessToken = null;
  googleTokenUserId = userId;
  if (session?.provider_token) {
    googleAccessToken = session.provider_token;
    return session.provider_token;
  }

  return googleAccessToken;
}

/**
 * Salva um token localmente caso retornado na URL/OAuth.
 */
export function setLocalGoogleAccessToken(token) {
  if (token) {
    googleAccessToken = token;
  }
}

/**
 * Busca compromissos do Google Calendar do usuário primário.
 */
export async function fetchGoogleEvents(accessToken, timeMin, timeMax) {
  if (!accessToken) return { events: [], isUnauthorized: true };

  let url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=2500';
  
  if (timeMin) {
    url += `&timeMin=${encodeURIComponent(timeMin)}`;
  } else {
    // Padrão: buscar a partir de 2 meses atrás se timeMin não for informado
    const dMin = new Date();
    dMin.setMonth(dMin.getMonth() - 2);
    url += `&timeMin=${encodeURIComponent(dMin.toISOString())}`;
  }

  if (timeMax) {
    url += `&timeMax=${encodeURIComponent(timeMax)}`;
  }

  try {
    const items = [];
    const seenTokens = new Set();
    let pageToken;
    do {
      const pageUrl = pageToken ? `${url}&pageToken=${encodeURIComponent(pageToken)}` : url;
      const res = await fetch(pageUrl, {
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }
      });
      if (!res.ok) {
        if (res.status === 401) {
          googleAccessToken = null;
          return { events: [], isUnauthorized: true };
        }
        return { events: [], error: `Erro ${res.status}: ${res.statusText}` };
      }
      const data = await res.json();
      if (!Array.isArray(data.items) || (data.nextPageToken != null && (typeof data.nextPageToken !== 'string' || !data.nextPageToken))) {
        return { events: [], error: 'Resposta incompleta da Google Agenda.' };
      }
      items.push(...data.items);
      pageToken = data.nextPageToken;
      if (pageToken && seenTokens.has(pageToken)) return { events: [], error: 'Paginação incompleta da Google Agenda.' };
      if (pageToken) seenTokens.add(pageToken);
    } while (pageToken);
    const activeItems = items.filter(item => item.status !== 'cancelled');
    const validEvent = item => {
      if (!item.id || !item.start || !item.end) return false;
      if (item.start.date && item.end.date) {
        return /^\d{4}-\d{2}-\d{2}$/.test(item.start.date) && /^\d{4}-\d{2}-\d{2}$/.test(item.end.date) && item.end.date > item.start.date;
      }
      if (item.start.dateTime && item.end.dateTime) {
        const start = Date.parse(item.start.dateTime);
        const end = Date.parse(item.end.dateTime);
        return Number.isFinite(start) && Number.isFinite(end) && end > start;
      }
      return false;
    };
    if (activeItems.some(item => !validEvent(item))) {
      return { events: [], error: 'Resposta incompleta da Google Agenda.' };
    }

    const mappedEvents = activeItems.map(item => {
      const startDT = item.start?.dateTime || item.start?.date;
      const endDT = item.end?.dateTime || item.end?.date;
      
      let dateStr = '';
      let timeStr = 'Dia inteiro';

      if (startDT) {
        if (startDT.includes('T')) {
          const d = new Date(startDT);
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          dateStr = `${y}-${m}-${day}`;

          const startTime = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
          let endTime = '';
          if (endDT && endDT.includes('T')) {
            const ed = new Date(endDT);
            endTime = String(ed.getHours()).padStart(2, '0') + ':' + String(ed.getMinutes()).padStart(2, '0');
          }
          timeStr = endTime ? `${startTime} - ${endTime}` : startTime;
        } else {
          // É uma data no formato "YYYY-MM-DD"
          dateStr = startDT;
        }
      }

      // Determinar período (Manhã / Tarde / Noite)
      let period = 'Manhã';
      if (timeStr.includes(':')) {
        const hour = parseInt(timeStr.split(':')[0], 10);
        if (hour >= 12 && hour < 18) period = 'Tarde';
        else if (hour >= 18) period = 'Noite';
      }

      const GOOGLE_COLOR_MAP = {
        '1': '#a4bdfc',
        '2': '#7ae7bf',
        '3': '#dbadff',
        '4': '#ff887c',
        '5': '#fbd75b',
        '6': '#ffb878',
        '7': '#46d6db',
        '8': '#e1e1e1',
        '9': '#5484ed',
        '10': '#51b749',
        '11': '#dc2127'
      };

      const isBirthday = isBirthdayEvent({
        title: item.summary,
        description: item.description
      });

      const eventColor = isBirthday 
        ? '#a855f7' 
        : (item.colorId ? GOOGLE_COLOR_MAP[item.colorId] : '#0284c7');

      return {
        id: item.id,
        title: item.summary || 'Sem Título',
        date: dateStr,
        time: timeStr,
        period,
        calendarColor: eventColor,
        color: '#10b981',
        difficulty: 'low',
        description: item.description || '',
        category: 'Pessoal',
        isBirthday,
        isCalendarEvent: true,
        htmlLink: item.htmlLink,
        googleStart: item.start,
        googleEnd: item.end
      };
    });

    return { events: mappedEvents };
  } catch (err) {
    console.error('Erro ao buscar eventos do Google Calendar:', err);
    return { events: [], error: err.message };
  }
}

/**
 * Verifica se um evento ou texto refere-se a um aniversário.
 */
export function isBirthdayEvent(item) {
  if (!item) return false;
  const title = (item.title || item.summary || item.text || '').toLowerCase();
  const desc = (item.description || '').toLowerCase();
  const fullText = `${title} ${desc}`;
  
  const birthdayRegex = /\b(anivers[aá]rio|birthday|bday|b-day|niver|parab[eé]ns|cumplea[ñn]os)\b/i;
  const birthdayEmojis = ['🎂', '🎈', '🎉', '🍰', '🎁'];
  
  if (birthdayRegex.test(fullText)) return true;
  if (birthdayEmojis.some(emoji => fullText.includes(emoji))) return true;
  return false;
}

/** Interpreta a data e o intervalo como horário local do usuário. */
export function parseLocalEventInterval(date, interval) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  if (!dateMatch) throw new Error('Informe uma data válida para o evento.');
  const timeMatch = /^(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})$/.exec((interval || '').trim());
  if (!timeMatch) throw new Error('Informe o horário no formato HH:MM - HH:MM.');
  const [, year, month, day] = dateMatch.map(Number);
  const [, startHour, startMinute, endHour, endMinute] = timeMatch.map(Number);
  if (startHour > 23 || endHour > 23 || startMinute > 59 || endMinute > 59) {
    throw new Error('Informe horários válidos entre 00:00 e 23:59.');
  }
  if (endHour * 60 + endMinute <= startHour * 60 + startMinute) {
    throw new Error('O horário de fim deve ser posterior ao início no mesmo dia.');
  }
  const localDateTime = (hour, minute) => {
    const value = new Date(year, month - 1, day, hour, minute, 0, 0);
    if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== day || value.getHours() !== hour || value.getMinutes() !== minute) {
      throw new Error('A data ou o horário informado não existe no fuso local.');
    }
    return value.toISOString();
  };
  const start = localDateTime(startHour, startMinute);
  const end = localDateTime(endHour, endMinute);
  if (new Date(end) <= new Date(start)) throw new Error('O horário de fim deve ser posterior ao início no mesmo dia.');
  return { start, end };
}

/** Cria um compromisso no Google com os horários locais escolhidos. */
export async function createGoogleEvent(accessToken, eventData) {
  if (!accessToken) throw new Error('Acesso do Google não autorizado.');
  const { start, end } = parseLocalEventInterval(eventData.date, eventData.time);
  const body = {
    summary: eventData.title,
    description: eventData.description || 'Criado via Daily Planner',
    start: { dateTime: start },
    end: { dateTime: end }
  };

  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errorData = await res.json();
    throw new Error(errorData.error?.message || 'Falha ao criar evento no Google Calendar.');
  }
  return await res.json();
}

/** Exclui apenas um evento ou uma ocorrência identificada, nunca a série. */
export async function deleteGoogleEvent(accessToken, eventId, isCurrentAccount = () => true) {
  if (!accessToken) throw new Error('Reconecte sua Google Agenda para excluir o evento.');
  if (typeof eventId !== 'string' || !eventId) throw new Error('Não foi possível identificar o evento na Google Agenda.');
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;
  const headers = { Authorization: `Bearer ${accessToken}` };
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error('Não foi possível verificar o evento na Google Agenda.');
  const event = await response.json();
  const instance = event?.recurringEventId;
  const hasOriginalStart = Boolean(event?.originalStartTime?.date || event?.originalStartTime?.dateTime);
  if (!event || event.id !== eventId || event.recurrence ||
      (instance && (typeof instance !== 'string' || instance === eventId || !hasOriginalStart)) ||
      (!instance && event.originalStartTime)) {
    throw new Error('Não foi possível distinguir com segurança esta ocorrência da série. A exclusão foi bloqueada.');
  }
  if (!isCurrentAccount()) throw new Error('A conta foi alterada. A exclusão foi cancelada.');
  const deleted = await fetch(url, { method: 'DELETE', headers });
  if (!deleted.ok) {
    let message;
    try { message = (await deleted.json()).error?.message; } catch {}
    throw new Error(message || 'Não foi possível excluir o evento da Google Agenda.');
  }
}

/** Move uma única instância, sem modificar os demais campos do evento. */
export async function moveGoogleEvent(accessToken, eventId, targetDate, isCurrentAccount = () => true) {
  if (!accessToken) throw new Error('Reconecte sua Google Agenda para mover o evento.');
  if (!eventId || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) throw new Error('Não foi possível identificar o evento ou a data.');
  const [year, month, day] = targetDate.split('-').map(Number);
  const localTarget = new Date(year, month - 1, day, 12);
  if (localTarget.getFullYear() !== year || localTarget.getMonth() !== month - 1 || localTarget.getDate() !== day) throw new Error('Data de destino inválida.');
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;
  const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
  const read = async response => {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || 'Não foi possível mover o evento na Google Agenda.');
    return data;
  };
  const original = await read(await fetch(url, { headers }));
  const instance = original?.recurringEventId;
  const hasOriginalStart = Boolean(original?.originalStartTime?.date || original?.originalStartTime?.dateTime);
  if (!original || original.id !== eventId || original.recurrence ||
      (instance && (typeof instance !== 'string' || instance === eventId || !hasOriginalStart)) ||
      (!instance && original.originalStartTime)) {
    throw new Error('Não foi possível distinguir esta ocorrência da série. A movimentação foi bloqueada.');
  }
  let start, end;
  if (original.start?.date && original.end?.date) {
    const duration = Date.parse(`${original.end.date}T00:00:00Z`) - Date.parse(`${original.start.date}T00:00:00Z`);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('A duração do evento é inválida.');
    start = { ...original.start, date: targetDate };
    end = { ...original.end, date: new Date(Date.parse(`${targetDate}T00:00:00Z`) + duration).toISOString().slice(0, 10) };
  } else if (original.start?.dateTime && original.end?.dateTime) {
    const date = new Date(original.start.dateTime);
    const duration = Date.parse(original.end.dateTime) - date.getTime();
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('A duração do evento é inválida.');
    date.setFullYear(year, month - 1, day);
    start = { ...original.start, dateTime: date.toISOString() };
    end = { ...original.end, dateTime: new Date(date.getTime() + duration).toISOString() };
  } else throw new Error('Não foi possível verificar o horário do evento.');
  if (!isCurrentAccount()) throw new Error('A conta foi alterada. A movimentação foi cancelada.');
  return read(await fetch(url, { method: 'PATCH', headers, body: JSON.stringify({ start, end }) }));
}

/** Updates the selected event instance while preserving its time and duration. */
export async function updateGoogleEvent(accessToken, eventId, task) {
  if (!accessToken) throw new Error('Reconecte sua Google Agenda para salvar as alterações.');
  if (!eventId) throw new Error('Compromisso da Google Agenda não encontrado.');
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;
  const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
  const readResponse = async (response) => {
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        googleAccessToken = null;
        throw new Error('Reconecte sua Google Agenda para salvar as alterações.');
      }
      throw new Error(data.error?.message || 'Não foi possível atualizar o compromisso no Google Agenda.');
    }
    return data;
  };
  const original = await readResponse(await fetch(url, { headers }));
  const body = { summary: task.text, description: task.description || '' };
  if (task.date && original.start?.date) {
    const duration = new Date(`${original.end.date}T00:00:00Z`) - new Date(`${original.start.date}T00:00:00Z`);
    body.start = { date: task.date };
    body.end = { date: new Date(new Date(`${task.date}T00:00:00Z`).getTime() + duration).toISOString().slice(0, 10) };
  } else if (task.date && original.start?.dateTime) {
    const start = new Date(original.start.dateTime);
    const duration = new Date(original.end.dateTime) - start;
    const [year, month, day] = task.date.split('-').map(Number);
    start.setFullYear(year, month - 1, day);
    body.start = { ...original.start, dateTime: start.toISOString() };
    body.end = { ...original.end, dateTime: new Date(start.getTime() + duration).toISOString() };
  }
  return readResponse(await fetch(url, { method: 'PATCH', headers, body: JSON.stringify(body) }));
}
