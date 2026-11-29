const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { load } = require('cheerio');
const { createWorkbench } = require('../src/desktop/workbench.cjs');
const { prepareIar, prepareVsCode } = require('../src/desktop/workbench-project.cjs');

async function temp(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'workbench-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('VS Code import opens the selected files and preserves existing JSONC settings', async (t) => {
  const dir = await temp(t);
  const files = ['a b.c', '接口.h'].map((name) => path.join(dir, name));
  const calls = [];
  const importFiles = createWorkbench(
    async () => ({ filePaths: files }),
    async () => 'Code.exe',
    async (...args) => calls.push(args),
  );
  assert.equal(await importFiles({ editor: 'vscode', action: 'import' }), dir);
  assert.deepEqual(calls, [['Code.exe', [dir, ...files]]]);
  const config = path.join(dir, '.vscode');
  assert.equal(JSON.parse(await fs.readFile(path.join(config, 'c_cpp_properties.json'), 'utf8')).version, 4);
  const settings = path.join(config, 'settings.json');
  await fs.writeFile(settings, '// My settings\n{}');
  await prepareVsCode(files);
  assert.equal(await fs.readFile(settings, 'utf8'), '// My settings\n{}');
});

test('VS Code reuses a parent .vscode or a workspace without creating extra configuration', async (t) => {
  const dir = await temp(t);
  const config = path.join(dir, '.vscode');
  const source = path.join(dir, 'src', 'main.c');
  await fs.mkdir(config);
  await fs.mkdir(path.dirname(source));
  await fs.writeFile(path.join(config, 'launch.json'), '{}');
  assert.deepEqual(await prepareVsCode([source]), [dir, source]);
  assert.deepEqual(await fs.readdir(config), ['launch.json']);
  assert.deepEqual(await fs.readdir(path.dirname(source)), []);

  const other = path.join(dir, 'workspace');
  await fs.mkdir(other);
  const workspace = path.join(other, 'firmware.code-workspace');
  const file = path.join(other, 'main.c');
  await fs.writeFile(workspace, '{"folders":[{"path":"."}]}');
  assert.deepEqual(await prepareVsCode([file]), [workspace, file]);
  assert.deepEqual(await fs.readdir(other), ['firmware.code-workspace']);
});

test('IAR imports references into the installed template and reuses edited projects', async (t) => {
  const dir = await temp(t);
  const template = path.join(dir, 'arm/config/template/project/C++/main');
  await fs.mkdir(template, { recursive: true });
  await fs.writeFile(
    path.join(template, 'templproj.ewp'),
    '<project><configuration><option><name>CCIncludePath2</name></option></configuration><file><name>main.cpp</name></file></project>',
  );
  const files = ['a & b.cpp', '接口.h'].map((name) => path.join(dir, name));
  const exe = path.join(dir, 'common/bin/IarIdePm.exe');
  const [ws] = await prepareIar(files, exe);
  const project = path.join(path.dirname(ws), 'Project.ewp');
  const $ = load(await fs.readFile(project, 'utf8'), { xmlMode: true });
  assert.deepEqual(
    $('file > name')
      .map((_, el) => $(el).text())
      .get(),
    files.map((f) => '$PROJ_DIR$\\' + path.relative(path.dirname(ws), f)),
  );
  assert.match(await fs.readFile(ws, 'utf8'), /Project\.ewp/);
  await fs.appendFile(project, '<!-- customized -->');
  assert.deepEqual(await prepareIar(files.reverse(), exe), [ws]);
  assert.match(await fs.readFile(project, 'utf8'), /customized/);
  assert.deepEqual(await prepareIar([ws], exe), [ws]);
  await assert.rejects(prepareIar([ws, files[0]], exe), /单独/);
  await assert.rejects(prepareIar(['a.py'], exe), /C、C/);
});

test('IAR opens the existing workspace that contains both core projects', async (t) => {
  const dir = await temp(t);
  const iar = path.join(dir, 'project', 'iar');
  const config = path.join(iar, 'project_config');
  const src = path.join(dir, 'src');
  const workspaces = [];
  const files = [];
  await fs.mkdir(config, { recursive: true });
  await fs.mkdir(src);
  for (const name of ['core0', 'core1']) {
    const file = path.join(src, name + '.c');
    const workspace = path.join(config, name + '.eww');
    await fs.writeFile(file, '');
    await fs.writeFile(
      path.join(config, name + '.ewp'),
      '<project><group><file><name>$PROJ_DIR$\\..\\..\\..\\src\\' +
        name +
        '.c</name></file></group></project>',
    );
    await fs.writeFile(
      workspace,
      '<workspace><project><path>$WS_DIR$\\' + name + '.ewp</path></project></workspace>',
    );
    workspaces.push('<project><path>$WS_DIR$\\project_config\\' + name + '.ewp</path></project>');
    files.push(file);
  }
  const combined = path.join(iar, 'firmware.eww');
  await fs.writeFile(combined, '<workspace>' + workspaces.join('') + '</workspace>');
  const open = createWorkbench(
    async () => ({ filePaths: files }),
    async () => 'IarIdePm.exe',
    async (exe, args) => assert.deepEqual([exe, args], ['IarIdePm.exe', [combined]]),
  );
  assert.equal(await open({ editor: 'iar', action: 'import' }), combined);
  assert.deepEqual(await fs.readdir(src), ['core0.c', 'core1.c']);
});

test('IAR asks which existing project to open when it cannot associate the selection', async (t) => {
  const dir = await temp(t);
  const project = path.join(dir, 'board.ewp');
  const source = path.join(dir, 'driver.h');
  await fs.writeFile(project, '<project/>');
  await fs.writeFile(source, '');
  let cancelChoice = true;
  let opened;
  const open = createWorkbench(
    async ({ properties, defaultPath }) => {
      if (properties.includes('multiSelections')) return { filePaths: [source] };
      assert.equal(defaultPath, dir);
      return cancelChoice ? { canceled: true } : { filePaths: [project] };
    },
    async () => 'IarIdePm.exe',
    async (_exe, args) => {
      opened = args;
    },
  );
  assert.equal(await open({ editor: 'iar', action: 'import' }), null);
  assert.equal(opened, undefined);
  cancelChoice = false;
  assert.equal(await open({ editor: 'iar', action: 'import' }), project);
  assert.deepEqual(opened, [project]);
  assert.deepEqual(await fs.readdir(dir), ['board.ewp', 'driver.h']);
});

test('cancelled and invalid workbench commands never prepare files or launch programs', async () => {
  const cmd = createWorkbench(
    async () => ({ canceled: true }),
    async () => assert.fail(),
    async () => assert.fail(),
  );
  assert.equal(await cmd({ editor: 'iar', action: 'import' }), null);
  await assert.rejects(cmd({ editor: 'other', action: 'import' }));
  await assert.rejects(cmd({ editor: 'iar', action: 'other' }));
});
