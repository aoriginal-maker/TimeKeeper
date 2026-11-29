const { loadView, backgroundFor } = require('./window-view.cjs');
const wmTimeChange = 0x001e;

function createDashboardWindow({ create, screen, icon, onTimeChange, getTheme }) {
  let window;
  /** @type {import('../shared/ipc-contract.js').ReminderRoute} */
  let route;
  let ready = false,
    exiting = false;

  /** @param {import('../shared/ipc-contract.js').ReminderRoute} [targetRoute] */
  function show(targetRoute) {
    if (targetRoute) route = targetRoute;
    if (!window) {
      const { workArea } = screen.getPrimaryDisplay();
      const theme = getTheme();
      window = create(
        {
          title: '时序',
          icon,
          width: Math.min(1232, workArea.width - 28),
          height: Math.min(850, workArea.height - 24),
          minWidth: 640,
          minHeight: 520,
        },
        {},
        theme,
        'paper',
      );
      window.removeMenu();
      window.hookWindowMessage?.(wmTimeChange, onTimeChange);
      window.on('close', (event) => {
        if (exiting) return;
        event.preventDefault();
        window.hide();
      });
      window.on('closed', () => {
        window = null;
        ready = false;
      });
      window.webContents.on('did-finish-load', () => {
        ready = true;
        show();
      });
      loadView(window, 'index.html', theme);
    }
    if (!ready) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    if (route) {
      send('navigate', route);
      route = null;
    }
  }

  /** @param {import('../shared/ipc-contract.js').EventMessage<'state' | 'navigate' | 'newspaper' | 'time-zone'>} message */
  function send(...[channel, payload]) {
    if (!ready) return;
    if (channel === 'state') window.setBackgroundColor(backgroundFor('paper', payload.settings.theme));
    window.webContents.send(channel, payload);
  }

  return {
    show,
    send,
    current: () => window,
    prepareToQuit() {
      exiting = true;
    },
  };
}

module.exports = { createDashboardWindow };
