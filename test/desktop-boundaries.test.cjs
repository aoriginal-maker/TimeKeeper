const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { registerIpc, isWindowSender } = require('../src/desktop/ipc.cjs');
const { createDashboardWindow } = require('../src/desktop/dashboard-window.cjs');
const { createPopupWindow } = require('../src/desktop/popup-window.cjs');

function windowFixture() {
  const window = new EventEmitter();
  const contents = new EventEmitter();
  const calls = [];
  let visible = false;
  contents.mainFrame = {};
  contents.send = (...args) => calls.push(args);
  window.webContents = contents;
  Object.assign(window, {
    removeMenu() {},
    loadFile: (...args) => calls.push(['load', ...args]),
    isMinimized: () => false,
    show: () => {
      visible = true;
    },
    focus() {},
    hide: () => {
      visible = false;
    },
    isVisible: () => visible,
    showInactive: () => {
      visible = true;
    },
    setBounds: (bounds) => calls.push(['bounds', bounds]),
    setBackgroundColor: (color) => calls.push(['color', color]),
  });
  return {
    window,
    calls,
    ready: () => contents.emit('did-finish-load'),
    sender: { sender: contents, senderFrame: contents.mainFrame },
  };
}

test('IPC accepts only the owning window and its main frame and wraps handler results', async () => {
  const dashboard = windowFixture();
  const popup = windowFixture();
  const callbacks = new Map();
  const registered = { handle: (channel, handler) => callbacks.set(channel, handler) };
  const windows = {
    isDashboardSender: (event) => isWindowSender(event, dashboard.window),
    isPopupSender: (event) => isWindowSender(event, popup.window),
    setPopupHeight: (height) => height,
  };
  registerIpc(
    windows,
    {
      snapshot: () => ({ ok: true }),
      shortcuts: {},
      timeZone: {},
      mindMaps: {},
      newspaper: {},
      alertAction: () => {
        throw new Error('expected failure');
      },
    },
    registered,
  );
  assert.deepEqual(await callbacks.get('snapshot')(dashboard.sender), { value: { ok: true } });
  assert.match((await callbacks.get('snapshot')(popup.sender)).error, /操作来源无效/);
  assert.match(
    (await callbacks.get('snapshot')({ ...dashboard.sender, senderFrame: {} })).error,
    /操作来源无效/,
  );
  assert.match(
    (await callbacks.get('snapshot')({ ...dashboard.sender, senderFrame: null })).error,
    /操作来源无效/,
  );
  assert.deepEqual(await callbacks.get('popup-height')(popup.sender, 123), { value: 123 });
  assert.match((await callbacks.get('alert-action')(popup.sender)).error, /expected failure/);
});

test('dashboard queues navigation until load and hides on close until quitting', () => {
  const { window, calls, ready } = windowFixture();
  const controller = createDashboardWindow({
    create: () => window,
    screen: { getPrimaryDisplay: () => ({ workArea: { width: 1600, height: 900 } }) },
    getTheme: () => 'dark',
  });
  const route = { page: 'calendar', date: '2026-11-26' };
  controller.show(route);
  assert(!window.isVisible());
  assert.equal(calls[0][2].query.theme, 'dark');
  ready();
  assert(window.isVisible());
  assert.deepEqual(calls.at(-1), ['navigate', route]);
  let prevented = false;
  const closing = {
    preventDefault() {
      prevented = true;
    },
  };
  window.emit('close', closing);
  assert(prevented);
  assert(!window.isVisible());
  controller.show();
  assert(window.isVisible());
  controller.prepareToQuit();
  prevented = false;
  window.emit('close', closing);
  assert(!prevented);
  window.emit('closed');
  assert.equal(controller.current(), null);
});

test('popup waits for layout, uses the cursor display, and removes display listeners at quit', () => {
  const { window, calls, ready, sender } = windowFixture();
  const screen = new EventEmitter();
  let suspended = true;
  screen.getCursorScreenPoint = () => ({ x: -340, y: 20 });
  screen.getDisplayNearestPoint = (point) => {
    assert.equal(point.x, -340);
    return { workArea: { x: -1000, y: 0, width: 1000, height: 800 } };
  };
  const popup = createPopupWindow({ create: () => window, screen, isSuspended: () => suspended });
  popup.update({ theme: 'dark', alerts: [{ id: 'one' }] });
  assert(popup.owns(sender));
  ready();
  popup.setHeight(200);
  assert(!window.isVisible());
  suspended = false;
  screen.emit('display-metrics-changed');
  assert.deepEqual(calls.at(-1), ['bounds', { x: -410, y: 584, width: 394, height: 200 }]);
  assert(window.isVisible());
  popup.update({ theme: 'dark', alerts: [] });
  assert(!window.isVisible());
  popup.prepareToQuit();
  assert.equal(screen.listenerCount('display-metrics-changed'), 0);
});
