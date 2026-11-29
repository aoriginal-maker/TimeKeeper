const { powerMonitor } = require('electron');

function createDesktopSession(onReturn) {
  let locked = false;
  let suspended = false;
  let briefRequested = true;

  function dailyCheck() {
    if (suspended) return null;
    if (locked) return false;
    const idle = powerMonitor.getSystemIdleState(90);
    return idle !== 'locked' && (briefRequested || idle === 'active');
  }

  function returnToDesktop() {
    briefRequested = true;
    onReturn();
  }

  powerMonitor.on('lock-screen', () => {
    locked = true;
  });
  powerMonitor.on('unlock-screen', () => {
    locked = false;
    returnToDesktop();
  });
  powerMonitor.on('suspend', () => {
    suspended = true;
  });
  powerMonitor.on('resume', () => {
    suspended = false;
    returnToDesktop();
  });

  return {
    dailyCheck,
    isSuspended: () => suspended,
    dailyChecked: () => {
      briefRequested = false;
    },
  };
}

module.exports = { createDesktopSession };
