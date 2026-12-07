const getDayOfWeek = (dateStr, today) => {
    const fallback = () => { const [y, m, d] = today.split('-').map(Number); return new Date(y, m - 1, d, 12).getDay(); };
    if (!dateStr) return fallback();
    const parts = String(dateStr).split('-');
    if (parts.length === 3) {
      const [y, m, d] = parts.map(Number);
      // Usar 12:00:00 (meio-dia) para evitar desvios por fuso horário local/UTC
      return new Date(y, m - 1, d, 12, 0, 0).getDay();
    }
    const parsed = new Date(dateStr);
    return isNaN(parsed.getDay()) ? fallback() : parsed.getDay();
  };

export const isTaskForDate = (t, dateStr, taskHistory, todayStr) => {
    if (!t || !dateStr) return false;

    // Se estiver marcado como deleted no taskHistory para esta data
    const historyKey = `${t.id}_${dateStr}`;
    if (taskHistory && taskHistory[historyKey]?.status === 'deleted') {
      return false;
    }

    const dayOfWeek = getDayOfWeek(dateStr, todayStr);

    if (Boolean(t.isRecurring)) {
      const days = (t.recurringDays || []).map(Number).filter(n => !isNaN(n));
      // Se não há dias definidos na tarefa recorrente, não exibe
      if (days.length === 0) return false;
      // Só deve aparecer se o dia da semana atual estiver nos dias selecionados
      if (!days.includes(dayOfWeek)) return false;
      // Se tiver data de início/criação, não exibe em dias anteriores
      if (t.date && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && dateStr < t.date) {
        return false;
      }
      // Se tiver data de término (recurringUntil), não exibe a partir desta data nem após ela
      if (t.recurringUntil && /^\d{4}-\d{2}-\d{2}$/.test(t.recurringUntil) && dateStr >= t.recurringUntil) {
        return false;
      }
      // Se esta data específica foi excluída da recorrência
      if (Array.isArray(t.deletedDates) && t.deletedDates.includes(dateStr)) {
        return false;
      }
      return true;
    }

    // Tarefa pontual: só deve aparecer na sua data exata
    const taskDate = t.date || todayStr;
    return taskDate === dateStr;
  };


export function resolveTaskOccurrence(t, selectedDate, todayStr, taskHistory) {
      if (t.isCalendarEvent) {
        return t;
      }

      const historyKey = `${t.id}_${selectedDate}`;
      const historyEntry = taskHistory[historyKey];

      let status = 'pending';
      let completed = false;
      let observation = '';
      let completedAt = null;
      let startedAt = null;

      if (historyEntry) {
        status = historyEntry.status || 'pending';
        completed = status === 'completed';
        observation = historyEntry.observation || '';
        completedAt = historyEntry.completedAt || null;
        startedAt = historyEntry.startedAt || null;
      } else {
        // Fallback para tarefas salvas antes da migração para taskHistory
        if (t.isRecurring) {
          const completedDates = Array.isArray(t.completedDates) ? t.completedDates : [];
          const failedDates = Array.isArray(t.failedDates) ? t.failedDates : [];
          const dateObservations = t.dateObservations || {};

          if (completedDates.includes(selectedDate)) {
            status = 'completed';
            completed = true;
          } else if (failedDates.includes(selectedDate)) {
            status = 'failed';
            completed = false;
          }
          observation = dateObservations[selectedDate] || '';
          startedAt = null;
          completedAt = null;
        } else if (t.date === selectedDate || (!t.date && selectedDate === todayStr)) {
          status = t.status || (t.completed ? 'completed' : 'pending');
          completed = status === 'completed';
          observation = t.observation || '';
          completedAt = t.completedAt || null;
          startedAt = t.startedAt || null;
        }
      }

      // Subtarefas isoladas para o dia:
      // Se houver histórico salvo no dia, usa-o; caso contrário, deriva do modelo base com completed: false
      const baseSubtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
      let daySubtasks = [];
      if (historyEntry && Array.isArray(historyEntry.subtasks) && historyEntry.subtasks.length > 0) {
        daySubtasks = historyEntry.subtasks;
      } else {
        daySubtasks = baseSubtasks.map(st => ({
          ...st,
          completed: false
        }));
      }

      return {
        ...t,
        status,
        completed,
        observation,
        completedAt,
        startedAt,
        subtasks: daySubtasks
      };
}

export function completeOccurrenceHistory(history, taskId, date, status, observation, nowIso, task) {
  const key = `${taskId}_${date}`;
  const existing = history[key] || {};
  return { ...history, [key]: {
    ...existing, id: key, taskId: String(taskId), date, status,
    observation: observation || '',
    completedAt: status === 'completed' || status === 'failed' ? nowIso : null,
    startedAt: task?.startedAt || existing.startedAt || null,
    subtasks: task?.subtasks || existing.subtasks || []
  } };
}

export function resetOccurrenceHistory(history, key) {
  const next = { ...history };
  if (next[key]) next[key] = { ...next[key], status: 'pending', observation: '', completedAt: null };
  return next;
}

export function setRecurringOccurrenceStatus(task, date, today, status, observation) {
  const completedDates = (Array.isArray(task.completedDates) ? task.completedDates : []).filter(d => d !== date);
  const failedDates = (Array.isArray(task.failedDates) ? task.failedDates : []).filter(d => d !== date);
  const dateObservations = { ...(task.dateObservations || {}) };
  if (status === 'completed') completedDates.push(date);
  else if (status === 'failed') failedDates.push(date);
  if (observation) dateObservations[date] = observation;
  else delete dateObservations[date];
  const { startedAt, completedAt, ...cleanRecurring } = task;
  return { ...cleanRecurring, completedDates, failedDates, dateObservations,
    completed: date === today ? status === 'completed' : completedDates.includes(today),
    status: date === today ? status : task.status };
}

export function resetRecurringOccurrence(task, date, today) {
  const completedDates = (Array.isArray(task.completedDates) ? task.completedDates : []).filter(d => d !== date);
  const failedDates = (Array.isArray(task.failedDates) ? task.failedDates : []).filter(d => d !== date);
  const dateObservations = { ...(task.dateObservations || {}) };
  delete dateObservations[date];
  const { startedAt, completedAt, ...cleanRecurring } = task;
  return { ...cleanRecurring, completedDates, failedDates, dateObservations,
    completed: date === today ? false : completedDates.includes(today),
    status: date === today ? 'pending' : task.status };
}

export function markOccurrenceDeleted(history, taskId, date) {
  const key = `${taskId}_${date}`;
  return { ...history, [key]: { ...(history[key] || {}), id: key, taskId: String(taskId), date, status: 'deleted', completedAt: null } };
}

export function deleteRecurringDate(task, date) {
  const deletedDates = Array.isArray(task.deletedDates) ? task.deletedDates : [];
  return deletedDates.includes(date) ? task : { ...task, deletedDates: [...deletedDates, date] };
}

export function endRecurrence(task, date) {
  return { ...task, recurringUntil: date };
}
