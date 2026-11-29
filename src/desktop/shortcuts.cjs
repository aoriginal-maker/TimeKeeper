const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { readJson, writeJson } = require('../storage/json-file.cjs');

const groups = ['quick', 'accelerators', 'agents'];
const extensions = ['exe', 'lnk'];

function validTarget(target) {
  return (
    typeof target === 'string' &&
    path.isAbsolute(target) &&
    extensions.includes(path.extname(target).slice(1).toLowerCase())
  );
}

function validList(list) {
  return (
    Array.isArray(list) &&
    list.every(
      (item) =>
        item && typeof item.id === 'string' && groups.includes(item.group) && validTarget(item.target),
    )
  );
}

function createShortcuts(directory, pick, open) {
  const file = path.join(directory, 'shortcuts.json');
  let warning = '';
  let items = readJson(
    file,
    () => [],
    validList,
    (message) => {
      warning = message;
    },
  );

  /** @returns {import('../shared/ipc-contract.js').ShortcutSnapshot} */
  function snapshot() {
    return {
      items: items.map(({ id, group, target }) => ({ id, group, label: path.parse(target).name })),
      warning,
    };
  }

  /** @param {import('../shared/ipc-contract.js').ShortcutCommand} command */
  async function change(command) {
    if (command?.action === 'add' && groups.includes(command.group)) {
      const { canceled, filePaths } = await pick({
        title: '选择应用程序或 Windows 快捷方式',
        properties: ['openFile'],
        filters: [{ name: '应用程序与快捷方式', extensions }],
      });
      if (canceled) return snapshot();
      const target = filePaths[0];
      if (!validTarget(target)) throw new Error('请选择 .exe 应用程序或 .lnk 快捷方式。');
      const key = path.normalize(target).toLowerCase();
      if (
        !items.some(
          (item) => item.group === command.group && path.normalize(item.target).toLowerCase() === key,
        )
      ) {
        save([...items, { id: randomUUID(), group: command.group, target }]);
      }
    } else if (command?.action === 'remove') {
      const remaining = items.filter(({ id }) => id !== command.id);
      if (remaining.length !== items.length) save(remaining);
    } else {
      throw new Error('快捷入口操作无效。');
    }
    return snapshot();
  }

  function save(next) {
    writeJson(file, next, validList);
    items = next;
    warning = '';
  }

  /** @param {string} id */
  async function launch(id) {
    const item = items.find((item) => item.id === id);
    if (!item) throw new Error('找不到这个快捷入口。');
    if (await open(item.target)) throw new Error('无法打开快捷入口。请检查应用位置，或移除后重新添加。');
  }

  return { snapshot, change, launch };
}

module.exports = { createShortcuts };
