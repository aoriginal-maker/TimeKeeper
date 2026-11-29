const { loadView, backgroundFor } = require('./window-view.cjs');
const { isWindowSender } = require('./ipc.cjs');
const popupWidth = 394;
const inset = 16;

function createPopupWindow({ create, screen, isSuspended }) {
  let window;
  /** @type {import('../shared/ipc-contract.js').AlertSnapshot} */
  let payload;
  let height = 0,
    ready = false,
    exiting = false;

  function place() {
    if (!window || !ready || !height || isSuspended()) return;
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const width = Math.min(popupWidth, workArea.width - 2 * inset);
    const visibleHeight = Math.min(height, workArea.height - 2 * inset, 430);
    window.setBounds({
      x: workArea.x + workArea.width - width - inset,
      y: workArea.y + workArea.height - visibleHeight - inset,
      width,
      height: visibleHeight,
    });
    if (!window.isVisible()) window.showInactive();
  }

  function send() {
    window.setBackgroundColor(backgroundFor('board', payload.theme));
    window.webContents.send('alerts', payload);
  }

  /** @param {import('../shared/ipc-contract.js').AlertSnapshot} nextPayload */
  function update(nextPayload) {
    payload = nextPayload;
    if (!payload.alerts.length) {
      height = 0;
      window?.hide();
    } else if (!window) {
      window = create(
        {
          title: '时序提醒',
          width: popupWidth,
          height: 180,
          frame: false,
          alwaysOnTop: true,
          resizable: false,
          maximizable: false,
          minimizable: false,
          skipTaskbar: true,
        },
        { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
        payload.theme,
        'board',
      );
      window.webContents.on('did-finish-load', () => {
        ready = true;
        send();
      });
      window.on('close', (event) => {
        if (!exiting) event.preventDefault();
      });
      window.on('closed', () => {
        window = null;
        ready = false;
        height = 0;
      });
      loadView(window, 'popup.html', payload.theme);
    }
    if (ready) send();
  }

  /** @param {number} value */
  function setHeight(value) {
    if (!Number.isInteger(value) || value < 0 || !payload?.alerts.length) return;
    height = value;
    place();
  }

  const displayEvents = ['display-metrics-changed', 'display-added', 'display-removed'];
  for (const event of displayEvents) screen.on(event, place);
  return {
    place,
    update,
    setHeight,
    owns: (event) => isWindowSender(event, window),
    prepareToQuit() {
      exiting = true;
      for (const event of displayEvents) screen.removeListener(event, place);
    },
  };
}

module.exports = { createPopupWindow };
