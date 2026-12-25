export const slots = {
  morning_fasting: 'Morning (fasting)',
  after_breakfast: 'After breakfast',
  after_lunch: 'After lunch',
  after_dinner: 'After dinner',
};

const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });

export function today(now = new Date()) {
  return calendar.format(now);
}

// Calendar dates have no time of day. Use UTC for both arithmetic and display.
export function offsetDate(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatDate(date, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}

export function firstOpenSlot(readings, date) {
  const used = readings.filter(r => r.date === date).map(r => r.timeSlot);
  return Object.keys(slots).find(key => !used.includes(key)) || 'morning_fasting';
}

export function readingError({ date, timeSlot, value, id }, readings, maxDate) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Choose a valid date.';
  if (date > maxDate) return 'Date cannot be in the future.';
  if (!Object.hasOwn(slots, timeSlot)) return 'Choose a time slot.';
  const others = readings.filter(r => r.date === date && r.id !== id);
  if (others.length >= 4) return 'You can add only 4 readings per day.';
  if (others.some(r => r.timeSlot === timeSlot)) {
    return `You already have a reading for ${slots[timeSlot]} on this date.`;
  }
  if (!value.trim()) return 'Please enter a glucose value.';
  if (!/^\d+$/.test(value.trim()) || Number(value) < 40 || Number(value) > 600) {
    return 'Enter a whole number between 40 and 600 mg/dL.';
  }
  return '';
}
