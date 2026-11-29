const path = require('node:path');
const { app, net } = require('electron');
const { prepareModels } = require('./model-download.cjs');

app.setName('Timekeeper Model Setup');
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-http-cache');

const directory = path.resolve(__dirname, '../src/assets/translation-models/opus-mt-en-zh/onnx');
app
  .whenReady()
  .then(() => prepareModels(directory, net.fetch))
  .then(
    () => {
      console.log('离线翻译模型已通过校验。');
      app.exit(0);
    },
    (error) => {
      console.error(error.message);
      app.exit(1);
    },
  );
