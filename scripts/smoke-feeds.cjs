const { app, net } = require('electron');
const { issueDate } = require('../src/domain/newspaper.cjs');
const { sources, fetchFeed } = require('../src/news/newspaper-feeds.cjs');

async function smoke() {
  const started = Date.now();
  const date = issueDate(started);
  const results = await Promise.all(
    sources.map(async (source) => {
      try {
        const { articles } = await fetchFeed(source, net.fetch, date, started, null, { allDates: true });
        console.log(`OK ${source.name}: ${articles.length} valid entries`);
        return true;
      } catch (error) {
        console.error(
          `FAIL ${source.name}: ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ''}`,
        );
        return false;
      }
    }),
  );
  return results.every(Boolean) ? 0 : 1;
}

app
  .whenReady()
  .then(smoke)
  .then(
    (code) => app.exit(code),
    (error) => {
      console.error(error);
      app.exit(1);
    },
  );
