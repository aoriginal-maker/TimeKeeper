const path = require('node:path');

function createNewsTranslator(models, fork = require('electron').utilityProcess.fork) {
  let worker, active;
  let ready = false,
    closed = false;
  let queue = Promise.resolve();

  function finish(error, result) {
    if (!active) return;
    const { timer, reject, resolve } = active;
    active = null;
    clearTimeout(timer);
    if (error) reject(error);
    else resolve(result);
  }

  function stop(error) {
    const instance = worker;
    worker = null;
    ready = false;
    instance?.kill();
    finish(error);
  }

  function send() {
    try {
      worker.postMessage({ models, texts: active.texts });
    } catch (error) {
      stop(error);
    }
  }

  function start() {
    const instance = fork(path.join(__dirname, 'translation-worker.cjs'), [], {
      serviceName: 'Timekeeper Newspaper Translation',
    });
    worker = instance;
    instance.once('spawn', () => {
      if (worker !== instance) return;
      ready = true;
      if (active) send();
    });
    instance.on('message', (result) => {
      if (worker !== instance) return;
      if (Array.isArray(result)) finish(null, result);
      else stop(new Error(result?.error || '日报翻译进程返回了无效结果。'));
    });
    instance.once('error', () => {
      if (worker === instance) stop(new Error('日报翻译进程发生错误。'));
    });
    instance.once('exit', () => {
      if (worker === instance) stop(new Error('日报翻译进程提前结束。'));
    });
  }

  function translate(texts) {
    const result = queue.then(
      () =>
        new Promise((resolve, reject) => {
          if (closed) {
            reject(new Error('日报翻译进程已关闭。'));
            return;
          }
          if (!worker) start();
          const timer = setTimeout(() => stop(new Error('日报翻译超时。')), 120000);
          active = { texts, resolve, reject, timer };
          if (ready) send();
        }),
    );
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  return {
    translate,
    close() {
      closed = true;
      stop(new Error('日报翻译进程已关闭。'));
    },
  };
}

module.exports = { createNewsTranslator };
