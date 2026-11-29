const path = require('node:path');
const { readJson, writeJson } = require('./json-file.cjs');
const { validDay, validTime } = require('../domain/dates.cjs');
const { repeatModes } = require('../domain/alarms.cjs');

const initialState = () => ({
  version: 1,
  alarms: [],
  tasks: [],
  alerts: [],
  briefDate: '',
  settings: { startup: null, daily: true, theme: 'light' },
});

const isString = (value) => typeof value === 'string';
const optionalDay = (value) => value === undefined || value === '' || validDay(value);
const optionalNumber = (value) => value == null || Number.isFinite(value);
const record = (value) =>
  typeof value?.id === 'string' && typeof value.title === 'string' && optionalNumber(value.createdAt);
const alarm = (value) =>
  record(value) &&
  repeatModes.includes(value.repeat) &&
  validTime(value.time) &&
  (value.repeat !== 'once' || validDay(value.date)) &&
  typeof value.enabled === 'boolean' &&
  optionalDay(value.lastFired) &&
  optionalNumber(value.armedAt) &&
  optionalNumber(value.snoozeUntil);
const task = (value) =>
  record(value) &&
  validDay(value.date) &&
  (value.time === '' || validTime(value.time)) &&
  (value.notes === undefined || isString(value.notes)) &&
  (value.repeat == null || ['once', 'yearly'].includes(value.repeat)) &&
  (value.done === undefined || typeof value.done === 'boolean') &&
  (value.reminded === undefined || typeof value.reminded === 'boolean') &&
  optionalDay(value.startsOn) &&
  optionalDay(value.lastRemindedDate) &&
  (value.completedDates === undefined ||
    (Array.isArray(value.completedDates) && value.completedDates.every(validDay)));

function alert(value) {
  if (typeof value?.id !== 'string') return false;
  if (value.kind === 'daily') return validDay(value.date);
  if (!isString(value.itemId)) return false;
  if (value.kind === 'task') return optionalDay(value.occurrenceDate);
  return value.kind === 'alarm' && isString(value.title) && Number.isFinite(value.time);
}

function validList(list, check) {
  return (
    Array.isArray(list) && list.every(check) && new Set(list.map((value) => value.id)).size === list.length
  );
}

const isValid = (state) =>
  state?.version === 1 &&
  validList(state.alarms, alarm) &&
  validList(state.tasks, task) &&
  validList(state.alerts, alert) &&
  optionalDay(state.briefDate) &&
  ['dark', 'light'].includes(state.settings?.theme) &&
  typeof state.settings.daily === 'boolean' &&
  [null, true, false].includes(state.settings.startup);

function createScheduleRepository(directory) {
  const file = path.join(directory, 'schedule.json');
  let problem = '';
  let needsManualSave = false;
  return {
    load: () =>
      readJson(file, initialState, isValid, (message, recovered) => {
        problem = message;
        needsManualSave = !recovered;
      }),
    save(state) {
      writeJson(file, state, isValid);
      needsManualSave = false;
    },
    needsManualSave: () => needsManualSave,
    getProblem: () => problem,
  };
}

module.exports = { createScheduleRepository };
