const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { load } = require('cheerio');
const { configuredVsCode, configuredIar, ext } = require('./workbench-existing.cjs');

const iarExtensions = ['c', 'cc', 'cpp', 'cxx', 'h', 'hh', 'hpp', 'hxx', 's', 'asm'];
const xml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

async function keepJson(file, data) {
  try {
    await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

async function prepareVsCode(files, chooseWorkspace) {
  if (files.some((file) => ext(file) === 'code-workspace')) {
    if (files.length !== 1) throw new Error('请单独选择一个 VS Code 工作区，或只选择源文件。');
    return files;
  }
  const configured = await configuredVsCode(files, chooseWorkspace);
  if (configured) return configured;
  const directory = path.dirname(files[0]);
  const config = path.join(directory, '.vscode');
  try {
    await fs.mkdir(config);
  } catch (error) {
    if (error.code === 'EEXIST') return [directory, ...files];
    throw error;
  }
  const settings = { 'files.encoding': 'utf8', 'editor.detectIndentation': true };
  await keepJson(path.join(config, 'settings.json'), settings);
  if (files.some((file) => iarExtensions.includes(ext(file)))) {
    await keepJson(path.join(config, 'c_cpp_properties.json'), {
      version: 4,
      configurations: [{ name: 'Windows', includePath: ['${workspaceFolder}/**'] }],
    });
    await keepJson(path.join(config, 'extensions.json'), { recommendations: ['ms-vscode.cpptools'] });
  }
  return [directory, ...files];
}

async function prepareIar(files, executable, chooseProject) {
  if (files.some((file) => ['ewp', 'eww'].includes(ext(file)))) {
    if (files.length !== 1) throw new Error('请单独选择一个已有 IAR 工程，或只选择要组成新工程的源文件。');
    return files;
  }
  if (files.some((file) => !iarExtensions.includes(ext(file)))) {
    throw new Error('请选择 IAR 支持的 C、C++、汇编或头文件。');
  }
  const configured = await configuredIar(files, chooseProject);
  if (configured) return configured;
  const directory = path.dirname(files[0]);
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(files.map((f) => path.relative(directory, f)).sort()))
    .digest('hex')
    .slice(0, 12);
  const projectDir = path.join(directory, 'Timekeeper-IAR-' + fingerprint);
  const workspace = path.join(projectDir, 'Project.eww');
  const projectName = 'Project.ewp';
  // Reopening the same selection preserves device settings edited in the IDE.
  if (
    (await fs.stat(workspace).catch(() => null))?.isFile() &&
    (await fs.stat(path.join(projectDir, projectName)).catch(() => null))?.isFile()
  )
    return [workspace];
  const language = files.some((file) => ['cc', 'cpp', 'cxx'].includes(ext(file))) ? 'C++' : 'C';
  const template = path.resolve(
    path.dirname(executable),
    '../../arm/config/template/project',
    language,
    'main/templproj.ewp',
  );
  const source = await fs.readFile(template, 'utf8').catch(() => {
    throw new Error('未找到 IAR for Arm 的官方工程模板。请检查安装，或直接选择已有 .eww / .ewp 工程。');
  });
  const $ = load(source, { xmlMode: true });
  const root = $('project');
  if (!root.children('configuration').length) throw new Error('IAR 工程模板缺少构建配置。');
  root.children('file, group').remove();
  const relative = (file) => '$PROJ_DIR$\\' + path.relative(projectDir, file);
  for (const file of files) root.append('<file><name>' + xml(relative(file)) + '</name></file>');
  const includeDirs = [...new Set(files.map((file) => relative(path.dirname(file))))];
  root
    .find('option')
    .filter((_, el) => $(el).children('name').text() === 'CCIncludePath2')
    .each((_, el) => {
      for (const dir of includeDirs) $(el).append('<state>' + xml(dir) + '</state>');
    });
  const staging = await fs.mkdtemp(path.join(directory, '.timekeeper-import-'));
  try {
    await fs.writeFile(path.join(staging, projectName), $.xml());
    await fs.writeFile(
      path.join(staging, 'Project.eww'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<workspace><project><path>$WS_DIR$\\Project.ewp</path></project><batchBuild/></workspace>\n',
    );
    await fs.rename(staging, projectDir);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
  return [workspace];
}

module.exports = { iarExtensions, prepareVsCode, prepareIar };
