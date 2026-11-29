const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { prepareModel } = require('../scripts/model-download.cjs');

test('model cache accepts the verified download and rejects a mismatched replacement', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'timekeeper-weight-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }));
  const name = 'model.onnx';
  const data = Buffer.from('model');
  const model = { name, size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
  const target = path.join(dir, name);
  await fs.writeFile(target, 'stale');
  await assert.rejects(
    prepareModel(dir, model, async () => new Response('wrong')),
    /SHA-256/,
  );
  assert.equal(await fs.readFile(target, 'utf8'), 'stale');
  assert.deepEqual(await fs.readdir(dir), [name]);

  await prepareModel(dir, model, async () => new Response(data));
  assert.deepEqual(await fs.readFile(target), data);
  await prepareModel(dir, model, async () => {
    throw new Error('verified cache should skip download');
  });
});
