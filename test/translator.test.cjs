const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createNewsTranslator } = require('../src/news/news-translator.cjs');

test('translation batches share one worker and a failed worker is restarted', async (t) => {
  const workers = [];
  const translator = createNewsTranslator('models', () => {
    const worker = new EventEmitter();
    workers.push(worker);
    worker.kill = () => {};
    worker.postMessage = ({ texts }) =>
      queueMicrotask(() => {
        if (texts[0] === 'fail') worker.emit('exit', 1);
        else
          worker.emit(
            'message',
            texts.map((text) => `中文 ${text}`),
          );
      });
    queueMicrotask(() => worker.emit('spawn'));
    return worker;
  });
  t.after(translator.close);
  const results = await Promise.all([translator.translate(['one']), translator.translate(['two'])]);
  assert.deepEqual(results, [['中文 one'], ['中文 two']]);
  assert.equal(workers.length, 1);
  await assert.rejects(translator.translate(['fail']), /提前结束/);
  assert.deepEqual(await translator.translate(['three']), ['中文 three']);
  assert.equal(workers.length, 2);
});
