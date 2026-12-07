import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import GoogleCalendarCard from './index';
import { createGoogleEvent, deleteGoogleEvent, getGoogleAccessToken } from '../../services/googleCalendarService';
import { calendarSync } from '../../services/calendarSync';
import { workspaceStore } from '../../services/workspaceStore';
import { toast } from '../../services/notifications';

jest.mock('../../lib/supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }));
jest.mock('../../services/workspaceStore', () => {
  const snapshot = { ready: true, userId: 'a', generation: 1, data: { google_calendar_events: [] } };
  return { workspaceStore: { subscribe: () => () => {}, getSnapshot: () => snapshot, flush: jest.fn() } };
});
jest.mock('../../services/calendarSync', () => ({ calendarSync: { sync: jest.fn().mockResolvedValue({ events: [] }), update: jest.fn() } }));
jest.mock('../../services/googleCalendarService', () => ({
  ...jest.requireActual('../../services/googleCalendarService'),
  getGoogleAccessToken: jest.fn(), createGoogleEvent: jest.fn(), deleteGoogleEvent: jest.fn()
}));

jest.mock('../../services/notifications', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

beforeEach(() => { jest.clearAllMocks(); workspaceStore.flush.mockResolvedValue(); deleteGoogleEvent.mockResolvedValue(); workspaceStore.getSnapshot().data.google_calendar_events = []; getGoogleAccessToken.mockResolvedValue('token'); createGoogleEvent.mockResolvedValue({ id: 'event' }); calendarSync.sync.mockResolvedValue({ events: [] }); });

test('validates the interval in the form and sends the corrected date and time', async () => {
  render(<GoogleCalendarCard />);
  await screen.findByText('Recarregar');
  fireEvent.click(screen.getByText('Novo Evento'));
  fireEvent.change(screen.getByPlaceholderText('Título do evento...'), { target: { value: 'Consulta' } });
  fireEvent.change(screen.getByLabelText('Data do evento'), { target: { value: '2026-12-07' } });
  fireEvent.change(screen.getByLabelText('Horário de início e fim'), { target: { value: '14:30 - 13:00' } });
  fireEvent.click(screen.getByText('Salvar no Calendário'));
  expect(screen.getByRole('alert')).toHaveTextContent('O horário de fim deve ser posterior ao início');
  expect(createGoogleEvent).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Horário de início e fim'), { target: { value: '14:30 - 16:15' } });
  fireEvent.click(screen.getByText('Salvar no Calendário'));
  await waitFor(() => expect(createGoogleEvent).toHaveBeenCalledWith('token', expect.objectContaining({ date: '2026-12-07', time: '14:30 - 16:15' })));
});


async function openEvent() {
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  workspaceStore.getSnapshot().data.google_calendar_events = [{ id: 'instance-1', date, title: 'Compromisso', time: '14:00 - 15:00' }];
  render(<GoogleCalendarCard />);
  await screen.findByText('Recarregar');
  fireEvent.click(screen.getByTitle(/Compromisso/));
}

test('canceling confirmation leaves the event untouched', async () => {
  jest.spyOn(window, 'confirm').mockReturnValue(false);
  await openEvent();
  fireEvent.click(screen.getByRole('button', { name: 'Excluir da Google Agenda' }));
  expect(deleteGoogleEvent).not.toHaveBeenCalled();
  expect(calendarSync.update).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Excluir da Google Agenda' })).toBeInTheDocument();
  window.confirm.mockRestore();
});

test('confirmed deletion waits for Google before removing the event', async () => {
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  let finish;
  deleteGoogleEvent.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  await openEvent();
  fireEvent.click(screen.getByRole('button', { name: 'Excluir da Google Agenda' }));
  expect(deleteGoogleEvent).toHaveBeenCalledWith('token', 'instance-1', expect.any(Function));
  expect(calendarSync.update).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(calendarSync.update).toHaveBeenCalledTimes(1));
  const remove = calendarSync.update.mock.calls[0][0];
  expect(remove([{ id: 'instance-1' }, { id: 'keep' }])).toEqual([{ id: 'keep' }]);
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Evento excluído da Google Agenda.'));
  window.confirm.mockRestore();
});

test('remote failure keeps the event and reports the error', async () => {
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  deleteGoogleEvent.mockRejectedValue(new Error('Sem permissão'));
  await openEvent();
  fireEvent.click(screen.getByRole('button', { name: 'Excluir da Google Agenda' }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
  expect(calendarSync.update).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Excluir da Google Agenda' })).toBeInTheDocument();
  window.confirm.mockRestore();
});
