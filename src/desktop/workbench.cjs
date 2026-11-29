const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { iarExtensions, prepareIar, prepareVsCode } = require('./workbench-project.cjs');

const editors = {
  vscode: {
    label: 'VS Code',
    binary: 'Code.exe',
    lookup: `foreach ($key in @('HKCU:', 'HKLM:')) {
      $entry = Get-Item "$key\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\Code.exe" -ErrorAction SilentlyContinue
      if ($entry) { $entry.GetValue(''); break }
    }`,
  },
  iar: {
    label: 'IAR',
    binary: 'IarIdePm.exe',
    lookup: `Get-StartApps | Where-Object { $_.Name -like 'IAR EW for Arm*' -and $_.AppID -like '*\\IarIdePm.exe' } | Select-Object -First 1 -ExpandProperty AppID`,
  },
};

async function locate(editor, pick) {
  const ps = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32/WindowsPowerShell/v1.0/powershell.exe',
  );
  const { stdout } = await promisify(execFile)(
    ps,
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)\n' + editor.lookup,
    ],
    { windowsHide: true, timeout: 15000 },
  ).catch(() => ({ stdout: '' }));
  const installed = stdout.trim();
  if (
    path.isAbsolute(installed) &&
    path.basename(installed).toLowerCase() === editor.binary.toLowerCase() &&
    (await fs.stat(installed).catch(() => null))?.isFile()
  )
    return installed;
  const { filePaths, canceled } = await pick({
    title: '请选择 ' + editor.label + ' 的 ' + editor.binary,
    filters: [{ name: editor.binary, extensions: ['exe'] }],
    properties: ['openFile'],
  });
  if (canceled) return null;
  if (path.basename(filePaths[0]).toLowerCase() !== editor.binary.toLowerCase())
    throw new Error('请选择 ' + editor.binary + '。');
  return filePaths[0];
}

function openEditor(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve(undefined);
    });
  });
}

function createWorkbench(pick, resolveEditor = locate, launch = openEditor) {
  async function chooseExisting(directory, label, extensions) {
    const result = await pick({
      title: '选择要打开的已有 ' + label,
      defaultPath: directory,
      properties: ['openFile'],
      filters: [{ name: label, extensions }],
    });
    if (result.canceled || !result.filePaths.length) return null;
    const selected = result.filePaths[0];
    if (!extensions.includes(path.extname(selected).slice(1).toLowerCase()))
      throw new Error('请选择已有 ' + label + ' 文件。');
    return selected;
  }

  return async ({ editor: id, action }) => {
    if (!Object.hasOwn(editors, id) || !['open', 'import'].includes(action))
      throw new Error('未知的工作台操作。');
    const editor = editors[id];
    let files = [];
    if (action === 'import') {
      const result = await pick({
        title: '选择要导入 ' + editor.label + ' 的文件（可多选）',
        properties: ['openFile', 'multiSelections'],
        filters:
          id === 'iar'
            ? [{ name: 'IAR 源文件或工程', extensions: [...iarExtensions, 'ewp', 'eww'] }]
            : [{ name: '代码文件或工作区', extensions: ['*'] }],
      });
      if (result.canceled || !result.filePaths.length) return null;
      files = result.filePaths;
    }
    const exe = await resolveEditor(editor, pick);
    if (!exe) return null;
    let args = [];
    if (files.length) {
      args =
        id === 'iar'
          ? await prepareIar(files, exe, (directory) =>
              chooseExisting(directory, 'IAR 工程或工作区', ['eww', 'ewp']),
            )
          : await prepareVsCode(files, (directory) =>
              chooseExisting(directory, 'VS Code 工作区', ['code-workspace']),
            );
      if (!args.length) return null;
    }
    await launch(exe, args);
    return files.length ? args[0] : null;
  };
}

module.exports = { createWorkbench, locate, editors };
