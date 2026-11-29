const pad = (number) => String(number).padStart(2, '0');

function dayKey(date) {
  return [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth() + 1), pad(date.getDate())].join(
    '-',
  );
}

function shiftDay(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function localDate(day, time = '00:00') {
  return new Date(`${day}T${time}:00`);
}

function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000')) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
}

function validTime(time) {
  return typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

const wallMinute = (date) => `${dayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

function scheduledLocalDate(day, time) {
  let date = localDate(day, time);
  const requested = `${day}T${time}`;
  if (wallMinute(date) !== requested) {
    // During a spring-forward gap, use the first available minute on the requested day.
    for (
      let previous = new Date(date.getTime() - 60000);
      wallMinute(previous) >= requested;
      previous = new Date(date.getTime() - 60000)
    )
      date = previous;
  }
  return dayKey(date) === day ? date : null;
}

module.exports = { pad, dayKey, shiftDay, localDate, scheduledLocalDate, validDay, validTime };
