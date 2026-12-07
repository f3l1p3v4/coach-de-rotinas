import { todayString } from './workspaceData';
import { isTaskForDate, resolveTaskOccurrence } from './taskOccurrences';

// Conta ocorrências pendentes nos dias originais, sem modificar tarefas ou histórico.
export function getPendingPastDates(tasks, history, today) {
  const counts = new Map();
  for (const task of tasks) {
    if (task.isCalendarEvent || !/^\d{4}-\d{2}-\d{2}$/.test(task.date || '') || task.date >= today) continue;
    const [year, month, day] = task.date.split('-').map(Number);
    const date = new Date(year, month - 1, day, 12);
    if (todayString(date) !== task.date) continue;
    do {
      const dateStr = todayString(date);
      if (isTaskForDate(task, dateStr, history, today) && resolveTaskOccurrence(task, dateStr, today, history).status === 'pending') {
        counts.set(dateStr, (counts.get(dateStr) || 0) + 1);
      }
      date.setDate(date.getDate() + 1);
    } while (task.isRecurring && todayString(date) < today && (!task.recurringUntil || todayString(date) < task.recurringUntil));
  }
  return [...counts].sort(([a], [b]) => b.localeCompare(a)).map(([date, count]) => ({ date, count }));
}
