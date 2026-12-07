import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import GoogleCalendarCard from './index';
import { createGoogleEvent, getGoogleAccessToken } from '../../services/googleCalendarService';
import { calendarSync } from '../../services/calendarSync';

jest.mock('../../lib/supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }));
jest.mock('../../services/workspaceStore', () => {
  const snapshot = { ready: true, userId: 'a', generation: 1, data: { google_calendar_events: [] } };
  return { workspaceStore: { subscribe: () => () => {}, getSnapshot: () => snapshot } };
});
jest.mock('../../services/calendarSync', () => ({ calendarSync: { sync: jest.fn().mockResolvedValue({ events: [] }) } }));
jest.mock('../../services/googleCalendarService', () => ({
  ...jest.requireActual('../../services/googleCalendarService'),
  getGoogleAccessToken: jest.fn(), createGoogleEvent: jest.fn()
}));

beforeEach(() => { jest.clearAllMocks(); getGoogleAccessToken.mockResolvedValue('token'); createGoogleEvent.mockResolvedValue({ id: 'event' }); calendarSync.sync.mockResolvedValue({ events: [] }); });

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
