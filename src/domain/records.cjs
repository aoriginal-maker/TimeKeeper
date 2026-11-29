const { dayKey, scheduledLocalDate, validDay, validTime } = require('./dates.cjs');
const { repeatModes } = require('./alarms.cjs');
const { yearlyTime, taskOnDate, setTaskDone } = require('./tasks.cjs');

const { cleanText } = require('./text.cjs');

function removeItemAlerts(state, id) {
  state.alerts = state.alerts.filter((alert) => alert.itemId !== id);
}

function saveAlarm(state, input, previous, identity, timestamp) {
  const { date, time, repeat } = input;
  if (!repeatModes.includes(repeat) || !validTime(time) || (repeat === 'once' && !validDay(date))) {
    throw new Error('请选择有效的闹铃时间。');
  }
  const alarmDate = repeat === 'once' ? date : null;
  const enabled = previous?.enabled ?? true;
  const scheduled = repeat === 'once' ? scheduledLocalDate(date, time) : null;
  if (repeat === 'once' && !scheduled) throw new Error('该日期在当前时区无法安排闹铃。');
  if (enabled && scheduled && scheduled.getTime() <= timestamp) {
    throw new Error('请选择未来的日期和时间。');
  }
  const alarm = { ...previous, ...identity, date: alarmDate, time, repeat, enabled };
  if (!previous || time !== previous.time || repeat !== previous.repeat || alarmDate !== previous.date) {
    Object.assign(alarm, { armedAt: timestamp, lastFired: '', snoozeUntil: null });
    removeItemAlerts(state, alarm.id);
  } else {
    for (const alert of state.alerts) {
      if (alert.itemId === alarm.id) alert.title = alarm.title;
    }
  }
  return alarm;
}

function saveTask(state, input, previous, identity, timestamp) {
  const { date, repeat = 'once' } = input;
  const time = repeat === 'yearly' && input.time === '' ? yearlyTime : input.time;
  if (!['once', 'yearly'].includes(repeat) || !validDay(date) || (time !== '' && !validTime(time))) {
    throw new Error('请选择有效的任务日期和时间。');
  }
  const changedDate = !previous || date !== previous.date || repeat !== (previous.repeat || 'once');
  const changedSchedule = changedDate || time !== previous.time;
  if (changedSchedule) removeItemAlerts(state, identity.id);
  const task = { ...previous, ...identity, repeat, date, time, notes: cleanText(input.notes, 2000) };
  if (repeat === 'yearly') {
    task.startsOn = changedDate ? dayKey(new Date(timestamp)) : previous.startsOn;
    task.completedDates = changedDate
      ? previous?.repeat !== 'yearly' && previous?.done && previous.date === date
        ? [date]
        : []
      : previous.completedDates;
    task.lastRemindedDate = changedSchedule ? '' : previous.lastRemindedDate;
    delete task.done;
    delete task.reminded;
  } else {
    task.done =
      previous?.repeat === 'yearly' ? Boolean(taskOnDate(previous, date)?.done) : previous?.done || false;
    task.reminded = changedSchedule ? false : previous.reminded;
    delete task.startsOn;
    delete task.completedDates;
    delete task.lastRemindedDate;
  }
  return task;
}

function saveRecord(state, kind, input, timestamp, newId) {
  const items = state[kind];
  const index = items.findIndex((item) => item.id === input.id);
  const previous = items[index];
  if (input.id && !previous) throw new Error('这条记录已被删除。');
  const title = cleanText(input.title, 100);
  if (!title) throw new Error('请输入名称。');
  const identity = { id: previous?.id || newId(), title, createdAt: previous?.createdAt || timestamp };
  const item =
    kind === 'alarms'
      ? saveAlarm(state, input, previous, identity, timestamp)
      : saveTask(state, input, previous, identity, timestamp);
  if (previous) items[index] = item;
  else items.push(item);
}

function toggleAlarm(state, alarm, timestamp) {
  const wasOn = alarm.enabled || alarm.snoozeUntil;
  const scheduled = alarm.repeat === 'once' ? scheduledLocalDate(alarm.date, alarm.time) : null;
  if (!wasOn && alarm.repeat === 'once' && (!scheduled || scheduled.getTime() <= timestamp)) {
    throw new Error('这次闹铃的时间已过，请先编辑日期或时间。');
  }
  alarm.enabled = !wasOn;
  alarm.armedAt = timestamp;
  alarm.snoozeUntil = null;
  removeItemAlerts(state, alarm.id);
}

/** @param {Exclude<import('../shared/ipc-contract.js').ScheduleCommand, {action: 'settings'}>} command */
function applyRecordCommand(state, command, timestamp, newId) {
  const { action, kind } = command;
  if (!['alarms', 'tasks'].includes(kind)) throw new Error('记录类型无效。');
  if (action === 'save') {
    const { item } = command;
    if (!item || typeof item !== 'object') throw new Error('记录内容无效。');
    return saveRecord(state, kind, item, timestamp, newId);
  }
  const { id } = command;
  const record = state[kind].find((entry) => entry.id === id);
  if (!record) throw new Error('这条记录已被删除。');
  if (action === 'delete') {
    state[kind] = state[kind].filter((entry) => entry.id !== id);
    removeItemAlerts(state, id);
  } else if (action === 'toggle' && kind === 'alarms') {
    toggleAlarm(state, record, timestamp);
  } else if (action === 'toggle' && kind === 'tasks') {
    const { occurrenceDate } = command;
    const date = record.repeat === 'yearly' ? occurrenceDate : record.date;
    const occurrence = validDay(date) ? taskOnDate(record, date) : null;
    if (!occurrence) throw new Error('这次待办的日期无效。');
    setTaskDone(record, date, !occurrence.done);
    if (!occurrence.done) {
      state.alerts = state.alerts.filter(
        (alert) => alert.itemId !== id || (record.repeat === 'yearly' && alert.occurrenceDate !== date),
      );
    }
  } else {
    throw new Error('操作无效。');
  }
}

module.exports = { applyRecordCommand };
