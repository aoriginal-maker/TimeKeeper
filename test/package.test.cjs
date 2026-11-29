const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { publish } = require('../scripts/package.cjs');

function releases(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'timekeeper-publish-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const output = path.join(root, 'dist', 'Timekeeper');
  const backup = path.join(root, 'release-backup', 'Timekeeper');
  const staging = path.join(root, 'release-backup', '.build');
  const build = path.join(staging, 'Timekeeper');
  const model = 'resources/translation-models/opus-mt-en-zh';

  function write(directory, version) {
    for (const file of [
      'Timekeeper.exe',
      'resources/app.asar',
      'resources/timekeeper.ico',
      `${model}/config.json`,
      `${model}/tokenizer.json`,
      `${model}/onnx/encoder_model_quantized.onnx`,
      `${model}/onnx/decoder_model_merged_quantized.onnx`,
    ]) {
      const target = path.join(directory, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, version);
    }
  }

  write(output, 'current');
  write(backup, 'previous');
  write(build, 'new');
  const read = (directory) => fs.readFileSync(path.join(directory, 'Timekeeper.exe'), 'utf8');
  return { output, backup, build, staging, read };
}

test('publishing keeps the prior complete build outside dist', (t) => {
  const { output, backup, build, staging, read } = releases(t);
  publish(build, output, backup, staging);
  assert.equal(read(output), 'new');
  assert.equal(read(backup), 'current');
});

test('an incomplete package leaves the current build and backup untouched', (t) => {
  const { output, backup, build, staging, read } = releases(t);
  fs.unlinkSync(path.join(build, 'resources', 'app.asar'));
  assert.throws(() => publish(build, output, backup, staging), /新包缺少必要文件/);
  assert.equal(read(output), 'current');
  assert.equal(read(backup), 'previous');
});

test('a failed final rename restores the current build and existing backup', (t) => {
  const { output, backup, build, staging, read } = releases(t);
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (from === build && to === output) throw new Error('simulated rename failure');
    return rename(from, to);
  });
  assert.throws(() => publish(build, output, backup, staging), /simulated rename failure/);
  assert.equal(read(output), 'current');
  assert.equal(read(backup), 'previous');
  assert.equal(read(build), 'new');
});
