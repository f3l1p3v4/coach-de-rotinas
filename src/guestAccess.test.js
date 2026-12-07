import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import App from './App';
import { workspaceStore } from './services/workspaceStore';
import { supabase } from './lib/supabaseClient';
import { defaultWorkspace, todayString } from './utils/workspaceData';

jest.mock('./lib/supabaseClient', () => ({ isSupabaseConfigured: true, supabase: { rpc: jest.fn(), auth: { getSession: jest.fn(), onAuthStateChange: jest.fn(), signInWithPassword: jest.fn(), signOut: jest.fn() } } }));
jest.mock('./services/googleCalendarService', () => ({ getGoogleAccessToken: jest.fn().mockResolvedValue(null), isBirthdayEvent: () => false }));
let authListener;
beforeEach(() => {
  workspaceStore.reset();
  jest.clearAllMocks();
  supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
  supabase.auth.onAuthStateChange.mockImplementation(cb => { authListener = cb; return { data: { subscription: { unsubscribe: jest.fn() } } }; });
});

test('visitor sees empty planner and login on task creation, without saving data', async () => {
  render(<App />);
  expect(await screen.findByText('Nenhuma tarefa encontrada')).toBeInTheDocument();
  expect(screen.queryByText('Entre na sua conta para acessar seus dados salvos na nuvem.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Próximo dia'));
  fireEvent.click(screen.getByRole('tab', { name: /Pessoal/ }));
  fireEvent.click(screen.getByRole('button', { name: /Nova Tarefa/ }));
  expect(await screen.findByText('Entrar na Conta')).toBeInTheDocument();
  expect(supabase.rpc).not.toHaveBeenCalled();
  expect(workspaceStore.getSnapshot().ready).toBe(false);
});

test('login loads the authenticated account before rendering its tasks and logout clears them', async () => {
  let finishLoad;
  supabase.rpc.mockImplementation((name) => name === 'open_workspace' ? new Promise(resolve => { finishLoad = resolve; }) : Promise.resolve({ data: { user_id: 'a', version: 1 } }));
  render(<App />);
  await screen.findByText('Nenhuma tarefa encontrada');
  act(() => authListener('SIGNED_IN', { user: { id: 'a', email: 'a@example.test' } }));
  expect(await screen.findByText('Carregando seus dados do Supabase...')).toBeInTheDocument();
  const data = { ...defaultWorkspace(), selected_planner_date: todayString(), daily_tasks: [{ id: 'x', text: 'Tarefa da conta', date: todayString(), profile: 'Trabalho', period: 'Manhã' }] };
  await act(async () => { finishLoad({ data: { user_id: 'a', version: 0, data }, error: null }); });
  expect(await screen.findByText('Tarefa da conta')).toBeInTheDocument();
  act(() => authListener('SIGNED_OUT', null));
  await waitFor(() => expect(screen.queryByText('Tarefa da conta')).not.toBeInTheDocument());
  expect(screen.getByText('Nenhuma tarefa encontrada')).toBeInTheDocument();
  expect(workspaceStore.getSnapshot().userId).toBeNull();
});
