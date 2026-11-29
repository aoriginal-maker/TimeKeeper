const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function parse(source, isValid) {
  const state = JSON.parse(source);
  if (!isValid(state)) throw new Error('数据结构无效');
  return state;
}

function readVersion(file, isValid) {
  try {
    return { value: parse(fs.readFileSync(file, 'utf8'), isValid) };
  } catch (error) {
    return {
      missing: error.code === 'ENOENT',
      error: new Error(`${file}：${error.message}`, { cause: error }),
    };
  }
}

function readJson(file, initialState, isValid, onRecovery) {
  const primary = readVersion(file, isValid);
  if (!primary.error) return primary.value;
  const backup = readVersion(file + '.bak', isValid);
  if (!backup.error) {
    onRecovery?.(`已从备份恢复数据（${file}.bak）。`, true);
    return backup.value;
  }
  if (primary.missing && backup.missing) return initialState();
  const error = primary.missing ? backup.error : primary.error;
  if (!onRecovery) throw error;
  onRecovery(`无法读取数据，暂时使用空清单。原文件仍保留（${error.message}）。`, false);
  return initialState();
}

function atomicWrite(file, source) {
  const pending = file + '.tmp';
  fs.writeFileSync(pending, source, { encoding: 'utf8', flush: true });
  fs.renameSync(pending, file);
}

/** @param {(state: unknown) => boolean} [isValid] */
function writeJson(file, state, isValid = () => true) {
  if (!isValid(state)) throw new Error(`${file}：待保存的数据结构无效`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let previous;
  try {
    previous = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (previous !== undefined) {
    let valid = true;
    try {
      parse(previous, isValid);
    } catch {
      valid = false;
    }
    if (valid) atomicWrite(file + '.bak', previous);
    else atomicWrite(`${file}.corrupt-${randomUUID()}`, previous);
  }
  atomicWrite(file, JSON.stringify(state, null, 2));
}

module.exports = { readJson, writeJson };
