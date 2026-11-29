const { dayKey, scheduledLocalDate, shiftDay } = require('./dates.cjs');

const repeatModes = ['once', 'daily', 'weekdays'];

function occurrence(alarm, date) {
  if (alarm.repeat === 'once' && alarm.date !== dayKey(date)) return null;
  if (alarm.repeat === 'weekdays' && (date.getDay() === 0 || date.getDay() === 6)) return null;
  return scheduledLocalDate(dayKey(date), alarm.time);
}

function nextAlarm(alarm, now) {
  if (alarm.snoozeUntil) return new Date(alarm.snoozeUntil);
  if (!alarm.enabled) return null;
  if (alarm.repeat === 'once') {
    const date = scheduledLocalDate(alarm.date, alarm.time);
    return date && date >= now ? date : null;
  }
  for (let offset = 0; offset <= 7; offset++) {
    const date = occurrence(alarm, shiftDay(now, offset));
    if (date && date >= now && dayKey(date) > (alarm.lastFired || '')) return date;
  }
  return null;
}

function latestOccurrence(alarm, now) {
  if (!alarm.enabled) return null;
  if (alarm.repeat === 'once') return scheduledLocalDate(alarm.date, alarm.time);
  const today = occurrence(alarm, now);
  return today && today <= now ? today : occurrence(alarm, shiftDay(now, -1));
}

module.exports = { repeatModes, nextAlarm, latestOccurrence };
