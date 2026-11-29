const { contextBridge, ipcRenderer } = require('electron');

/** @typedef {import('./shared/ipc-contract.js').InvokeChannels} InvokeChannels */
/** @typedef {import('./shared/ipc-contract.js').EventChannels} EventChannels */

/**
 * @template {keyof InvokeChannels} Channel
 * @param {Channel} channel
 * @param {InvokeChannels[Channel]['request']} value
 */
async function invoke(channel, value) {
  /** @type {import('./shared/ipc-contract.js').IpcReply<InvokeChannels[Channel]['reply']>} */
  const result = await ipcRenderer.invoke(channel, value);
  if (result.error) throw new Error(result.error);
  return result.value;
}

/**
 * @template {keyof EventChannels} Channel
 * @param {Channel} channel
 * @param {(value: EventChannels[Channel]) => void} callback
 */
function listen(channel, callback) {
  ipcRenderer.on(channel, (_event, value) => callback(value));
}

/** @satisfies {import('./shared/ipc-contract.js').TimekeeperBridge} */
const bridge = {
  snapshot: () => invoke('snapshot', undefined),
  change: (command) => invoke('change', command),
  preview: () => invoke('preview', undefined),
  shortcuts: {
    snapshot: () => invoke('shortcuts:snapshot', undefined),
    change: (command) => invoke('shortcuts:change', command),
    launch: (id) => invoke('shortcuts:launch', id),
  },
  workbench: (command) => invoke('workbench:editor', command),
  timeZone: {
    current: () => invoke('time-zone:current', undefined),
    list: () => invoke('time-zone:list', undefined),
    set: (id) => invoke('time-zone:set', id),
    onChange: (callback) => listen('time-zone', callback),
  },
  mindMaps: {
    snapshot: (mapId) => invoke('mind-maps:snapshot', { mapId }),
    change: (command) => invoke('mind-maps:change', command),
    image: (mapId, imageId) => invoke('mind-maps:image', { mapId, imageId }),
  },
  newspaper: {
    snapshot: () => invoke('newspaper:snapshot', undefined),
    refresh: () => invoke('newspaper:refresh', undefined),
    open: (url) => invoke('newspaper:open', url),
    onChange: (callback) => listen('newspaper', callback),
  },
  popupHeight: (height) => invoke('popup-height', height),
  alertAction: (command) => invoke('alert-action', command),
  onState: (callback) => listen('state', callback),
  onNavigate: (callback) => listen('navigate', callback),
  onAlerts: (callback) => listen('alerts', callback),
};

contextBridge.exposeInMainWorld('timekeeper', bridge);
