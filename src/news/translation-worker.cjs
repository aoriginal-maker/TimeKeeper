const { protectNames } = require('./translation-terms.cjs');

async function loadModel(models) {
  const { env, pipeline } = await import('@huggingface/transformers');
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = models;
  return pipeline('translation', 'opus-mt-en-zh', {
    device: 'cpu',
    dtype: 'q8',
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  });
}

let model;
async function translate({ models, texts }) {
  model ??= loadModel(models);
  const run = await model;
  const result = [];
  for (const text of texts) {
    const { masked, restore } = protectNames(text);
    const options = { max_new_tokens: 160, num_beams: 3 };
    const [maskedOutput] = await run('>>cmn_Hans<< ' + masked, options);
    let output = restore(maskedOutput.translation_text);
    if (output === null) {
      const [unmaskedOutput] = await run('>>cmn_Hans<< ' + text, options);
      output = unmaskedOutput.translation_text;
    }
    result.push(output.trim());
  }
  process.parentPort.postMessage(result);
}

process.parentPort.on('message', ({ data }) => {
  translate(data).catch((error) => process.parentPort.postMessage({ error: error.message }));
});
