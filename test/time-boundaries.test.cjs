const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { cleanText } = require('../src/domain/text.cjs');

test('truncation does not split emoji, flags, or combining accents', () => {
  assert.equal(cleanText('你🤔', 2), '你');
  assert.equal(cleanText('👩🏽‍💻!', 6), '');
  assert.equal(cleanText('🇨🇳!', 4), '🇨🇳');
  assert.equal(cleanText('A e\u0301!', 3), 'A ');
});

test('spring-forward alarms and tasks run at the first real minute and fall-back alarms ring once', () => {
  execFileSync(
    process.execPath,
    [
      '--eval',
      `
    const assert = require('node:assert/strict');
    const { scheduledLocalDate } = require('./src/domain/dates.cjs');
    const { advance } = require('./src/domain/reminders.cjs');
    let id = 0;
    const timestamp = value => new Date(value);
    const newId = () => String(++id);
    const state = {
      alarms: [{ id: 'a', title: '闹铃', time: '02:30', repeat: 'daily', enabled: true }],
      tasks: [{ id: 't', date: '2026-03-08', title: '任务', time: '02:30' }],
      briefDate: '', alerts: [], settings: { daily: false }
    };
    assert.equal(scheduledLocalDate('2026-03-08', '02:30').toISOString(), '2026-03-08T07:00:00.000Z');
    assert.deepEqual(advance(state, timestamp('2026-03-08T01:59:00-05:00'), false, newId).alerts, []);
    const fired = advance(state, timestamp('2026-03-08T03:00:00-04:00'), false, newId);
    assert.deepEqual(fired.alerts.map(alert => alert.kind), ['alarm', 'task']);
    const overlap = { ...state, tasks: [], alarms: [{ ...state.alarms[0], time: '01:30' }] };
    assert.equal(scheduledLocalDate('2026-11-01', '01:30').toISOString(), '2026-11-01T05:30:00.000Z');
    const first = advance(overlap, timestamp('2026-11-01T01:30:00-04:00'), false, newId);
    assert.equal(first.alerts.length, 1);
    assert.deepEqual(advance({ ...first, alerts: [] }, timestamp('2026-11-01T01:30:00-05:00'), false, newId).alerts, []);
  `,
    ],
    { cwd: path.join(__dirname, '..'), env: { ...process.env, TZ: 'America/New_York' } },
  );
});
