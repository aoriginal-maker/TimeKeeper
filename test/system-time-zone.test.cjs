const assert = require('node:assert/strict');
const test = require('node:test');
const { createSystemTimeZone } = require('../src/desktop/system-time-zone.cjs');

const currentZone = { id: 'China Standard Time', name: '(UTC+08:00) 北京' };
const targetZone = { id: 'Nepal Standard Time', name: '(UTC+05:45) 加德满都' };

function setup() {
  let id = currentZone.id;
  const calls = [];
  const platform = {
    current: async () => id,
    choices: async () => [currentZone, targetZone],
    async set(next) {
      calls.push(['set', next]);
      id = next;
    },
    async refreshLocalDates() {
      calls.push(['refresh']);
    },
  };
  const store = createSystemTimeZone({ platform, onChange: (zone) => calls.push(['notify', zone.id]) });
  return { store, platform, calls };
}

test('only a listed Windows time zone is written, and choosing the current zone is a no-op', async () => {
  const { store, calls } = setup();
  await assert.rejects(store.set('Nepal Standard Time_dstoff'), /列表/);
  assert.deepEqual(await store.set(currentZone.id), currentZone);
  assert.deepEqual(calls, []);
  assert.deepEqual(await store.set(targetZone.id), targetZone);
  assert.deepEqual(calls, [['set', targetZone.id], ['refresh'], ['notify', targetZone.id]]);
});

test('a denied or ignored setting is reported and later attempts remain usable', async () => {
  const { store, platform, calls } = setup();
  const set = platform.set;
  platform.set = async () => {
    throw new Error('Access denied');
  };
  await assert.rejects(store.set(targetZone.id), /权限/);
  platform.set = async () => {};
  await assert.rejects(store.set(targetZone.id), /当前使用的时区/);
  assert.deepEqual(calls, []);
  platform.set = set;
  assert.deepEqual(await store.set(targetZone.id), targetZone);
});
