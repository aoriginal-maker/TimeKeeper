const { dayKey, scheduledLocalDate } = require('./dates.cjs');
const { latestOccurrence } = require('./alarms.cjs');
const { latestTask, setTaskDone, sortTasks, taskOnDate, tasksOnDate } = require('./tasks.cjs');

const alarmWindow = 12 * 60 * 60 * 1000;
const snoozeInterval = 5 * 60 * 1000;

function advanceAlarms(alarms, alerts, now, newId) {
  const timestamp = now.getTime();
  const cutoff = timestamp - alarmWindow;
  let updatedAlarms = alarms;
  const pending = [];
  const queued = new Set(alerts.filter((alert) => alert.kind === 'alarm').map((alert) => alert.itemId));

  for (const [index, alarm] of alarms.entries()) {
    const snoozeDue = alarm.snoozeUntil && alarm.snoozeUntil <= timestamp;
    const scheduled = latestOccurrence(alarm, now);
    const due = scheduled && scheduled <= now && dayKey(scheduled) > (alarm.lastFired || '');
    if (!snoozeDue && !due) continue;
    const shouldRing =
      (snoozeDue && alarm.snoozeUntil >= cutoff) ||
      (due && scheduled.getTime() >= cutoff && scheduled.getTime() >= (alarm.armedAt || 0));
    const updated = { ...alarm };
    if (due) {
      updated.lastFired = dayKey(scheduled);
      if (alarm.repeat === 'once') updated.enabled = false;
    }
    if (snoozeDue || shouldRing) updated.snoozeUntil = null;
    if (updatedAlarms === alarms) updatedAlarms = alarms.slice();
    updatedAlarms[index] = updated;
    if (shouldRing && !queued.has(alarm.id)) {
      pending.push({
        id: newId(),
        kind: 'alarm',
        itemId: alarm.id,
        title: alarm.title,
        time: snoozeDue ? timestamp : scheduled.getTime(),
      });
    }
  }
  return { alarms: updatedAlarms, pending };
}

function advanceTimedTasks(tasks, now, today, newId) {
  let updatedTasks = tasks;
  const replaced = new Set();
  const pending = [];
  for (const [index, task] of tasks.entries()) {
    if (!task.time) continue;
    const occurrence = latestTask(task, today);
    if (!occurrence || occurrence.done) continue;
    const scheduled = scheduledLocalDate(occurrence.date, task.time);
    if (!scheduled || scheduled > now) continue;
    const yearly = task.repeat === 'yearly';
    if (yearly ? task.lastRemindedDate >= occurrence.date : task.reminded) continue;
    if (updatedTasks === tasks) updatedTasks = tasks.slice();
    if (yearly) {
      updatedTasks[index] = { ...task, lastRemindedDate: occurrence.date };
      replaced.add(task.id);
      pending.push({ id: newId(), kind: 'task', itemId: task.id, occurrenceDate: occurrence.date });
    } else {
      updatedTasks[index] = { ...task, reminded: true };
      pending.push({ id: newId(), kind: 'task', itemId: task.id });
    }
  }
  return { tasks: updatedTasks, replaced, pending };
}

function advanceDailyBrief(state, tasks, alerts, today, canShowDaily, newId) {
  if (!canShowDaily || !state.settings.daily || state.briefDate === today) {
    return { briefDate: state.briefDate, pending: [] };
  }
  const shouldShow =
    !alerts.some((alert) => alert.kind === 'daily') && tasksOnDate(tasks, today).some((task) => !task.done);
  return { briefDate: today, pending: shouldShow ? [{ id: newId(), kind: 'daily', date: today }] : [] };
}

function advance(state, now, canShowDaily, newId) {
  const today = dayKey(now);
  const cutoff = now.getTime() - alarmWindow;
  const expired = (alert) =>
    (alert.kind === 'alarm' && alert.time < cutoff) || (alert.kind === 'daily' && alert.date !== today);
  let alerts = state.alerts.some(expired) ? state.alerts.filter((alert) => !expired(alert)) : state.alerts;

  const alarms = advanceAlarms(state.alarms, alerts, now, newId);
  const tasks = advanceTimedTasks(state.tasks, now, today, newId);
  if (tasks.replaced.size) {
    alerts = alerts.filter((alert) => alert.kind !== 'task' || !tasks.replaced.has(alert.itemId));
  }
  const brief = advanceDailyBrief(state, tasks.tasks, alerts, today, canShowDaily, newId);
  if (
    alarms.alarms === state.alarms &&
    tasks.tasks === state.tasks &&
    alerts === state.alerts &&
    brief.briefDate === state.briefDate
  )
    return state;

  const pending = [...alarms.pending, ...tasks.pending, ...brief.pending];
  return {
    ...state,
    alarms: alarms.alarms,
    tasks: tasks.tasks,
    briefDate: brief.briefDate,
    alerts: pending.length ? [...alerts, ...pending] : alerts,
  };
}

function visibleAlerts(state, now) {
  if (!state.alerts.length) return [];
  const today = dayKey(now);
  const tasksById = new Map(state.tasks.map((task) => [task.id, task]));
  return state.alerts
    .flatMap((alert) => {
      if (alert.kind === 'task') {
        const task = tasksById.get(alert.itemId);
        const occurrence = task && (alert.occurrenceDate ? taskOnDate(task, alert.occurrenceDate) : task);
        return occurrence && !occurrence.done ? [{ ...alert, task: occurrence }] : [];
      }
      if (alert.kind === 'daily') {
        if (alert.date !== today) return [];
        const tasks = sortTasks(tasksOnDate(state.tasks, today).filter((task) => !task.done));
        return tasks.length ? [{ ...alert, tasks }] : [];
      }
      return [alert];
    })
    .sort((a, b) => Number(b.kind === 'alarm') - Number(a.kind === 'alarm'));
}

/**
 * @param {import('../shared/ipc-contract.js').AlertCommand['action']} action
 * @returns {import('../shared/ipc-contract.js').ReminderRoute | undefined}
 */
function applyAlertAction(state, alert, action, timestamp) {
  /** @type {import('../shared/ipc-contract.js').ReminderRoute | undefined} */
  let route;
  if (action === 'open' && alert.kind === 'task')
    route = alert.occurrenceDate
      ? { page: 'calendar', date: alert.occurrenceDate, id: alert.itemId }
      : { page: 'tasks', id: alert.itemId };
  if (action === 'open' && alert.kind === 'daily') route = { page: 'calendar', date: alert.date };
  if (action === 'snooze' && alert.kind === 'alarm') {
    const alarm = state.alarms.find((entry) => entry.id === alert.itemId);
    if (alarm) alarm.snoozeUntil = timestamp + snoozeInterval;
  }
  if (action === 'complete' && alert.kind === 'task') {
    const task = state.tasks.find((entry) => entry.id === alert.itemId);
    if (task) setTaskDone(task, alert.occurrenceDate || task.date, true);
  }
  state.alerts = state.alerts.filter((entry) => entry.id !== alert.id);
  return route;
}

module.exports = { advance, visibleAlerts, applyAlertAction };
