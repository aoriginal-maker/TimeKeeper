const { app } = require('electron');

const backgroundArgument = '--background';

function createLoginStartup(appId) {
  const options = { path: process.execPath, args: [backgroundArgument], name: appId };

  function isEnabled() {
    if (!app.isPackaged) return false;
    const { openAtLogin, executableWillLaunchAtLogin } = app.getLoginItemSettings(options);
    return openAtLogin && executableWillLaunchAtLogin;
  }

  function setEnabled(enabled) {
    app.setLoginItemSettings({ ...options, openAtLogin: enabled });
    if (isEnabled() !== enabled) throw new Error('Windows 未能更新登录启动项。');
  }

  return { available: app.isPackaged, isEnabled, setEnabled };
}

module.exports = { backgroundArgument, createLoginStartup };
