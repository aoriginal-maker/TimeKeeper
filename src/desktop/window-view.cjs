const { readFileSync } = require('node:fs');
const path = require('node:path');

const ui = path.join(__dirname, '..', 'ui');
const colors = readFileSync(path.join(ui, 'theme.css'), 'utf8');
const surfaceColors = Object.fromEntries(
  ['paper', 'board'].map((token) => [
    token,
    Array.from(
      colors.matchAll(new RegExp(`^\\s*--${token}:\\s*(#[\\da-f]{6});`, 'gmi')),
      (match) => match[1],
    ),
  ]),
);
const backgroundFor = (surface, theme) => surfaceColors[surface][theme === 'dark' ? 1 : 0];

function createAppWindow(BrowserWindow, options, rendererOptions, theme, surface) {
  const window = new BrowserWindow({
    show: false,
    backgroundColor: backgroundFor(surface, theme),
    autoHideMenuBar: true,
    ...options,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      ...rendererOptions,
    },
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return window;
}

const loadView = (window, file, theme) => window.loadFile(path.join(ui, file), { query: { theme } });

module.exports = { backgroundFor, createAppWindow, loadView };
