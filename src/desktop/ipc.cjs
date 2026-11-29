function isWindowSender(event, window) {
  return Boolean(
    window &&
    event.sender === window.webContents &&
    event.senderFrame &&
    event.senderFrame === event.sender.mainFrame,
  );
}

/** @typedef {keyof import('../shared/ipc-contract.js').InvokeChannels} ChannelName */
/**
 * @template {ChannelName} Channel
 * @param {import('electron').IpcMain} ipcMain
 * @param {Channel} channel
 * @param {(event: import('electron').IpcMainInvokeEvent) => boolean} owns
 * @param {import('../shared/ipc-contract.js').Handler<Channel>} handler
 */
function handle(ipcMain, channel, owns, handler) {
  ipcMain.handle(channel, async (event, value) => {
    if (!owns(event)) {
      return { error: '操作来源无效。' };
    }
    try {
      return { value: await handler(value) };
    } catch (error) {
      return { error: error.message };
    }
  });
}

/** @param {import('../shared/ipc-contract.js').DesktopIpcHandlers} handlers */
function registerIpc(windows, handlers, ipcMain = require('electron').ipcMain) {
  /**
   * @template {ChannelName} Channel
   * @param {Channel} channel
   * @param {import('../shared/ipc-contract.js').Handler<Channel>} handler
   */
  function dashboard(channel, handler) {
    handle(ipcMain, channel, windows.isDashboardSender, handler);
  }
  dashboard('snapshot', handlers.snapshot);
  dashboard('change', handlers.change);
  dashboard('preview', handlers.preview);
  dashboard('workbench:editor', handlers.workbench);
  dashboard('shortcuts:snapshot', handlers.shortcuts.snapshot);
  dashboard('shortcuts:change', handlers.shortcuts.change);
  dashboard('shortcuts:launch', handlers.shortcuts.launch);
  dashboard('time-zone:current', handlers.timeZone.current);
  dashboard('time-zone:list', handlers.timeZone.list);
  dashboard('time-zone:set', handlers.timeZone.set);
  dashboard('mind-maps:snapshot', handlers.mindMaps.snapshot);
  dashboard('mind-maps:change', handlers.mindMaps.change);
  dashboard('mind-maps:image', handlers.mindMaps.readImage);
  dashboard('newspaper:snapshot', handlers.newspaper.snapshot);
  dashboard('newspaper:refresh', () => handlers.newspaper.refresh(true));
  dashboard('newspaper:open', handlers.newspaper.openStory);
  handle(ipcMain, 'popup-height', windows.isPopupSender, windows.setPopupHeight);
  handle(ipcMain, 'alert-action', windows.isPopupSender, handlers.alertAction);
}

module.exports = { registerIpc, isWindowSender };
