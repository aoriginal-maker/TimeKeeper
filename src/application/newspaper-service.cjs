const path = require('node:path');
const { issueDate, selectStories } = require('../domain/newspaper.cjs');
const { sources, fetchFeed } = require('../news/newspaper-feeds.cjs');
const { createTranslationCache } = require('../news/translation-cache.cjs');
const { readJson, writeJson } = require('../storage/json-file.cjs');
const { createRefreshState, withRun, canTranslate } = require('./newspaper-refresh-state.cjs');

const hour = 3600000;
const retry = 15 * 60000;

function loadEntries(file) {
  try {
    return readJson(
      file,
      () => ({}),
      (value) => value && typeof value === 'object' && !Array.isArray(value),
    );
  } catch (error) {
    console.error('日报缓存读取失败', error.message);
    return {};
  }
}

/**
 * @param {object} options
 * @param {string} options.directory
 * @param {typeof fetch} options.request
 * @param {(texts: string[]) => Promise<string[]>} options.translate
 * @param {(edition: import('../shared/ipc-contract.js').NewspaperSnapshot) => void | Promise<void>} options.onChange
 * @param {(url: string) => Promise<void>} options.openExternal
 * @param {() => number} [options.now]
 * @param {(message: string, error: unknown) => void} [options.logError]
 */
function createNewspaperService({
  directory,
  request,
  translate,
  onChange,
  openExternal,
  now = Date.now,
  logError = console.error,
}) {
  const file = path.join(directory, 'newspaper.json');
  const translations = createTranslationCache(directory, translate);
  let state = createRefreshState(loadEntries(file));

  function assembleEdition() {
    const date = issueDate(now());
    const current = sources.map((source) => {
      const cached = state.entries[source.id];
      const today = cached?.date === date ? cached : null;
      return {
        id: source.id,
        name: source.name,
        articles: Array.isArray(today?.articles) ? today.articles : [],
        at: today?.successAt || null,
        tried: today?.checkedAt || null,
        error: today?.error || null,
      };
    });
    const sections = selectStories(
      current.flatMap((source) => source.articles),
      date,
    );
    return {
      date,
      sections,
      updatedAt: Math.max(0, ...current.map((source) => source.at || 0)) || null,
      sources: current.map(({ id, name, at, tried, error }) => ({ id, name, at, tried, error })),
    };
  }

  /** @returns {import('../shared/ipc-contract.js').NewspaperSnapshot} */
  function snapshot() {
    const { phase } = state.run;
    const edition = assembleEdition();
    const untranslated = translations.missing(edition).length;
    return {
      ...edition,
      phase,
      refreshing: phase !== 'idle',
      translationStatus: untranslated ? (phase === 'translating' ? 'translating' : 'unavailable') : 'ready',
      sections: translations.localize(edition.date, edition.sections),
    };
  }

  function eligibleSources(date, started, force) {
    if (force) return sources;
    return sources.filter((source) => {
      const previous = state.entries[source.id];
      if (previous?.nextAllowedAt > started) return false;
      const interval = previous?.error ? retry : hour;
      return previous?.date !== date || started - previous.checkedAt >= interval;
    });
  }

  async function fetchSources(selected, date, started) {
    const previousEntries = state.entries;
    const results = await Promise.allSettled(
      selected.map((source) => {
        const previous = previousEntries[source.id];
        return fetchFeed(source, request, date, started, previous?.date === date ? previous : null);
      }),
    );
    const checkedAt = now();
    const entries = { ...previousEntries };
    for (const [index, source] of selected.entries()) {
      const result = results[index];
      const previous = previousEntries[source.id]?.date === date ? previousEntries[source.id] : null;
      entries[source.id] =
        result.status === 'fulfilled'
          ? {
              date,
              checkedAt,
              successAt: checkedAt,
              etag: result.value.etag,
              nextAllowedAt: result.value.nextAllowedAt,
              articles: result.value.articles.filter((article) => article.date === date),
            }
          : {
              ...previous,
              date,
              checkedAt,
              error: result.reason.message,
              nextAllowedAt: result.reason.retryAfter,
            };
    }
    state = { ...state, entries };
    try {
      writeJson(file, entries);
    } catch (error) {
      console.error('日报缓存写入失败', error.message);
    }
  }

  /** @param {import('./newspaper-refresh-state.cjs').Run} run */
  function publish(run) {
    state = withRun(state, run);
    const edition = snapshot();
    const report = (error) => logError('日报通知失败', error);
    try {
      void Promise.resolve(onChange(edition)).catch(report);
    } catch (error) {
      report(error);
    }
    return edition;
  }

  async function translateEdition() {
    const edition = assembleEdition();
    const texts = translations.missing(edition);
    if (!texts.length) return;
    if (state.run.phase === 'fetching') publish({ ...state.run, phase: 'translating' });
    let complete = false;
    try {
      complete = await translations.fill(edition.date, texts);
    } catch (error) {
      console.error('日报翻译失败', error.message);
    }
    state = { ...state, retryTranslationAt: complete ? null : now() + retry };
  }

  function refresh(force = false) {
    if (state.run.phase !== 'idle') return state.run.job;
    const started = now();
    const date = issueDate(started);
    const selected = eligibleSources(date, started, force);
    const translateThisRun = canTranslate(state, started, force);
    if (!selected.length && (!translateThisRun || !translations.missing(assembleEdition()).length)) {
      return Promise.resolve(snapshot());
    }

    const job = Promise.resolve()
      .then(async () => {
        if (selected.length) await fetchSources(selected, date, started);
        if (translateThisRun) await translateEdition();
      })
      .then(
        () => publish({ phase: 'idle' }),
        (error) => {
          publish({ phase: 'idle' });
          throw error;
        },
      );
    publish({ phase: selected.length ? 'fetching' : 'translating', job });
    return job;
  }

  async function openStory(url) {
    const known = Object.values(snapshot().sections)
      .flat()
      .find((story) => story.url === url || story.aiHot?.url === url);
    if (!known) throw new Error('这条消息已经更新，请在日报中重新选择。');
    await openExternal(url);
  }

  return { snapshot, refresh, openStory };
}

module.exports = { createNewspaperService };
