import { workspaceStore } from '../../services/workspaceStore';
import { calendarSync } from '../../services/calendarSync';
import AppIcon from '../AppIcon';
import React, { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { 
  CalendarBlank, 
  CaretLeft, 
  CaretRight, 
  Plus, 
  X, 
  Clock, 
  Trash,
  PlusCircle,
  Tag
} from '@phosphor-icons/react';
import { toast } from '../../services/notifications';

import { 
  signInWithGoogleCalendar, 
  getGoogleAccessToken, 
  createGoogleEvent,
  deleteGoogleEvent,
  moveGoogleEvent,
  parseLocalEventInterval
} from '../../services/googleCalendarService';
import { supabase } from '../../lib/supabaseClient';

import './styles.css';

const EVENT_COLORS = [
  '#10b981', // Verde
  '#0284c7', // Azul
  '#8b5cf6', // Roxo
  '#ef4444', // Vermelho
  '#d97706', // Laranja / Amarelo
  '#ec4899', // Rosa
  '#0d9488'  // Teal
];

function getEventColor(evt) {
  if (!evt) return EVENT_COLORS[0];
  if (evt.calendarColor) return evt.calendarColor;
  if (evt.color) return evt.color;
  let hash = 0;
  const str = evt.id || evt.title || '';
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % EVENT_COLORS.length;
  return EVENT_COLORS[index];
}

function parseTimeAndPeriod(timeStr, defaultPeriod = 'Manhã') {
  if (!timeStr || timeStr === 'Dia inteiro') {
    return { time: '09:00', period: defaultPeriod || 'Manhã' };
  }
  const match = timeStr.match(/(\d{1,2}:\d{2})/);
  if (match) {
    const rawTime = match[1];
    const [hStr, mStr] = rawTime.split(':');
    const h = parseInt(hStr, 10);
    const formattedTime = `${String(h).padStart(2, '0')}:${mStr}`;
    let period = 'Manhã';
    if (h >= 12 && h < 18) period = 'Tarde';
    else if (h >= 18) period = 'Noite';
    return { time: formattedTime, period };
  }
  return { time: '09:00', period: defaultPeriod || 'Manhã' };
}

function getTodayStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function GoogleCalendarLogo({ size = 28 }) {
  return <CalendarBlank size={size} color="var(--primary-bg)" weight="duotone" aria-label="Google Agenda" />;
}

function GoogleCalendarCard({ onClose, onAddTaskFromCalendar, selectedDate }) {
  const [viewMode, setViewMode] = useState('month'); // 'month' ou 'week'
  const [currentDate, setCurrentDate] = useState(new Date());
  const events = useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot).data.google_calendar_events || [];

  const [googleToken, setGoogleToken] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState('');
  const draggedEvent = useRef(null);
  const movingEvent = useRef(false);
  const [dropDate, setDropDate] = useState(null);

  const [selectedEventDetail, setSelectedEventDetail] = useState(null);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [detailTime, setDetailTime] = useState('09:00');
  const [detailPeriod, setDetailPeriod] = useState('Manhã');
  const [detailSubtasks, setDetailSubtasks] = useState([]);
  const [newDetailSubtaskText, setNewDetailSubtaskText] = useState('');

  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(getTodayStr());
  const [newTime, setNewTime] = useState('09:00 - 10:00');
  const [eventTimeError, setEventTimeError] = useState('');
  const [newPeriod, setNewPeriod] = useState('Manhã');
  const [newDesc, setNewDesc] = useState('');

  const loadRealGoogleEvents = useCallback(async (token, dateRef = currentDate) => {
    if (!token) return;
    setIsSyncing(true);
    setSyncStatusMsg('Sincronizando com Google Calendar...');
    try {
      const res = await calendarSync.sync(token, dateRef);
      if (res.stale) return;
      if (res.isUnauthorized) {
        setGoogleToken(null);
        setSyncStatusMsg('Sessão do Google expirada. Clique em "Conectar Google Agenda".');
        return;
      }
      if (res.error) {
        setSyncStatusMsg(`Erro ao conectar com Google: ${res.error}`);
        return;
      }
      const fetchedList = res.events;
      if (fetchedList.length > 0) {
        setSyncStatusMsg(`Sincronizado! ${fetchedList.length} evento(s) carregado(s).`);
      } else {
        setSyncStatusMsg('Conectado ao Google Agenda (nenhum evento neste período).');
      }
    } catch (err) {
      console.error('Erro ao recarregar eventos do Google:', err);
      setSyncStatusMsg('Erro ao conectar com Google.');
    } finally {
      setIsSyncing(false);
    }
  }, [currentDate]);

  useEffect(() => {
    let authSub = null;
    if (supabase) {
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        const current = workspaceStore.getSnapshot();
        if (session?.provider_token && current.ready && current.userId === session.user?.id) {
          setGoogleToken(session.provider_token);
          loadRealGoogleEvents(session.provider_token, currentDate);
        }
      });
      authSub = data?.subscription;
    }

    async function checkGoogleAuthAndFetch() {
      const identity = workspaceStore.getSnapshot();
      try {
        const token = await getGoogleAccessToken();
        const current = workspaceStore.getSnapshot();
        if (token && current.ready && current.userId === identity.userId && current.generation === identity.generation) {
          setGoogleToken(token);
          loadRealGoogleEvents(token, currentDate);
        }
      } catch (e) {
        console.warn('Google Calendar token check failed:', e);
      }
    }
    checkGoogleAuthAndFetch();

    return () => {
      if (authSub) authSub.unsubscribe();
    };
  }, [currentDate, loadRealGoogleEvents]);

  const handleConnectGoogle = async () => {
    try {
      setSyncStatusMsg('Redirecionando para login do Google...');
      await signInWithGoogleCalendar();
    } catch (err) {
      toast.error(err.message || 'Erro ao conectar com Google Agenda.');
    }
  };


  const handlePrev = () => {
    const d = new Date(currentDate);
    if (viewMode === 'month') {
      d.setDate(1);
      d.setMonth(d.getMonth() - 1);
    } else {
      d.setDate(d.getDate() - 7);
    }
    setCurrentDate(d);
  };

  const handleNext = () => {
    const d = new Date(currentDate);
    if (viewMode === 'month') {
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
    } else {
      d.setDate(d.getDate() + 7);
    }
    setCurrentDate(d);
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      parseLocalEventInterval(newDate, newTime);
      setEventTimeError('');
    } catch (error) {
      setEventTimeError(error.message);
      return;
    }

    const newEvt = {
      id: 'evt-' + Date.now(),
      title: newTitle.trim(),
      date: newDate,
      time: newTime,
      period: newPeriod,
      description: newDesc.trim()
    };

    const identity = workspaceStore.getSnapshot();
    setIsSyncing(true);
    try {
      if (!googleToken) throw new Error('Conecte sua Google Agenda para criar o evento.');
      await createGoogleEvent(googleToken, newEvt);
      const current = workspaceStore.getSnapshot();
      if (!current.ready || current.userId !== identity.userId || current.generation !== identity.generation) return;
      setNewTitle('');
      setNewDesc('');
      setIsAddingEvent(false);
      await loadRealGoogleEvents(googleToken, new Date(`${newDate}T12:00:00`));
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar no Google Calendar.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteEvent = async (event) => {
    if (!event || isDeletingEvent) return;
    if (!window.confirm('Excluir este evento ou ocorrência da Google Agenda?')) return;
    const identity = workspaceStore.getSnapshot();
    const isCurrentAccount = () => {
      const current = workspaceStore.getSnapshot();
      return current.ready && current.userId === identity.userId && current.generation === identity.generation;
    };
    setIsDeletingEvent(true);
    let deletedRemotely = false;
    try {
      await deleteGoogleEvent(googleToken, event.id, isCurrentAccount);
      deletedRemotely = true;
      if (!isCurrentAccount()) return;
      calendarSync.update(prev => prev.filter(evt => evt.id !== event.id));
      await workspaceStore.flush();
      if (!isCurrentAccount()) return;
      setSelectedEventDetail(null);
      toast.success('Evento excluído da Google Agenda.');
    } catch (err) {
      if (isCurrentAccount()) toast.error(deletedRemotely
        ? 'O evento foi excluído do Google, mas a alteração ainda não foi salva no Focus Task.'
        : err.message || 'Não foi possível excluir o evento da Google Agenda.');
    } finally {
      setIsDeletingEvent(false);
    }
  };

  const handleOpenEventDetail = (evt) => {
    setSelectedEventDetail(evt);
    const { time, period } = parseTimeAndPeriod(evt.time, evt.period);
    setDetailTime(time);
    setDetailPeriod(period);
    setDetailSubtasks([]);
    setNewDetailSubtaskText('');
  };

  const handleDetailTimeChange = (newTime) => {
    setDetailTime(newTime);
    if (newTime) {
      const hour = parseInt(newTime.split(':')[0], 10);
      if (!isNaN(hour)) {
        if (hour >= 12 && hour < 18) setDetailPeriod('Tarde');
        else if (hour >= 18) setDetailPeriod('Noite');
        else setDetailPeriod('Manhã');
      }
    }
  };

  const handleAddDetailSubtask = (e) => {
    e.preventDefault();
    if (!newDetailSubtaskText.trim()) return;
    const newSub = {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      text: newDetailSubtaskText.trim(),
      completed: false
    };
    setDetailSubtasks(prev => [...prev, newSub]);
    setNewDetailSubtaskText('');
  };

  const handleRemoveDetailSubtask = (subId) => {
    setDetailSubtasks(prev => prev.filter(s => s.id !== subId));
  };

  const handleAddEventToTasks = (evt, e) => {
    if (e) e.stopPropagation();
    if (onAddTaskFromCalendar && evt) {
      const eventColor = getEventColor(evt);
      onAddTaskFromCalendar({
        text: evt.title,
        description: evt.description || `Agendado do Google Agenda`,
        time: detailTime,
        period: detailPeriod,
        subtasks: detailSubtasks,
        color: eventColor,
        date: selectedDate || evt.date || getTodayStr()
      });
    }
  };

  const handleDragStart = (evt, e) => {
    draggedEvent.current = evt;
    const { time, period } = parseTimeAndPeriod(evt.time, evt.period);
    const eventColor = getEventColor(evt);
    const payload = JSON.stringify({
      text: evt.title,
      description: evt.description ? `${evt.description} (Horário: ${evt.time || ''})` : `Agendado: ${evt.time || 'Dia inteiro'}`,
      time: time,
      period: period,
      subtasks: [],
      color: eventColor,
      date: selectedDate || getTodayStr()
    });
    e.dataTransfer.setData('application/json', payload);
    e.dataTransfer.setData('text/plain', payload);
  };

  const handleDropOnDay = async (event, date) => {
    if (!draggedEvent.current) return;
    event.preventDefault();
    event.stopPropagation();
    const item = draggedEvent.current;
    draggedEvent.current = null;
    setDropDate(null);
    if (item.date === date || movingEvent.current) return;
    const identity = workspaceStore.getSnapshot();
    const isCurrentAccount = () => {
      const current = workspaceStore.getSnapshot();
      return current.ready && current.userId === identity.userId && current.generation === identity.generation;
    };
    const data = identity.data || {};
    const dates = [item.date, date];
    if (dates.some(day => data.daily_task_history?.[`calendar-${item.id}_${day}`] ||
      data.calendar_completed_map?.[`${day}_${item.id}`] || data.calendar_status_map?.[`${day}_${item.id}`] ||
      data.calendar_hidden_ids?.[`${day}_${item.id}`])) {
      toast.error('Este evento tem registros no planejador. Não é possível movê-lo sem perder a associação com esses registros.');
      return;
    }
    movingEvent.current = true;
    setIsSyncing(true);
    let moved = false;
    try {
      await moveGoogleEvent(googleToken, item.id, date, isCurrentAccount);
      moved = true;
      if (!isCurrentAccount()) return;
      const result = await calendarSync.sync(googleToken, new Date(`${date}T12:00:00`));
      if (!isCurrentAccount()) return;
      if (result.stale || result.error || result.isUnauthorized || !Array.isArray(result.events)) throw new Error('Falha ao atualizar o calendário.');
      toast.success('Evento movido na Google Agenda.');
    } catch (error) {
      if (isCurrentAccount()) toast.error(moved ? 'O evento foi movido no Google, mas não foi possível atualizar o Focus Task. Recarregue a agenda.' : error.message || 'Não foi possível mover o evento.');
    } finally {
      movingEvent.current = false;
      setIsSyncing(false);
    }
  };

  const dayDropProps = date => ({
    'aria-label': `Dia ${date}`,
    onDragOver: e => { if (draggedEvent.current) { e.preventDefault(); setDropDate(date); } },
    onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setDropDate(current => current === date ? null : current); },
    onDrop: e => handleDropOnDay(e, date)
  });

  // Funções auxiliares para montar o calendário
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const monthNames = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  // Grade de dias no Modo Mês
  const getMonthDaysGrid = () => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    
    const startingDayOfWeek = firstDay.getDay(); // 0 = Domingo
    const totalDays = lastDay.getDate();

    const days = [];

    // Dias do mês anterior
    const prevMonthDate = new Date(year, month, 0);
    const prevMonthLastDay = prevMonthDate.getDate();
    const prevYear = prevMonthDate.getFullYear();
    const prevMonthStr = String(prevMonthDate.getMonth() + 1).padStart(2, '0');

    for (let i = startingDayOfWeek - 1; i >= 0; i--) {
      const d = prevMonthLastDay - i;
      const dayStr = String(d).padStart(2, '0');
      days.push({
        day: d,
        isCurrentMonth: false,
        dateStr: `${prevYear}-${prevMonthStr}-${dayStr}`
      });
    }

    // Dias do mês atual
    for (let d = 1; d <= totalDays; d++) {
      const monthStr = String(month + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      const dateStr = `${year}-${monthStr}-${dayStr}`;
      days.push({
        day: d,
        isCurrentMonth: true,
        dateStr
      });
    }

    // Completar última semana
    const nextMonthDate = new Date(year, month + 1, 1);
    const nextYear = nextMonthDate.getFullYear();
    const nextMonthStr = String(nextMonthDate.getMonth() + 1).padStart(2, '0');
    const remaining = (7 - (days.length % 7)) % 7;

    for (let i = 1; i <= remaining; i++) {
      const dayStr = String(i).padStart(2, '0');
      days.push({
        day: i,
        isCurrentMonth: false,
        dateStr: `${nextYear}-${nextMonthStr}-${dayStr}`
      });
    }

    return days;
  };

  // Dias da Semana no Modo Semana
  const getWeekDaysGrid = () => {
    const current = new Date(currentDate);
    const dayOfWeek = current.getDay(); // 0 = Domingo
    const sunday = new Date(current);
    sunday.setDate(current.getDate() - dayOfWeek);

    const weekDays = [];
    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dayNum = String(d.getDate()).padStart(2, '0');
      weekDays.push({
        dayName: dayNames[i],
        dayNumber: d.getDate(),
        dateStr: `${y}-${m}-${dayNum}`
      });
    }

    return weekDays;
  };

  const todayStr = getTodayStr();

  return (
    <div className="google-calendar-card">
      <div className="calendar-card-header">
        <div className="header-title-wrapper">
          <GoogleCalendarLogo size={28} />
          <h3>Google Agenda</h3>
        </div>

        <div className="calendar-view-toggle">
          <button 
            className={`view-btn ${viewMode === 'month' ? 'active' : ''}`}
            onClick={() => setViewMode('month')}
          >
            Mês
          </button>
          <button 
            className={`view-btn ${viewMode === 'week' ? 'active' : ''}`}
            onClick={() => setViewMode('week')}
          >
            Semana
          </button>
        </div>

        {onClose && (
          <button className="calendar-close-btn" onClick={onClose} title="Fechar">
            <X size={20} />
          </button>
        )}
      </div>

      {/* Barra de Status de Conexão com o Google */}
      <div className="google-sync-status-bar">
        {googleToken ? (
          <div className="status-connected">
            <AppIcon name="check" size={14} />
            <span>{syncStatusMsg || 'Sincronizado com Google Calendar'}</span>
            <button 
              className="sync-reload-btn" 
              onClick={() => loadRealGoogleEvents(googleToken, currentDate)}
              disabled={isSyncing}
            >
              {isSyncing ? 'Carregando...' : 'Recarregar'}
            </button>
          </div>
        ) : (
          <div className="status-disconnected">
            <span>Conecte sua conta do Google para importar seus agendamentos automaticamente:</span>
            <button className="connect-google-btn" onClick={handleConnectGoogle}>
              Conectar Google Agenda
            </button>
          </div>
        )}
      </div>

      <div className="calendar-nav-bar">
        <div className="nav-controls">
          <button className="nav-btn" onClick={handlePrev} title="Anterior">
            <CaretLeft size={16} />
          </button>
          <button className="nav-today-btn" onClick={handleToday}>
            Hoje
          </button>
          <button className="nav-btn" onClick={handleNext} title="Próximo">
            <CaretRight size={16} />
          </button>
        </div>

        <span className="current-label">
          {monthNames[month]} {year}
        </span>

        <button 
          className="add-evt-shortcut-btn"
          onClick={() => setIsAddingEvent(!isAddingEvent)}
        >
          <Plus size={16} />
          <span>Novo Evento</span>
        </button>
      </div>

      {isAddingEvent && (
        <form className="add-event-form" onSubmit={handleCreateEvent}>
          <h4>Criar Evento no Google Agenda</h4>
          <div className="form-row">
            <input 
              type="text" 
              className="title-input" 
              placeholder="Título do evento..." 
              value={newTitle} 
              onChange={e => setNewTitle(e.target.value)}
              required
            />
          </div>
          <div className="form-row">
            <input 
              type="date" 
              value={newDate} 
              onChange={e => { setNewDate(e.target.value); setEventTimeError(''); }}
              aria-label="Data do evento"
            />
            <input 
              type="text" 
              placeholder="09:00 - 10:00" 
              value={newTime} 
              onChange={e => { setNewTime(e.target.value); setEventTimeError(''); }}
              aria-label="Horário de início e fim"
              aria-invalid={Boolean(eventTimeError)}
              aria-describedby={eventTimeError ? 'calendar-event-time-error' : undefined}
            />
            <select value={newPeriod} onChange={e => setNewPeriod(e.target.value)}>
              <option value="Manhã">Manhã</option>
              <option value="Tarde">Tarde</option>
              <option value="Noite">Noite</option>
            </select>
          </div>
          {eventTimeError && <p id="calendar-event-time-error" role="alert">{eventTimeError}</p>}
          <textarea 
            placeholder="Descrição ou observações adicionais..."
            value={newDesc}
            onChange={e => setNewDesc(e.target.value)}
          />
          <div className="form-actions">
            <button type="button" className="cancel-btn" onClick={() => setIsAddingEvent(false)}>
              Cancelar
            </button>
            <button type="submit" className="save-btn">
              Salvar no Calendário
            </button>
          </div>
        </form>
      )}

      <div className="calendar-drag-hint">
        <AppIcon name="lightbulb" /> <span><strong>Dica:</strong> Arraste um evento para outro dia ou para a lista de tarefas, ou clique para ver detalhes.</span>
      </div>

      {viewMode === 'month' ? (
        <div className="month-grid-wrapper">
          <div className="weekdays-header">
            <span>Dom</span><span>Seg</span><span>Ter</span><span>Qua</span><span>Qui</span><span>Sex</span><span>Sáb</span>
          </div>
          <div className="days-grid">
            {getMonthDaysGrid().map((item, index) => {
              const dayEvents = events.filter(e => e.date === item.dateStr);
              const isToday = item.dateStr === todayStr;

              return (
                <div 
                  key={index} 
                  className={`day-cell ${!item.isCurrentMonth ? 'other-month' : ''} ${isToday ? 'is-today' : ''} ${dropDate === item.dateStr ? 'calendar-drop-target' : ''}`}
                  {...dayDropProps(item.dateStr)}
                >
                  <span className="day-number">{item.day}</span>
                  <div className="cell-events">
                    {dayEvents.slice(0, 2).map(evt => (
                      <div 
                        key={evt.id} 
                        className="event-badge"
                        style={{ backgroundColor: getEventColor(evt) }}
                        draggable="true"
                        onDragStart={(e) => handleDragStart(evt, e)}
                        onDragEnd={() => { draggedEvent.current = null; setDropDate(null); }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEventDetail(evt);
                        }}
                        title={`${evt.title} (${evt.time}) - Clique para detalhes ou arraste para tarefas`}
                      >
                        <span className="evt-title">{evt.title}</span>
                      </div>
                    ))}
                    {dayEvents.length > 2 && (
                      <span 
                        className="more-events-indicator"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEventDetail(dayEvents[2]);
                        }}
                        title={`${dayEvents.length - 2} mais evento(s) neste dia`}
                      >
                        +{dayEvents.length - 2} mais
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="week-grid-wrapper">
          <div className="week-days-columns">
            {getWeekDaysGrid().map((col, idx) => {
              const dayEvents = events.filter(e => e.date === col.dateStr);
              const isToday = col.dateStr === todayStr;

              return (
                <div key={idx} className={`week-col ${isToday ? 'is-today' : ''} ${dropDate === col.dateStr ? 'calendar-drop-target' : ''}`} {...dayDropProps(col.dateStr)}>
                  <div className="week-col-header">
                    <span className="col-day-name">{col.dayName}</span>
                    <span className="col-day-num">{col.dayNumber}</span>
                  </div>
                  <div className="week-col-events">
                    {dayEvents.length === 0 ? (
                      <span className="no-events-text">Sem eventos</span>
                    ) : (
                      dayEvents.map(evt => (
                        <div 
                          key={evt.id} 
                          className="event-badge week-badge"
                          style={{ backgroundColor: getEventColor(evt) }}
                          draggable="true"
                          onDragStart={(e) => handleDragStart(evt, e)}
                          onDragEnd={() => { draggedEvent.current = null; setDropDate(null); }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEventDetail(evt);
                          }}
                          title={`${evt.title} (${evt.time}) - Clique para detalhes ou arraste`}
                        >
                          <span className="evt-title">{evt.title}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal de Detalhes do Evento ao Clicar */}
      {selectedEventDetail && (
        <div className="event-detail-backdrop" onClick={() => setSelectedEventDetail(null)}>
          <div className="event-detail-card" onClick={(e) => e.stopPropagation()}>
            <div 
              className="event-detail-header" 
              style={{ backgroundColor: getEventColor(selectedEventDetail) }}
            >
              <div className="event-detail-title-group">
                <span className="event-detail-icon"><AppIcon name={selectedEventDetail.isBirthday ? "trophy" : "calendar"} size={28} /></span>
                <h4>{selectedEventDetail.title}</h4>
              </div>
              <button 
                className="event-detail-close-btn"
                onClick={() => setSelectedEventDetail(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="event-detail-content">
              <div className="detail-item">
                <CalendarBlank size={18} className="detail-icon" />
                <span><strong>Data:</strong> {selectedEventDetail.date}</span>
              </div>

              <div className="detail-edit-grid">
                <div className="detail-item-col">
                  <label><Clock size={16} /> Horário</label>
                  <input 
                    type="time" 
                    value={detailTime} 
                    onChange={(e) => handleDetailTimeChange(e.target.value)} 
                    className="detail-time-input"
                  />
                </div>

                <div className="detail-item-col">
                  <label><Tag size={16} /> Período</label>
                  <select 
                    value={detailPeriod} 
                    onChange={(e) => setDetailPeriod(e.target.value)}
                    className="detail-period-select"
                  >
                    <option value="Manhã">Manhã</option>
                    <option value="Tarde">Tarde</option>
                    <option value="Noite">Noite</option>
                  </select>
                </div>
              </div>

              {selectedEventDetail.description && (
                <div className="detail-item detail-desc">
                  <strong>Descrição:</strong>
                  <p>{selectedEventDetail.description}</p>
                </div>
              )}

              <div className="detail-subtasks-section">
                <label>Sub-tarefas ({detailSubtasks.length})</label>
                {detailSubtasks.length > 0 && (
                  <ul className="detail-subtasks-list">
                    {detailSubtasks.map(st => (
                      <li key={st.id}>
                        <span>{st.text}</span>
                        <button 
                          type="button" 
                          onClick={() => handleRemoveDetailSubtask(st.id)}
                          className="sub-remove-btn"
                        >
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="detail-add-subtask-row">
                  <input 
                    type="text" 
                    placeholder="Adicionar sub-tarefa..." 
                    value={newDetailSubtaskText}
                    onChange={(e) => setNewDetailSubtaskText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDetailSubtask(e);
                      }
                    }}
                    className="detail-subtask-input"
                  />
                  <button 
                    type="button" 
                    onClick={handleAddDetailSubtask}
                    className="detail-subtask-add-btn"
                  >
                    <PlusCircle size={18} />
                    <span>Adicionar</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="event-detail-actions">
              <button 
                className="action-btn add-task-action"
                onClick={(e) => {
                  handleAddEventToTasks(selectedEventDetail, e);
                  setSelectedEventDetail(null);
                }}
              >
                <PlusCircle size={18} />
                <span>Transformar em Tarefa</span>
              </button>
              <button 
                className="action-btn delete-action"
                onClick={() => handleDeleteEvent(selectedEventDetail)}
                disabled={isDeletingEvent}
              >
                <Trash size={18} />
                <span>{isDeletingEvent ? 'Excluindo...' : 'Excluir da Google Agenda'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default GoogleCalendarCard;
