const { dateError } = require('../dates');

const slotLabels = {
  morning_fasting: 'Morning (fasting)',
  after_breakfast: 'After breakfast',
  after_lunch: 'After lunch',
  after_dinner: 'After dinner',
};
const slots = Object.keys(slotLabels);
const fields = ['date', 'timeSlot', 'value'];

function readingError(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length) {
    return 'Provide a glucose reading.';
  }
  if (Object.keys(body).some((key) => !fields.includes(key))) {
    return 'Only date, timeSlot and value can be supplied.';
  }
  if (!partial || Object.hasOwn(body, 'date')) {
    const error = dateError(body.date);
    if (error) return error;
  }
  if ((!partial || Object.hasOwn(body, 'timeSlot')) && !slots.includes(body.timeSlot)) {
    return 'Choose one of the four time slots.';
  }
  if (!partial || Object.hasOwn(body, 'value')) {
    const { value } = body;
    if (value == null || value === '') return 'Please enter a glucose value.';
    if (!Number.isInteger(value) || value < 40 || value > 600) {
      return 'Value must be a whole number between 40 and 600 mg/dl.';
    }
  }
  return null;
}

module.exports = { slots, slotLabels, readingError };
