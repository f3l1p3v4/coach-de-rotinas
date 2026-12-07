import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import DailyPlanner from './index';
import { workspaceStore } from '../../services/workspaceStore';
import { supabase } from '../../lib/supabaseClient';
import { defaultWorkspace } from '../../utils/workspaceData';
import { toast } from '../../services/notifications';
import { isTaskForDate } from '../../utils/taskOccurrences';

jest.mock('../../lib/supabaseClient', () => ({ supabase: { rpc: jest.fn() }, isSupabaseConfigured: false }));
jest.mock('../../services/googleCalendarService', () => ({ getGoogleAccessToken: jest.fn().mockResolvedValue(null), isBirthdayEvent: () => false }));
jest.mock('../../services/notifications', () => ({ toast: { success: jest.fn(), info: jest.fn(), error: jest.fn() } }));
jest.mock('../TodoItem', () => ({ task, onToggle, onRemove }) => <div><span>{task.text}</span><button onClick={() => onToggle(task.id)}>Status</button><button onClick={() => onRemove(task.id)}>Excluir</button></div>);
jest.mock('../TaskCompletionModal', () => ({ onConfirm, onResetPending }) => <div><button onClick={() => onConfirm({ status: 'completed', observation: 'feito' })}>Concluir ocorrência</button><button onClick={onResetPending}>Reabrir ocorrência</button></div>);
jest.mock('../AddTaskModal', () => () => null);
jest.mock('../CategoryFilterBar', () => () => null);

const date = '2026-12-07';
const otherDate = '2026-12-14';
const task = { id: 'r', text: 'Rotina', date, profile: 'Trabalho', period: 'Manhã', isRecurring: true, recurringDays: [1], completedDates: [otherDate], failedDates: [], subtasks: [] };
const history = { [`r_${otherDate}`]: { id: `r_${otherDate}`, taskId: 'r', date: otherDate, status: 'completed', completedAt: null, startedAt: null, subtasks: [] } };
let sequence = 0;
let respond;

beforeEach(async () => {
  jest.clearAllMocks();
  Object.defineProperty(global.crypto, 'randomUUID', { configurable: true, value: () => `request-${++sequence}` });
  workspaceStore.reset();
  supabase.rpc.mockReset();
  supabase.rpc.mockResolvedValueOnce({ data: { user_id: 'a', version: 0, data: { ...defaultWorkspace(), daily_tasks: [task], daily_task_history: history } } });
  await workspaceStore.load('a');
});

async function setupPlanner() {
  render(<DailyPlanner user={{ id: 'a' }} selectedDate={date} setSelectedDate={() => {}} templates={[]} setTemplates={() => {}} onPomodoroComplete={() => {}} />);
  await screen.findByText('Rotina');
  await act(async () => { await Promise.resolve(); });
  supabase.rpc.mockClear();
  supabase.rpc.mockImplementation(() => new Promise(resolve => { respond = resolve; }));
}

async function confirmSave() {
  await act(async () => { respond({ data: { user_id: 'a', version: 1 } }); await Promise.resolve(); });
}

test('deleting one occurrence saves task and history together, preserving other dates', async () => {
  await setupPlanner();
  fireEvent.click(screen.getByText('Excluir'));
  fireEvent.click(screen.getByText('Apenas desta data'));
  const patch = supabase.rpc.mock.calls[0][1].p_patch;
  expect(patch.daily_tasks[0].deletedDates).toEqual([date]);
  expect(patch.daily_task_history[`r_${date}`].status).toBe('deleted');
  expect(patch.daily_task_history[`r_${otherDate}`]).toEqual(history[`r_${otherDate}`]);
  expect(isTaskForDate(patch.daily_tasks[0], otherDate, patch.daily_task_history, date)).toBe(true);
  expect(toast.success).not.toHaveBeenCalled();
  await confirmSave();
  expect(toast.success).toHaveBeenCalledWith('Tarefa removida apenas deste dia.');
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
});

test('deleting the whole series sends one save and retains history', async () => {
  await setupPlanner();
  fireEvent.click(screen.getByText('Excluir'));
  fireEvent.click(screen.getByText('Todas as repetições'));
  expect(supabase.rpc.mock.calls[0][1].p_patch).toEqual({ daily_tasks: [] });
  expect(toast.success).not.toHaveBeenCalled();
  await confirmSave();
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  expect(workspaceStore.read('daily_task_history')).toEqual(history);
  expect(toast.success).toHaveBeenCalledWith('Todas as repetições da tarefa foram removidas.');
});

test('completion and reopening save both collections only after confirmation', async () => {
  await setupPlanner();
  fireEvent.click(screen.getByText('Status'));
  fireEvent.click(screen.getByText('Concluir ocorrência'));
  expect(supabase.rpc.mock.calls[0][1].p_patch).toMatchObject({ daily_tasks: [{ id: 'r', completedDates: [otherDate, date] }], daily_task_history: { [`r_${date}`]: { status: 'completed' } } });
  expect(toast.success).not.toHaveBeenCalled();
  await confirmSave();
  fireEvent.click(screen.getByText('Status'));
  fireEvent.click(screen.getByText('Reabrir ocorrência'));
  expect(supabase.rpc.mock.calls[1][1].p_patch).toMatchObject({ daily_tasks: [{ id: 'r', completedDates: [otherDate] }], daily_task_history: { [`r_${date}`]: { status: 'pending' } } });
  expect(toast.info).not.toHaveBeenCalled();
  await act(async () => { respond({ data: { user_id: 'a', version: 2 } }); await Promise.resolve(); });
  expect(toast.info).toHaveBeenCalledWith('Tarefa voltou para o estado pendente.');
});

test('failed save after deleting from this day retains pending data without success', async () => {
  await setupPlanner();
  fireEvent.click(screen.getByText('Excluir'));
  fireEvent.click(screen.getByText('Desta data em diante'));
  await act(async () => { respond({ error: { message: 'offline' } }); await Promise.resolve(); });
  expect(workspaceStore.getSnapshot().status).toBe('error');
  expect(workspaceStore.exportPending().daily_tasks[0].recurringUntil).toBe(date);
  expect(workspaceStore.exportPending().daily_task_history).toEqual(history);
  expect(toast.success).not.toHaveBeenCalled();
});

test('failed single-occurrence deletion keeps both changes for retry with the same request id', async () => {
  await setupPlanner();
  fireEvent.click(screen.getByText('Excluir'));
  fireEvent.click(screen.getByText('Apenas desta data'));
  const requestId = supabase.rpc.mock.calls[0][1].p_request_id;
  await act(async () => { respond({ error: { message: 'offline' } }); await Promise.resolve(); });
  expect(workspaceStore.exportPending()).toMatchObject({ daily_tasks: [{ id: 'r', deletedDates: [date] }], daily_task_history: { [`r_${date}`]: { status: 'deleted' }, [`r_${otherDate}`]: { status: 'completed' } } });
  expect(toast.success).not.toHaveBeenCalled();
  supabase.rpc.mockResolvedValueOnce({ data: { user_id: 'a', version: 1 } });
  await act(async () => { await workspaceStore.retry(); });
  expect(supabase.rpc.mock.calls[1][1].p_request_id).toBe(requestId);
});
