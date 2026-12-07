import { act, renderHook } from '@testing-library/react';
import usePlannerTimer from './usePlannerTimer';

jest.mock('../services/notifications', () => ({ toast: { success: jest.fn() } }));
beforeEach(() => {
  jest.useFakeTimers();
  window.AudioContext = jest.fn(() => ({ createOscillator: () => ({ connect() {}, frequency: { setValueAtTime() {} }, start() {}, stop() {} }), createGain: () => ({ connect() {}, gain: { setValueAtTime() {} } }) }));
});
afterEach(() => { jest.useRealTimers(); delete window.AudioContext; });

const args = () => ({ tasks: [{ id: '1', text: 'Teste', date: '2026-12-07' }], calendarTasksForSelectedDate: [], selectedDate: '2026-12-07', todayStr: '2026-12-07', setTasks: jest.fn(), setTaskHistory: jest.fn(), onPomodoroComplete: jest.fn() });

test('starts, counts down, pauses, resumes and cancels', () => {
  const props = args();
  const { result } = renderHook(() => usePlannerTimer(props));
  act(() => result.current.handleStartTimer('1', { Focus: 1 }, 'custom'));
  expect(result.current.currentTimeDisplay).toBe('01:00');
  expect(props.setTasks).toHaveBeenCalledTimes(1);
  const history = props.setTaskHistory.mock.calls[0][0]({});
  expect(history['1_2026-12-07']).toMatchObject({ taskId: '1', date: '2026-12-07', status: 'pending' });
  act(() => jest.advanceTimersByTime(1000));
  expect(result.current.currentTimeDisplay).toBe('00:59');
  act(() => result.current.handlePauseResumeTimer());
  act(() => jest.advanceTimersByTime(2000));
  expect(result.current.currentTimeDisplay).toBe('00:59');
  act(() => result.current.handlePauseResumeTimer());
  act(() => jest.advanceTimersByTime(1000));
  expect(result.current.currentTimeDisplay).toBe('00:58');
  act(() => result.current.handleCancelTimer());
  expect(result.current.activeTimer).toMatchObject({ taskId: null, isRunning: false });
});

test('finishing a pomodoro focus advances to a short break and records a cycle', () => {
  const props = args();
  const { result } = renderHook(() => usePlannerTimer(props));
  act(() => result.current.handleStartTimer('1', { Focus: 1 / 60, ShortBreak: 5, LongBreak: 15, cycles: 4 }, 'pomodoro'));
  act(() => jest.advanceTimersByTime(1000));
  expect(props.onPomodoroComplete).toHaveBeenCalledTimes(1);
  expect(result.current.activeTimer).toMatchObject({ phase: 'ShortBreak', totalSeconds: 300, pomodoroCycle: 1 });
});
