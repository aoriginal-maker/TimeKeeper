const fs = require('node:fs');
const files = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const revision = '046f55aec303cdee3e0318604406d4df20f1e8ea';
const downloadRoot = `https://huggingface.co/Xenova/opus-mt-en-zh/resolve/${revision}/onnx/`;
const modelFiles = [
  {
    name: 'encoder_model_quantized.onnx',
    size: 52899742,
    sha256: 'd3b7912bf6a9bd27e4c074c2df91d4ff3d5b4bc5f7f6c8d7cc9c805c98fbafee',
  },
  {
    name: 'decoder_model_merged_quantized.onnx',
    size: 60212804,
    sha256: '023be4f841f4c47cd65fffcbaa81c0d99d7f7e0138f7ba0e03fa220a4e688aff',
  },
];

async function verified(file, model) {
  let stat;
  try {
    stat = await files.stat(file);
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
  if (!stat.isFile() || stat.size !== model.size) return false;
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex') === model.sha256;
}

async function prepareModel(directory, model, request) {
  const file = path.join(directory, model.name);
  if (await verified(file, model)) return;
  const pending = `${file}.${randomUUID()}.tmp`;
  try {
    const response = await request(downloadRoot + model.name, { signal: AbortSignal.timeout(300000) });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(pending, { flags: 'wx' }));
    if (!(await verified(pending, model))) throw new Error('文件大小或 SHA-256 校验失败');
    await files.rename(pending, file);
  } catch (error) {
    throw new Error(`${model.name}：${error.message}`, { cause: error });
  } finally {
    await files.rm(pending, { force: true });
  }
}

async function prepareModels(directory, request) {
  await files.mkdir(directory, { recursive: true });
  for (const model of modelFiles) await prepareModel(directory, model, request);
}

module.exports = { prepareModel, prepareModels };
