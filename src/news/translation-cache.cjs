const path = require('node:path');
const { readJson, writeJson } = require('../storage/json-file.cjs');

const hasHan = (text) => /\p{Script=Han}/u.test(text);
const needsChinese = (text) => Boolean(text && /[A-Za-z]/.test(text) && !hasHan(text));

function createTranslationCache(directory, translate) {
  const file = path.join(directory, 'newspaper-zh.json');
  let cache = { date: '', texts: {} };
  try {
    cache = readJson(
      file,
      () => cache,
      (value) => typeof value?.date === 'string' && value.texts && typeof value.texts === 'object',
    );
  } catch (error) {
    console.error('日报译文缓存读取失败', error.message);
  }

  function value(date, text) {
    if (!needsChinese(text)) return text;
    return cache.date === date && Object.hasOwn(cache.texts, text) ? cache.texts[text] : null;
  }

  function localize(date, sections) {
    return Object.fromEntries(
      Object.entries(sections).map(([id, stories]) => [
        id,
        stories.map((story) => ({
          ...story,
          titleZh: value(date, story.title),
          summaryZh: value(date, story.summary),
        })),
      ]),
    );
  }

  function missing({ date, sections }) {
    return [
      ...new Set(
        Object.values(sections)
          .flat()
          .flatMap((story) => [story.title, story.summary])
          .filter((text) => needsChinese(text) && value(date, text) === null),
      ),
    ];
  }

  async function fill(date, texts) {
    if (!texts.length) return true;
    const result = await translate(texts);
    const values = new Map(Object.entries(cache.date === date ? cache.texts : {}));
    texts.forEach((text, index) => {
      const translated = result[index];
      if (typeof translated === 'string' && hasHan(translated)) values.set(text, translated.trim());
    });
    cache = { date, texts: Object.fromEntries(values) };
    try {
      writeJson(file, cache);
    } catch (error) {
      console.error('日报译文缓存写入失败', error.message);
    }
    return texts.every((text) => values.has(text));
  }

  return { localize, missing, fill };
}

module.exports = { createTranslationCache };
