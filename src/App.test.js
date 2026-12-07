import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { appData } from './services/workspaceStore';
import { syncUserTemplates } from './services/supabaseService';

jest.mock('./services/workspaceStore', () => ({ appData: { getItem: jest.fn(), setItem: jest.fn() } }));
jest.mock('./services/supabaseService', () => ({ syncUserTemplates: jest.fn(), syncUserFocusScore: jest.fn() }));
jest.mock('./components/CloudGate', () => ({ children }) => children({ id: 'user' }));
jest.mock('./components/DailyPlanner', () => ({ selectedDate, setSelectedDate, templates, setTemplates }) => <div>
  <span data-testid="date">{selectedDate}</span><span data-testid="templates">{templates.map(item => item.text).join(',')}</span>
  <button onClick={() => setSelectedDate('2026-12-08')}>Outra data</button>
  <button onClick={() => setTemplates([...templates, { id: '2', text: 'Novo' }])}>Outro modelo</button>
</div>);
jest.mock('./components/FloatingMenuMobile', () => () => null);
jest.mock('./components/AjustesModal', () => () => null);
jest.mock('./components/BlocoDeNotas', () => () => null);
jest.mock('./components/AuthModal', () => () => null);
jest.mock('./components/GoogleCalendarCard', () => () => null);
jest.mock('sonner', () => ({ Toaster: () => null }));

beforeEach(() => {
  jest.clearAllMocks();
  appData.getItem.mockImplementation(key => ({ selected_planner_date: '2026-12-07', custom_task_templates: JSON.stringify([{ id: '1', text: 'Existente', profile: 'Pessoal' }]) }[key] || null));
  syncUserTemplates.mockResolvedValue();
});

test('App supplies and persists the selected date and existing templates', async () => {
  render(<App />);
  expect(screen.getByTestId('date').textContent).toBe('2026-12-07');
  expect(screen.getByTestId('templates').textContent).toBe('Existente');
  fireEvent.click(screen.getByText('Outra data'));
  fireEvent.click(screen.getByText('Outro modelo'));
  expect(screen.getByTestId('date').textContent).toBe('2026-12-08');
  expect(screen.getByTestId('templates').textContent).toBe('Existente,Novo');
  await waitFor(() => expect(appData.setItem).toHaveBeenCalledWith('selected_planner_date', '2026-12-08'));
  await waitFor(() => expect(syncUserTemplates).toHaveBeenLastCalledWith('user', expect.arrayContaining([expect.objectContaining({ text: 'Existente' }), expect.objectContaining({ text: 'Novo' })])));
});
