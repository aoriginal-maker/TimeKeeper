const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');

const execute = promisify(execFile);

function windowsTimeZone() {
  const system32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  const tzutil = path.join(system32, 'tzutil.exe');
  const powershell = path.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const run = async (file, args, env) =>
    (
      await execute(file, args, {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 10000,
        env,
      })
    ).stdout.trim();

  return {
    current: () => run(tzutil, ['/g']),
    async choices() {
      const command =
        "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); " +
        'Get-TimeZone -ListAvailable | Select-Object Id, DisplayName | ConvertTo-Json -Compress';
      const json = await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', command]);
      return [JSON.parse(json)].flat().map(({ Id, DisplayName }) => ({ id: Id, name: DisplayName }));
    },
    set: (id) => run(tzutil, ['/s', id]),
    async refreshLocalDates() {
      // The scheduler's Node isolate may cache its default time zone. A fresh ICU instance reads Windows again.
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'TZ'),
      );
      env.ELECTRON_RUN_AS_NODE = '1';
      const zone = await run(
        process.execPath,
        ['-p', 'Intl.DateTimeFormat().resolvedOptions().timeZone'],
        env,
      );
      new Intl.DateTimeFormat('en', { timeZone: zone });
      process.env.TZ = zone;
    },
  };
}

/** @param {{ platform?: ReturnType<typeof windowsTimeZone>, onChange?: (zone: { id: string, name: string }) => void }} [options] */
function createSystemTimeZone({ platform = windowsTimeZone(), onChange = () => {} } = {}) {
  let choices, lastId;
  let queue = Promise.resolve();

  /** @template Value @param {() => Promise<Value>} operation */
  function enqueue(operation) {
    const result = queue.then(operation);
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  async function readChoices() {
    if (choices) return choices;
    try {
      return (choices = await platform.choices());
    } catch {
      throw new Error('无法读取 Windows 时区列表，请重试。');
    }
  }

  async function readCurrent() {
    let id;
    try {
      id = await platform.current();
      if (!id) throw new Error('Empty Windows time zone');
    } catch {
      throw new Error('无法读取当前的 Windows 时区。');
    }

    const changed = lastId !== undefined && lastId !== id;
    if (changed) {
      try {
        await platform.refreshLocalDates();
      } catch {
        throw new Error('Windows 时区已变更。请重启时序以同步提醒时间。');
      }
    }
    lastId = id;
    const zone = choices?.find((item) => item.id === id) ?? { id, name: id };
    if (changed) onChange(zone);
    return zone;
  }

  return {
    current: () =>
      enqueue(async () => {
        // The ID is still available if Windows PowerShell cannot provide localized names.
        try {
          await readChoices();
        } catch {
          /* Fall back to the Windows time zone ID. */
        }
        return readCurrent();
      }),
    list: () => enqueue(async () => ({ choices: await readChoices(), current: await readCurrent() })),
    set: (id) =>
      enqueue(async () => {
        const available = await readChoices();
        if (!available.some((zone) => zone.id === id)) throw new Error('请选择列表中的 Windows 时区。');
        const before = await readCurrent();
        if (id === before.id) return before;
        try {
          await platform.set(id);
        } catch {
          throw new Error('Windows 无法更改时区，请检查更改时区的权限或自动设置时区是否已开启。');
        }
        const after = await readCurrent();
        if (after.id !== id) throw new Error('Windows 当前使用的时区与所选时区不同，请检查自动设置时区。');
        return after;
      }),
  };
}

module.exports = { createSystemTimeZone };
