import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ReadingForm } from '../src/ReadingDialog';
import { slots, today } from '../src/readings';

afterEach(cleanup);

const date = '2026-10-15';
const fullDay = Object.keys(slots).map((timeSlot, i) => ({ id: i + 1, date, timeSlot, value: 100 + i }));

function openForm(readings = [], initial = { date }) {
  const onSave = vi.fn();
  render(<ReadingForm initial={initial} readings={readings} onSave={onSave} maxDate={date} />);
  function submit(value) {
    fireEvent.change(screen.getByLabelText('Blood glucose'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: initial.id ? 'Save changes' : 'Save reading' }));
  }
  return { submit, onSave };
}

it('switches dates at midnight in India', () => {
  expect(today(new Date('2026-10-14T18:29:59Z'))).toBe('2026-10-14');
  expect(today(new Date('2026-10-14T18:30:00Z'))).toBe(date);
});

it('asks for a reading when the field is blank', () => {
  const { submit, onSave } = openForm();
  submit('');
  expect(screen.getByRole('alert').textContent).toMatch(/enter a glucose value/i);
  expect(onSave).not.toHaveBeenCalled();
});

it.each(['39', '601', '100.5', '1e2', 'hello'])('rejects invalid input %s', value => {
  const { submit, onSave } = openForm();
  submit(value);
  expect(screen.getByRole('alert').textContent).toMatch(/whole number between 40 and 600/);
  expect(onSave).not.toHaveBeenCalled();
});

it.each([40, 600])('sends %i as a number in the first available slot', value => {
  const { submit, onSave } = openForm(fullDay.slice(0, 2));
  submit(String(value));
  expect(onSave).toHaveBeenCalledWith({ date, timeSlot: 'after_lunch', value });
});

it('rejects future dates', () => {
  const { submit, onSave } = openForm();
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-16' } });
  submit('108');
  expect(screen.getByRole('alert').textContent).toMatch(/future/);
  expect(onSave).not.toHaveBeenCalled();
});

it('names the conflicting slot and allows a correction', () => {
  const { submit, onSave } = openForm(fullDay.slice(0, 2));
  fireEvent.click(screen.getByLabelText('After breakfast'));
  submit('121');
  expect(screen.getByRole('alert').textContent).toMatch(/After breakfast/);
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('After dinner'));
  submit('121');
  expect(onSave).toHaveBeenCalledWith({ date, timeSlot: 'after_dinner', value: 121 });
});

it('marks already logged slots, excluding the current reading and other dates', () => {
  openForm(fullDay, fullDay[1]);
  expect(screen.getAllByText('Already logged')).toHaveLength(3);
  expect(screen.getByRole('radio', { name: 'After breakfast' }).hasAttribute('aria-describedby')).toBe(false);
  expect(screen.getByRole('radio', { name: 'After lunch', description: 'Already logged' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-14' } });
  expect(screen.queryByText('Already logged')).toBeNull();
});

it('blocks a fifth reading but allows the same slot on another day', () => {
  const { submit, onSave } = openForm(fullDay);
  submit('132');
  expect(screen.getByRole('alert').textContent).toMatch(/only 4 readings/);
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-14' } });
  submit('132');
  expect(onSave).toHaveBeenCalledOnce();
});

it('can edit a full day without counting the record against itself', () => {
  const { submit, onSave } = openForm(fullDay, fullDay[1]);
  submit('116');
  expect(onSave).toHaveBeenCalledWith({ date, timeSlot: 'after_breakfast', value: 116 });
});
