const { BrowserWindow, screen } = require('electron');
const { createAppWindow } = require('./window-view.cjs');
const { createDashboardWindow } = require('./dashboard-window.cjs');
const { createPopupWindow } = require('./popup-window.cjs');
const { isWindowSender } = require('./ipc.cjs');

function createWindows(isSuspended, icon, onTimeChange, getTheme) {
  const create = (options, rendererOptions, theme, surface) =>
    createAppWindow(BrowserWindow, options, rendererOptions, theme, surface);
  const dashboard = createDashboardWindow({ create, screen, icon, onTimeChange, getTheme });
  const popup = createPopupWindow({ create, screen, isSuspended });
  return {
    showDashboard: dashboard.show,
    dashboard: dashboard.current,
    /** @param {import('../shared/ipc-contract.js').ScheduleSnapshot} snapshot */
    sendSnapshot: (snapshot) => dashboard.send('state', snapshot),
    /** @param {import('../shared/ipc-contract.js').TimeZone} zone */
    sendTimeZone: (zone) => dashboard.send('time-zone', zone),
    /** @param {import('../shared/ipc-contract.js').NewspaperSnapshot} snapshot */
    sendNewspaper: (snapshot) => dashboard.send('newspaper', snapshot),
    isDashboardSender: (event) => isWindowSender(event, dashboard.current()),
    isPopupSender: (event) => popup.owns(event),
    updatePopup: popup.update,
    placePopup: popup.place,
    setPopupHeight: popup.setHeight,
    prepareToQuit() {
      dashboard.prepareToQuit();
      popup.prepareToQuit();
    },
  };
}

module.exports = { createWindows };
