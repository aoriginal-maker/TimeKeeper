const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createShortcuts } = require('../src/desktop/shortcuts.cjs');

test('shortcuts start empty and persist only files chosen through the native picker', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timekeeper-shortcuts-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let target = path.join(dir, 'My & App.lnk');
  const opened = [];
  const pick = async () => ({ canceled: false, filePaths: [target] });
  const open = async (file) => {
    opened.push(file);
    return '';
  };
  const shortcuts = createShortcuts(dir, pick, open);
  assert.deepEqual(shortcuts.snapshot().items, []);
  const command = { action: 'add', group: 'agents' };
  const {
    items: [entry],
  } = await shortcuts.change(command);
  assert.deepEqual(entry, { id: entry.id, label: 'My & App', group: 'agents' });
  assert.deepEqual((await shortcuts.change(command)).items, [entry]);
  await assert.rejects(shortcuts.launch(target), /找不到/);
  const reopened = createShortcuts(dir, pick, open);
  await reopened.launch(entry.id);
  assert.deepEqual(opened, [target]);
  target = path.join(dir, 'config.json');
  await assert.rejects(reopened.change(command), /请选择/);
  assert.deepEqual((await reopened.change({ action: 'remove', id: entry.id })).items, []);
});
