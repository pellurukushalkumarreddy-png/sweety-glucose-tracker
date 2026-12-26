import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Logbook from '../src/Logbook';
import { readingsCsv } from '../src/ExportReadings';
import { api } from '../src/api';

vi.mock('../src/api', () => ({ api: vi.fn() }));

const row = { id: 42, date: '2026-01-05', timeSlot: 'after_lunch', value: 120 };
const result = { readings: [row], pagination: { total: 1, totalPages: 1 } };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  api.mockReset();
});

it('exports only the date, time slot label and glucose in meal order', () => {
  const morning = { ...row, timeSlot: 'morning_fasting', value: 87 };
  expect(readingsCsv([morning, row])).toBe(
    'Date,Time slot,Glucose (mg/dL)\r\n2026-01-05,Morning (fasting),87\r\n2026-01-05,After lunch,120\r\n'
  );
  expect(() => readingsCsv([{ ...row, value: '=1+1' }])).toThrow();
});

it('exports all filtered pages using the current account and no pagination options', async () => {
  const link = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const create = vi.fn(() => 'blob:test');
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() });
  api.mockResolvedValueOnce({ ...result, pagination: { total: 13, totalPages: 2 } })
    .mockResolvedValueOnce({ readings: [row] });
  render(<Logbook account={7} filters={{ date: '', slot: 'after_lunch' }} onExit={vi.fn()} />);
  await screen.findByText('13 readings');
  fireEvent.click(screen.getByText('Export CSV'));
  await waitFor(() => expect(link).toHaveBeenCalledOnce());
  expect(api).toHaveBeenLastCalledWith('/readings?timeSlot=after_lunch', 'GET', undefined, 7);
  expect(create.mock.calls[0][0].type).toContain('text/csv');
  expect(link.mock.instances[0].download).toBe('sweety-readings.csv');
});

it('does not download a stale export after changing filters', async () => {
  const link = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const pending = Promise.withResolvers();
  api.mockResolvedValueOnce(result).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(result);
  const props = { account: 7, onExit: vi.fn() };
  const view = render(<Logbook {...props} filters={{ date: '', slot: '' }} />);
  await screen.findByText('1 reading');
  fireEvent.click(screen.getByText('Export CSV'));
  expect(api).toHaveBeenLastCalledWith('/readings', 'GET', undefined, 7);
  view.rerender(<Logbook {...props} filters={{ date: row.date, slot: '' }} />);
  await act(async () => pending.resolve(result));
  expect(link).not.toHaveBeenCalled();
  expect(screen.getByText('Export CSV').disabled).toBe(false);
});

it('disables export while loading or when a filter has no matches', async () => {
  api.mockResolvedValue({ readings: [], pagination: { total: 0, totalPages: 0 } });
  render(<Logbook account={7} filters={{ date: row.date, slot: '' }} onExit={vi.fn()} />);
  expect(screen.getByText('Export CSV').disabled).toBe(true);
  await screen.findByText('0 readings');
  expect(screen.getByText('Export CSV').disabled).toBe(true);
});

it('preserves the list after a download error and handles an expired session on retry', async () => {
  const onExit = vi.fn();
  api.mockResolvedValueOnce(result).mockRejectedValueOnce(new Error('Offline'))
    .mockRejectedValueOnce({ status: 401, message: 'Please sign in.' });
  render(<Logbook account={7} filters={{ date: row.date, slot: row.timeSlot }} onExit={onExit} />);
  await screen.findByText('1 reading');
  fireEvent.click(screen.getByText('Export CSV'));
  expect((await screen.findByRole('alert')).textContent).toBe('Offline');
  expect(api).toHaveBeenLastCalledWith('/readings?date=2026-01-05&timeSlot=after_lunch', 'GET', undefined, 7);
  expect(screen.getByText('1 reading')).toBeTruthy();
  fireEvent.click(screen.getByText('Export CSV'));
  await waitFor(() => expect(onExit).toHaveBeenCalledWith('Please sign in.'));
});
