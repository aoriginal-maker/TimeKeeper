const { app, Menu, Tray, dialog, nativeImage, net, shell } = require('electron');
const path = require('node:path');
const { createScheduleService } = require('./application/schedule-service.cjs');
const { createScheduleRepository } = require('./storage/schedule-repository.cjs');
const { createMindMapService } = require('./application/mind-map-service.cjs');
const { createMindMapRepository } = require('./storage/mind-map-repository.cjs');
const { createNewspaperService } = require('./application/newspaper-service.cjs');
const { createNewsTranslator } = require('./news/news-translator.cjs');
const { createWindows } = require('./desktop/windows.cjs');
const { createDesktopSession } = require('./desktop/session.cjs');
const { backgroundArgument, createLoginStartup } = require('./desktop/login-startup.cjs');
const { registerIpc } = require('./desktop/ipc.cjs');
const { createShortcuts } = require('./desktop/shortcuts.cjs');
const { createWorkbench } = require('./desktop/workbench.cjs');
const { createSystemTimeZone } = require('./desktop/system-time-zone.cjs');

const appId = 'Timekeeper.OpenSource';
const icon = path.join(
  app.isPackaged ? process.resourcesPath : path.join(__dirname, 'assets'),
  'timekeeper.ico',
);
let openOnReady = !process.argv.includes(backgroundArgument);
let showDashboard;

app.setName('时序');
app.setAppUserModelId(appId);
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath(
    'userData',
    path.join(app.getPath('appData'), app.isPackaged ? 'Timekeeper-OpenSource' : 'Timekeeper-OpenSource-dev'),
  );
}

function start() {
  const repository = createScheduleRepository(app.getPath('userData'));
  const service = createScheduleService({ repository, startup: createLoginStartup(appId) });
  const mindMaps = createMindMapService(createMindMapRepository(app.getPath('userData')));
  const timeZone = createSystemTimeZone({
    onChange(zone) {
      tick();
      windows.sendTimeZone(zone);
    },
  });
  service.initialize();

  function checkTimeZone() {
    timeZone.current().catch((error) => console.error(error.message));
  }

  const session = createDesktopSession(() => {
    checkTimeZone();
    tick();
    windows.placePopup();
  });
  const windows = createWindows(
    session.isSuspended,
    icon,
    checkTimeZone,
    () => service.snapshot().settings.theme,
  );
  const translator = createNewsTranslator(
    path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, 'assets'), 'translation-models'),
  );
  const newspaper = createNewspaperService({
    directory: app.getPath('userData'),
    request: net.fetch,
    openExternal: (url) => shell.openExternal(url),
    translate: translator.translate,
    onChange: windows.sendNewspaper,
  });
  const refreshNewspaper = () =>
    newspaper.refresh().catch((error) => console.error('日报更新失败', error.message));

  function publish() {
    windows.sendSnapshot(service.snapshot());
    windows.updatePopup(service.alerts());
  }

  function checkSchedule(operation) {
    const dailyAllowed = session.dailyCheck();
    const result = operation(dailyAllowed);
    if (dailyAllowed) session.dailyChecked();
    return result;
  }

  function tick() {
    try {
      if (checkSchedule(service.tick)) publish();
    } catch (error) {
      if (service.reportProblem(error)) windows.sendSnapshot(service.snapshot());
    }
  }

  const pickFile = (options) => dialog.showOpenDialog(windows.dashboard(), options);
  registerIpc(windows, {
    snapshot: service.snapshot,
    mindMaps,
    newspaper,
    timeZone,
    shortcuts: createShortcuts(app.getPath('userData'), pickFile, (file) => shell.openPath(file)),
    workbench: createWorkbench(pickFile),
    change(command) {
      checkSchedule((dailyAllowed) => service.change(command, dailyAllowed));
      publish();
    },
    preview() {
      service.previewReminder();
      windows.updatePopup(service.alerts());
    },
    alertAction(command) {
      const result = service.actOnAlert(command);
      if (!result) return;
      if (result.route) windows.showDashboard(result.route);
      publish();
    },
  });

  Menu.setApplicationMenu(null);
  const tray = new Tray(icon);
  tray.setToolTip('时序');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开时序', click: () => windows.showDashboard() },
      { label: '退出时序', click: () => app.quit() },
    ]),
  );
  tray.on('double-click', () => windows.showDashboard());

  const timer = setInterval(tick, 1000);
  const newsTimer = setInterval(refreshNewspaper, 60000);
  app.once('before-quit', () => {
    windows.prepareToQuit();
    translator.close();
    clearInterval(timer);
    clearInterval(newsTimer);
    tray.destroy();
  });
  showDashboard = windows.showDashboard;
  if (openOnReady) showDashboard();
  checkTimeZone();
  tick();
  windows.updatePopup(service.alerts());
  refreshNewspaper();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_event, argv) => {
    if (argv.includes(backgroundArgument)) return;
    openOnReady = true;
    showDashboard?.();
  });
  app.on('window-all-closed', () => {});
  app
    .whenReady()
    .then(start)
    .catch(async (error) => {
      console.error(error);
      const title = '无法启动时序';
      try {
        const warningIcon = nativeImage.createFromPath(
          path.join(__dirname, 'ui', 'shared', 'warning-icon.png'),
        );
        if (warningIcon.isEmpty()) throw new Error('无法读取警告图标');
        await dialog.showMessageBox({
          title,
          message: title,
          detail: error.message,
          buttons: ['确定'],
          icon: warningIcon.resize({ width: 32 }),
        });
      } catch {
        dialog.showErrorBox(title, error.message);
      } finally {
        app.quit();
      }
    });
}
