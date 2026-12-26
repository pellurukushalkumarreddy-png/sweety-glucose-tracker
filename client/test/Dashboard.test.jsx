import { afterEach, beforeEach, it, vi, expect } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { api } from '../src/api';
import Dashboard from '../src/Dashboard';

vi.mock('../src/api', () => ({ api: vi.fn() }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  api.mockImplementation(async path => {
    if (path.startsWith('/readings')) return { readings: [], pagination: { total: 0, totalPages: 0 } };
    const date = new URL(path, 'http://localhost').searchParams.get('date');
    const empty = { startDate: date, endDate: date, count: 0, readings: [] };
    return { trend: [], reports: { daily: empty, monthly: empty, monthToDate: empty } };
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  api.mockReset();
});

async function showDashboard() {
  render(<Dashboard user={{ id: 7, name: 'Test User' }} onExit={vi.fn()} />);
  await screen.findByText('Daily readings');
}

it('keeps chart choices while the next day loads', async () => {
  await showDashboard();
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  fireEvent.change(screen.getByLabelText('Chart time slot'), { target: { value: 'after_lunch' } });
  fireEvent.click(screen.getByLabelText('Previous day'));
  await screen.findByText('Daily readings');
  expect(screen.getByRole('button', { name: 'Previous month' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByLabelText('Chart time slot').value).toBe('after_lunch');
});

it('counts distinct calendar days in each period, including leap day, independently of the chart', async () => {
  const trend = [
    { date: '2024-02-01', timeSlot: 'after_dinner', value: 101 },
    { date: '2024-02-29', timeSlot: 'after_breakfast', value: 112 },
    { date: '2024-02-29', timeSlot: 'after_lunch', value: 130 },
    { date: '2024-03-01', timeSlot: 'after_lunch', value: 125 },
  ];
  const reports = {
    daily: { startDate: '2024-03-02', endDate: '2024-03-02', count: 0, readings: [] },
    monthToDate: { startDate: '2024-03-01', endDate: '2024-03-02', count: 1, average: 125 },
    monthly: { startDate: '2024-02-01', endDate: '2024-02-29', count: 3, average: 114.3 },
  };
  await showDashboard();
  api.mockResolvedValueOnce({ trend, reports });
  fireEvent.change(screen.getByLabelText('Selected date'), { target: { value: '2024-03-02' } });
  await screen.findByText('Daily readings');
  fireEvent.click(screen.getByText('Reports'));
  fireEvent.change(screen.getByLabelText('Chart time slot'), { target: { value: 'morning_fasting' } });
  expect(screen.getByText('0 of 4')).toBeTruthy();
  expect(screen.getByText('1 of 2')).toBeTruthy();
  expect(screen.getByText('2 of 29')).toBeTruthy();
});

it('uses active logbook filters when adding and sends the displayed account', async () => {
  await showDashboard();
  fireEvent.click(screen.getByText('Logbook'));
  fireEvent.change(screen.getByLabelText('Filter by date'), { target: { value: '2025-01-01' } });
  fireEvent.change(screen.getByLabelText('Filter by time slot'), { target: { value: 'after_breakfast' } });
  fireEvent.click(screen.getByText('Add reading'));
  expect((await screen.findByLabelText('Date')).value).toBe('2025-01-01');
  expect(api).toHaveBeenCalledWith('/readings?page=1&limit=12&date=2025-01-01&timeSlot=after_breakfast',
    'GET', undefined, 7);
  expect(screen.getByLabelText('After breakfast').checked).toBe(true);
  fireEvent.change(screen.getByLabelText('Blood glucose'), { target: { value: '125' } });
  fireEvent.click(screen.getByText('Save reading'));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/readings', 'POST',
    { date: '2025-01-01', timeSlot: 'after_breakfast', value: 125 }, 7));
});

it('shows only assigned patients and offers doctors a read-only report', async () => {
  const patients = [{ id: 4, name: 'Sample A' }, { id: 9, name: 'Sample B' }];
  api.mockResolvedValueOnce({ patients });
  render(<Dashboard user={{ id: 8, name: 'Test Doctor', role: 'doctor' }} onExit={vi.fn()} />);
  await screen.findByText('Daily readings');
  expect(screen.queryByText('Add reading')).toBeNull();
  expect(screen.queryByText('Logbook')).toBeNull();
  expect(screen.queryAllByRole('button', { name: /^(Add|Edit|Delete)/ })).toHaveLength(0);
  const picker = screen.getByLabelText('Assigned patient');
  expect(picker.value).toBe('4');
  fireEvent.change(picker, { target: { value: '9' } });
  await screen.findByText('Daily readings');
  expect(api).toHaveBeenLastCalledWith(expect.stringContaining('/doctor/patients/9/reports?'),
    'GET', undefined, 8);
});

it('shows a doctor with no patients an empty state and fetches no reports', async () => {
  api.mockResolvedValueOnce({ patients: [] });
  render(<Dashboard user={{ id: 8, name: 'Test Doctor', role: 'doctor' }} onExit={vi.fn()} />);
  await screen.findByText(/No patients are assigned/);
  expect(api).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Daily readings')).toBeNull();
});

it('rechecks assignments and refreshes the chosen patient, date and chart on return', async () => {
  const patients = [{ id: 4, name: 'Sample A' }, { id: 9, name: 'Sample B' }];
  const user = { id: 8, name: 'Test Doctor', role: 'doctor' };
  const onExit = vi.fn();
  const dashboard = n => <Dashboard user={user} onExit={onExit} doctorRefresh={n} />;
  api.mockResolvedValueOnce({ patients });
  const view = render(dashboard(0));
  await screen.findByText('Daily readings');
  fireEvent.change(screen.getByLabelText('Assigned patient'), { target: { value: '9' } });
  await screen.findByText('Daily readings');
  fireEvent.click(screen.getByLabelText('Previous day'));
  await screen.findByText('Daily readings');
  const date = screen.getByLabelText('Selected date').value;
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));

  api.mockClear().mockResolvedValueOnce({ patients });
  view.rerender(dashboard(1));
  await screen.findByText('Daily readings');
  expect(api.mock.calls).toEqual([
    ['/doctor/patients', 'GET', undefined, 8],
    ['/doctor/patients/9/reports?date=' + date + '&trend=1', 'GET', undefined, 8],
  ]);
  expect(screen.getByLabelText('Assigned patient').value).toBe('9');
  expect(screen.getByRole('button', { name: 'Previous month' }).getAttribute('aria-pressed')).toBe('true');
});

it('hides a revoked assignment before requesting any more patient reports', async () => {
  const props = { user: { id: 8, name: 'Test Doctor', role: 'doctor' }, onExit: vi.fn() };
  api.mockResolvedValueOnce({ patients: [{ id: 4, name: 'Sample A' }] });
  const view = render(<Dashboard {...props} />);
  await screen.findByText('Daily readings');
  api.mockClear().mockResolvedValueOnce({ patients: [] });
  view.rerender(<Dashboard {...props} doctorRefresh={1} />);
  expect(screen.queryByText('Daily readings')).toBeNull();
  await screen.findByText(/No patients are assigned/);
  expect(screen.queryByText(/Sample A/)).toBeNull();
  expect(api.mock.calls).toEqual([['/doctor/patients', 'GET', undefined, 8]]);
});

it('checks every slot on a filtered date before choosing the first free slot', async () => {
  await showDashboard();
  fireEvent.click(screen.getByText('Logbook'));
  const date = '2025-01-17';
  fireEvent.change(screen.getByLabelText('Filter by date'), { target: { value: date } });
  await screen.findByText('0 readings');
  api.mockResolvedValueOnce({ readings: [{ id: 9, date, value: 106, timeSlot: 'morning_fasting' }] });
  fireEvent.click(screen.getByText('Add reading'));
  await screen.findByLabelText('Blood glucose');
  expect(api).toHaveBeenLastCalledWith('/readings?date=' + date, 'GET', undefined, 7);
  expect(screen.getByLabelText('After breakfast').checked).toBe(true);
});
