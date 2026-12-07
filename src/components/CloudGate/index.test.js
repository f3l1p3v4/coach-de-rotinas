import "@testing-library/jest-dom";
import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import CloudGate from './index';
import { workspaceStore } from '../../services/workspaceStore';
import { supabase } from '../../lib/supabaseClient';

jest.mock('../../lib/supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { getSession: jest.fn(), onAuthStateChange: jest.fn(), signOut: jest.fn() } }
}));
jest.mock('../../services/workspaceStore', () => ({
  workspaceStore: { subscribe: jest.fn(() => () => {}), getSnapshot: jest.fn(), reset: jest.fn(), load: jest.fn(), retry: jest.fn(), exportPending: jest.fn() }
}));
jest.mock('../AppIcon', () => () => null);

const user = { id: 'a' };
const state = (extra) => ({ userId: 'a', ready: true, generation: 1, status: 'error', error: new Error('Detalhe da falha'), ...extra });
beforeEach(() => {
  jest.clearAllMocks();
  supabase.auth.getSession.mockResolvedValue({ data: { session: { user } } });
  supabase.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: jest.fn() } } });
  workspaceStore.load.mockResolvedValue();
  workspaceStore.retry.mockResolvedValue();
});

async function showCloud(snapshot) {
  workspaceStore.getSnapshot.mockReturnValue(snapshot);
  render(<CloudGate>{() => <div>Planejador</div>}</CloudGate>);
  await screen.findByRole('dialog');
}

test('saving shows a non-blocking progress bar until the remote confirmation', async () => {
  let current = state({ status: 'saving', error: null });
  let notify;
  workspaceStore.getSnapshot.mockImplementation(() => current);
  workspaceStore.subscribe.mockImplementation(listener => { notify = listener; return () => {}; });
  render(<CloudGate>{() => <div>Planejador</div>}</CloudGate>);
  const progress = await screen.findByRole('progressbar', { name: 'Salvando alterações' });
  expect(progress).not.toHaveAttribute('aria-valuenow');
  expect(screen.getByText('Planejador')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  act(() => { current = { ...current, status: 'saved' }; notify(); });
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

test('load failure identifies account loading and retries loading without offering an export', async () => {
  await showCloud(state({ ready: false, errorOperation: 'load', errorKind: 'load' }));
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Não foi possível carregar sua conta');
  expect(screen.queryByRole('button', { name: /recuperação manual/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  await waitFor(() => expect(workspaceStore.load).toHaveBeenCalledTimes(2));
  expect(workspaceStore.retry).not.toHaveBeenCalled();
});

test('save failure offers retry and explains manual JSON recovery', async () => {
  await showCloud(state({ errorOperation: 'save', errorKind: 'save' }));
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Não foi possível salvar seus dados');
  expect(screen.getByText(/arquivo JSON para recuperação manual/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /baixar dados para recuperação manual/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  await waitFor(() => expect(workspaceStore.retry).toHaveBeenCalledTimes(1));
});

test('version conflict offers manual recovery and reload without retry', async () => {
  await showCloud(state({ errorOperation: 'save', errorKind: 'conflict', error: new Error('Existe uma versão mais recente em outra aba ou dispositivo.') }));
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Existe uma versão mais recente');
  expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /baixar dados para recuperação manual/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Recarregar dados' })).toBeInTheDocument();
});
