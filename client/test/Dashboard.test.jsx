import { afterEach, beforeEach, it, vi, expect } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { api } from '../src/api';
import Dashboard from '../src/Dashboard';

vi.mock('../src/api', () => ({ api: vi.fn() }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  api.mockImplementation(async path => {
    if (path.startsWith('/readings')) return { readings: [] };
    const date = path.split('date=')[1];
    const empty = { startDate: date, endDate: date, count: 0, readings: [] };
    return { reports: { daily: empty, monthly: empty, monthToDate: empty } };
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

it('uses active logbook filters when adding and sends the displayed account', async () => {
  await showDashboard();
  fireEvent.click(screen.getByText('Logbook'));
  fireEvent.change(screen.getByLabelText('Filter by date'), { target: { value: '2025-01-01' } });
  fireEvent.change(screen.getByLabelText('Filter by time slot'), { target: { value: 'after_breakfast' } });
  fireEvent.click(screen.getByText('Add reading'));
  expect(screen.getByLabelText('Date').value).toBe('2025-01-01');
  expect(screen.getByLabelText('After breakfast').checked).toBe(true);
  fireEvent.change(screen.getByLabelText('Blood glucose'), { target: { value: '125' } });
  fireEvent.click(screen.getByText('Save reading'));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/readings', 'POST',
    { date: '2025-01-01', timeSlot: 'after_breakfast', value: 125 }, 7));
});
