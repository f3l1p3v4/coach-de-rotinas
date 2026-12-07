import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DailyPlanner from './index';
import { todayString } from '../../utils/workspaceData';
import { syncUserTasks, syncUserTaskHistory } from '../../services/supabaseService';

const mockTasks = [{ id: 'old', text: 'Pendente', date: '2020-01-02', profile: 'Trabalho', period: 'Manhã' }];
const mockSnapshot = { userId: 'a', data: { google_calendar_events: [] } };
jest.mock('../../services/workspaceStore', () => ({
  appData: { getItem: key => key === 'daily_tasks' ? JSON.stringify(mockTasks) : null, setItem: jest.fn() },
  workspaceStore: { subscribe: () => () => {}, getSnapshot: () => mockSnapshot }
}));
jest.mock('../../services/supabaseService', () => ({ syncUserTasks: jest.fn().mockResolvedValue(), syncUserTaskHistory: jest.fn().mockResolvedValue(), syncTaskChanges: jest.fn() }));
jest.mock('../../services/calendarSync', () => ({ calendarSync: { sync: jest.fn() } }));
jest.mock('../../services/googleCalendarService', () => ({ getGoogleAccessToken: jest.fn().mockResolvedValue(null), isBirthdayEvent: () => false }));
jest.mock('../CategoryFilterBar', () => () => null);

test('shows a link to the original day without transferring the task', async () => {
  syncUserTasks.mockResolvedValue();
  syncUserTaskHistory.mockResolvedValue();
  const setSelectedDate = jest.fn();
  render(<DailyPlanner user={{ id: 'a' }} selectedDate={todayString()} setSelectedDate={setSelectedDate} templates={[]} setTemplates={() => {}} onPomodoroComplete={() => {}} />);
  const link = screen.getByRole('button', { name: '02/01/2020 · 1 tarefa' });
  fireEvent.click(link);
  expect(setSelectedDate).toHaveBeenCalledWith('2020-01-02');
  await waitFor(() => expect(syncUserTasks).toHaveBeenCalled());
  expect(syncUserTasks.mock.calls.every(([, tasks]) => tasks[0].date === '2020-01-02')).toBe(true);
});
