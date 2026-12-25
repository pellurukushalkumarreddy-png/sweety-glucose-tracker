// Use the same calendar day regardless of the database or server's time zone.
const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

function today(now = new Date()) {
  const parts = Object.fromEntries(calendar.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function dateError(date) {
  const invalid = 'Enter a valid date in YYYY-MM-DD format.';
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000')) {
    return invalid;
  }
  // Round-trip to reject dates that JavaScript normalizes, such as February 30.
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return invalid;
  }
  if (date > today()) return 'Date cannot be in the future.';
  return null;
}

module.exports = { today, dateError };
