const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createScheduleRepository } = require('../src/storage/schedule-repository.cjs');
const { createScheduleService } = require('../src/application/schedule-service.cjs');
const { advance, visibleAlerts } = require('../src/domain/reminders.cjs');
const { nextAlarm } = require('../src/domain/alarms.cjs');
const { listedTask, taskOnDate } = require('../src/domain/tasks.cjs');
const { localDate } = require('../src/domain/dates.cjs');

const monday = '2026-11-23';
const morning = localDate(monday, '08:30');
const initial = (overrides) => ({
  version: 1,
  alarms: [],
  tasks: [],
  alerts: [],
  briefDate: '',
  settings: { daily: true, theme: 'light', startup: false },
  ...overrides,
});
const task = (id, date = monday, time = '') => ({
  id,
  date,
  time,
  title: id,
  notes: '',
  done: false,
  reminded: false,
});
const alarm = (id, time, repeat = 'daily') => ({
  id,
  time,
  repeat,
  date: repeat === 'once' ? monday : null,
  title: id,
  enabled: true,
});

function sequence() {
  let index = 0;
  return () => `id-${++index}`;
}

test('idle scheduling reuses the existing state and records', () => {
  const state = initial({
    alarms: [{ ...alarm('later', '09:00'), lastFired: '2026-11-22' }],
    tasks: [task('later-task', monday, '09:00')],
    briefDate: monday,
  });
  assert.equal(advance(state, morning, true, sequence()), state);
});

test('due tasks are queued before unlock and the daily list only appears once per date', () => {
  const state = initial({
    tasks: [task('today'), task('due', monday, '08:00'), task('overdue', '2026-11-22', '09:00')],
  });
  const newId = sequence();
  const locked = advance(state, morning, false, newId);
  assert.equal(state.tasks[1].reminded, false);
  assert.deepEqual(
    locked.alerts.map((alert) => alert.kind),
    ['task', 'task'],
  );
  const unlocked = advance(locked, morning, true, newId);
  assert.equal(unlocked.briefDate, monday);
  assert.deepEqual(
    visibleAlerts(unlocked, morning)
      .at(-1)
      .tasks.map((item) => item.id),
    ['due', 'today'],
  );
  assert.equal(advance(unlocked, morning, true, newId), unlocked);
  const tomorrow = advance(unlocked, localDate('2026-11-24', '00:00'), false, newId);
  assert.equal(tomorrow.briefDate, monday);
  assert(!tomorrow.alerts.some((alert) => alert.kind === 'daily'));
});

test('weekdays skip weekends and a recent missed alarm is delivered once across midnight', () => {
  const recurring = alarm('weekday', '08:00', 'weekdays');
  assert.equal(
    nextAlarm(recurring, localDate('2026-11-21', '09:00')).getTime(),
    localDate(monday, '08:00').getTime(),
  );
  const state = initial({ alarms: [alarm('night', '23:59'), alarm('expired', '08:30', 'once')] });
  const now = localDate('2026-11-24', '00:05');
  const after = advance(state, now, false, sequence());
  assert.deepEqual(
    after.alerts.map((alert) => alert.itemId),
    ['night'],
  );
  assert.equal(after.alarms[1].enabled, false);
  assert.equal(advance(after, now, false, sequence()), after);
});

function fixture(state, startup = { available: false }) {
  let saved = state;
  let writes = 0;
  let clock = morning;
  let writingFails = false;
  const repository = {
    load: () => saved,
    save(next) {
      if (writingFails) throw new Error('disk failure');
      writes++;
      saved = next;
    },
  };
  const service = createScheduleService({ repository, startup, now: () => clock, newId: sequence() });
  return {
    service,
    saved: () => saved,
    writes: () => writes,
    moveClock: (next) => {
      clock = next;
    },
    failWrites: (fail) => {
      writingFails = fail;
    },
  };
}

test('saving a due task commits the task and its reminder together', () => {
  const f = fixture(initial());
  f.service.change(
    { action: 'save', kind: 'tasks', item: { title: 'Due', date: monday, time: '08:00' } },
    false,
  );
  assert.equal(f.writes(), 1);
  assert.equal(f.saved().tasks[0].reminded, true);
  const [alert] = f.service.alerts().alerts;
  assert.equal(alert.task.id, f.saved().tasks[0].id);
  f.service.actOnAlert({ id: alert.id, action: 'complete' });
  assert.equal(f.saved().tasks[0].done, true);
  assert.equal(f.saved().alerts.length, 0);
});

test('snoozing a one-time alarm persists and rings again after five minutes', () => {
  const f = fixture(initial({ alarms: [alarm('morning', '08:30', 'once')] }));
  assert(f.service.tick(false));
  const [alert] = f.service.alerts().alerts;
  f.service.actOnAlert({ id: alert.id, action: 'snooze' });
  assert.equal(f.saved().alarms[0].enabled, false);
  assert.equal(f.saved().alarms[0].snoozeUntil, morning.getTime() + 300000);
  f.moveClock(localDate(monday, '08:34'));
  assert.equal(f.service.tick(false), false);
  f.moveClock(localDate(monday, '08:35'));
  assert(f.service.tick(false));
  assert.equal(f.service.alerts().alerts[0].itemId, 'morning');
});

test('failed persistence leaves the scheduler eligible to retry', () => {
  const f = fixture(initial({ tasks: [task('pending', monday, '08:00')] }));
  f.failWrites(true);
  assert.throws(() => f.service.tick(true), /disk failure/);
  assert.equal(f.service.snapshot().tasks[0].reminded, false);
  assert.equal(f.saved().briefDate, '');
  f.failWrites(false);
  assert(f.service.tick(true));
  assert.equal(f.saved().briefDate, monday);
  assert.equal(f.saved().alerts.length, 2);
});

test('fresh settings reflect Windows login startup without changing its registration', () => {
  for (const enabled of [false, true]) {
    const state = initial();
    state.settings.startup = null;
    const f = fixture(state, {
      available: true,
      isEnabled: () => enabled,
      setEnabled: () => assert.fail('initialization must leave Windows registration alone'),
    });
    f.service.initialize();
    assert.equal(f.saved().settings.startup, enabled);
  }
});

test('login startup reverts when saving settings fails', () => {
  let enabled = false;
  const startup = {
    available: true,
    isEnabled: () => enabled,
    setEnabled: (next) => {
      enabled = next;
    },
  };
  const f = fixture(initial(), startup);
  f.failWrites(true);
  const command = { action: 'settings', daily: false, theme: 'dark', startup: true };
  assert.throws(() => f.service.change(command, true), /disk failure/);
  assert.equal(enabled, false);
  assert.equal(f.service.snapshot().settings.theme, 'light');
  f.failWrites(false);
  f.service.change(command, true);
  assert.equal(enabled, true);
  assert.equal(f.service.snapshot().settings.theme, 'dark');
});

test('the repository loads and updates a version 1 profile at its existing path', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'timekeeper-test-'));
  const file = path.join(directory, 'schedule.json');
  const legacy = initial({ tasks: [task('existing')], briefDate: monday });
  writeFileSync(file, JSON.stringify(legacy));
  t.after(() => rmSync(directory, { recursive: true, force: true, maxRetries: 3 }));
  const repository = createScheduleRepository(directory);
  assert.deepEqual(repository.load(), legacy);
  repository.save({ ...repository.load(), tasks: [{ ...legacy.tasks[0], done: true }] });
  const updated = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(updated.version, 1);
  assert.equal(updated.tasks[0].id, 'existing');
  assert.equal(updated.tasks[0].done, true);
});

test('an annual task saved after its anniversary starts next year and defaults to 09:00', () => {
  const f = fixture(initial());
  f.service.change(
    {
      action: 'save',
      kind: 'tasks',
      item: { title: 'Birthday', repeat: 'yearly', date: '2000-11-22', time: '' },
    },
    true,
  );
  const [record] = f.saved().tasks;
  assert.equal(record.time, '09:00');
  assert.equal(listedTask(record, monday).date, '2027-11-22');
  assert.deepEqual(f.service.alerts().alerts, []);
  f.moveClock(localDate('2027-11-23', '10:00'));
  assert(f.service.tick(true));
  assert.equal(f.service.alerts().alerts[0].occurrenceDate, '2027-11-22');
});

test('completing a yearly popup leaves next year eligible for both daily and timed reminders', () => {
  const f = fixture(initial());
  f.service.change(
    {
      action: 'save',
      kind: 'tasks',
      item: { title: 'Anniversary', repeat: 'yearly', date: '2000-11-23', time: '08:00' },
    },
    true,
  );
  const [alert, daily] = f.service.alerts().alerts;
  assert.equal(alert.occurrenceDate, monday);
  assert.equal(daily.tasks[0].date, monday);
  f.service.actOnAlert({ id: alert.id, action: 'complete' });
  assert.equal(taskOnDate(f.saved().tasks[0], monday).done, true);
  assert.equal(taskOnDate(f.saved().tasks[0], '2027-11-23').done, false);
  assert.deepEqual(f.service.alerts().alerts, []);
  const nextYear = '2027-11-23';
  f.moveClock(localDate(nextYear, '08:30'));
  assert(f.service.tick(true));
  const [next] = f.service.alerts().alerts;
  assert.equal(next.occurrenceDate, nextYear);
  assert.equal(f.service.tick(true), false);
  assert.deepEqual(f.service.actOnAlert({ id: next.id, action: 'open' }).route, {
    page: 'calendar',
    date: nextYear,
    id: f.saved().tasks[0].id,
  });
});

test('February 29 anniversary is February 28 in common years and returns to February 29 in leap years', () => {
  const record = { ...task('leap', '2028-02-29', '09:00'), repeat: 'yearly', startsOn: '2026-11-23' };
  assert.equal(taskOnDate(record, '2027-02-28'), null);
  assert.equal(taskOnDate(record, '2028-02-29').done, false);
  assert.equal(taskOnDate(record, '2029-02-28').date, '2029-02-28');
  assert.equal(taskOnDate(record, '2032-02-28'), null);
  assert.equal(taskOnDate(record, '2032-02-29').date, '2032-02-29');
});

test('changing a task to yearly preserves legacy records and limits completion to valid occurrences', () => {
  const old = task('existing', monday, '09:00');
  const f = fixture(initial({ tasks: [old, task('separate', '2026-11-24')] }));
  const { service } = f;
  service.change({ action: 'save', kind: 'tasks', item: { ...old, repeat: 'yearly' } }, false);
  const toggle = { action: 'toggle', kind: 'tasks', id: old.id };
  assert.throws(() => service.change({ ...toggle, occurrenceDate: '2027-11-24' }, false), /日期无效/);
  service.change({ ...toggle, occurrenceDate: monday }, false);
  assert.deepEqual(f.saved().tasks[0].completedDates, [monday]);
  assert.equal(taskOnDate(f.saved().tasks[0], '2027-11-23').done, false);
  assert.deepEqual(f.saved().tasks[1], task('separate', '2026-11-24'));
});
