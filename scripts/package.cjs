const fs = require('node:fs');
const path = require('node:path');
const { version: electronVersion } = require('electron/package.json');
const checksums = require('electron/checksums.json');

const root = path.join(__dirname, '..');
const icon = path.join(root, 'src', 'assets', 'timekeeper.ico');
const releaseName = 'Timekeeper-win32-x64';
const dist = path.join(root, 'dist');
const backups = path.join(root, 'release-backup');
const model = 'resources/translation-models/opus-mt-en-zh';
const requiredFiles = [
  'Timekeeper.exe',
  'resources/app.asar',
  'resources/timekeeper.ico',
  `${model}/config.json`,
  `${model}/tokenizer.json`,
  `${model}/onnx/encoder_model_quantized.onnx`,
  `${model}/onnx/decoder_model_merged_quantized.onnx`,
];

function complete(directory) {
  return requiredFiles.every((file) => {
    const stat = fs.statSync(path.join(directory, file), { throwIfNoEntry: false });
    return stat?.isFile() && stat.size > 0;
  });
}

function publish(build, output, backup, staging) {
  if (!complete(build)) throw new Error(`新包缺少必要文件：${build}`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const lock = path.join(path.dirname(backup), '.publishing');
  fs.mkdirSync(lock);
  const olderBackup = path.join(staging, 'older-backup');
  const incompleteOutput = path.join(staging, 'incomplete-output');
  let previousOutput;
  let movedBackup = false;
  try {
    if (fs.existsSync(output)) {
      const destination = complete(output) ? backup : incompleteOutput;
      if (destination === backup && fs.existsSync(backup)) {
        fs.renameSync(backup, olderBackup);
        movedBackup = true;
      }
      fs.renameSync(output, destination);
      previousOutput = destination;
    }
    fs.renameSync(build, output);
  } catch (error) {
    try {
      if (previousOutput) fs.renameSync(previousOutput, output);
      if (movedBackup) fs.renameSync(olderBackup, backup);
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        `替换和回退均失败。可从 ${backup} 或 ${staging} 恢复。`,
      );
    }
    throw error;
  } finally {
    fs.rmdirSync(lock);
  }
}

async function packageWindows(output = path.join(dist, releaseName)) {
  if (path.dirname(path.resolve(output)) !== dist) throw new Error('打包目标必须是 dist 的直接子目录。');
  const { packager } = await import('@electron/packager');
  fs.mkdirSync(backups, { recursive: true });
  const staging = fs.mkdtempSync(path.join(backups, '.build-'));
  let keepStaging = false;
  try {
    const [build] = await packager({
      dir: root,
      name: 'Timekeeper',
      platform: 'win32',
      arch: 'x64',
      electronVersion,
      icon,
      extraResource: [icon, path.join(root, 'src', 'assets', 'translation-models')],
      out: staging,
      asar: { unpack: '**/*.{node,dll}' },
      ignore: [
        /^\/(dist|release-backup|scripts|test|test-types|e2e|test-results|playwright-report|coverage|\.github)(\/|$)/,
        /^\/build\/(?!ui(?:\/|$))/,
        /^\/src\/assets\/(?:timekeeper\.ico$|translation-models(?:\/|$))/,
      ],
      download: { checksums },
    });
    fs.copyFileSync(path.join(root, 'LICENSE'), path.join(build, 'LICENSE-Timekeeper.txt'));
    publish(build, output, path.join(backups, path.basename(output)), staging);
    console.log(output);
  } catch (error) {
    keepStaging = error instanceof AggregateError;
    throw error;
  } finally {
    if (!keepStaging && path.dirname(staging) === backups) {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  }
}

if (require.main === module) {
  packageWindows().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { packageWindows, publish };
