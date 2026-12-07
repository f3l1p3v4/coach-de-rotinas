import { workspaceStore } from './workspaceStore';
import { syncTaskChanges } from './supabaseService';
import { supabase } from '../lib/supabaseClient';
import { defaultWorkspace } from '../utils/workspaceData';

jest.mock('../lib/supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));
const task = { id: '1', text: 'Tarefa', date: '2026-12-06' };
let sequence = 0;
beforeEach(async () => {
  Object.defineProperty(global.crypto, 'randomUUID', { configurable: true, value: () => `request-${++sequence}` });
  workspaceStore.reset();
  supabase.rpc.mockReset();
  supabase.rpc.mockResolvedValueOnce({ data: { user_id: 'a', version: 0, data: { ...defaultWorkspace(), daily_tasks: [task] } } });
  await workspaceStore.load('a');
});

test('completion saves task and history together and waits for remote confirmation', async () => {
  let confirm;
  supabase.rpc.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
  const history = { '1_2026-12-06': { id: '1_2026-12-06', taskId: '1', status: 'completed' } };
  let acknowledged = false;
  const saving = syncTaskChanges('a', { tasks: [{ ...task, status: 'completed' }], history }).then(() => { acknowledged = true; });
  expect(supabase.rpc.mock.calls[1][1].p_patch).toMatchObject({ daily_tasks: [{ id: '1', status: 'completed' }], daily_task_history: history });
  await Promise.resolve();
  expect(acknowledged).toBe(false);
  confirm({ data: { user_id: 'a', version: 1 } });
  await saving;
  expect(acknowledged).toBe(true);
});

test('failure retains both pending collections for recovery and retry', async () => {
  supabase.rpc.mockResolvedValueOnce({ error: { message: 'offline' } }).mockResolvedValueOnce({ data: { user_id: 'a', version: 1 } });
  const history = { '1_2026-12-06': { status: 'completed' } };
  await expect(syncTaskChanges('a', { tasks: [{ ...task, status: 'completed' }], history })).rejects.toThrow('offline');
  expect(workspaceStore.exportPending()).toMatchObject({ daily_tasks: [{ id: '1', status: 'completed' }], daily_task_history: history });
  await workspaceStore.retry();
  expect(supabase.rpc.mock.calls[2][1].p_request_id).toBe(supabase.rpc.mock.calls[1][1].p_request_id);
});

test('deletion is not repeated when the planner effect observes the staged list', async () => {
  let confirm;
  supabase.rpc.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
  const saving = syncTaskChanges('a', { tasks: [] });
  workspaceStore.write('daily_tasks', [], 'a');
  confirm({ data: { user_id: 'a', version: 1 } });
  await saving;
  expect(supabase.rpc).toHaveBeenCalledTimes(2);
  expect(supabase.rpc.mock.calls[1][1].p_patch).toEqual({ daily_tasks: [] });
});

test('creation with a template waits for one remote patch containing both', async () => {
  let confirm;
  supabase.rpc.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
  const template = { id: 'template', text: 'Modelo' };
  const saving = syncTaskChanges('a', { tasks: [task, { id: '2', text: 'Nova' }], templates: [template] });
  expect(supabase.rpc.mock.calls[1][1].p_patch).toMatchObject({ daily_tasks: [{ id: '1' }, { id: '2' }], custom_task_templates: [{ id: 'template' }] });
  confirm({ data: { user_id: 'a', version: 1 } });
  await saving;
  expect(supabase.rpc).toHaveBeenCalledTimes(2);
});
