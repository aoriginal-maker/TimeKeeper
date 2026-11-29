const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { issueDate, classify, selectStories } = require('../src/domain/newspaper.cjs');
const { sources, parseFeed, fetchFeed } = require('../src/news/newspaper-feeds.cjs');
const { createNewspaperService } = require('../src/application/newspaper-service.cjs');
const { protectNames } = require('../src/news/translation-terms.cjs');

const day = '2026-11-24';
const time = Date.parse('2026-11-24T09:00:00+08:00');
const source = (id) => sources.find((item) => item.id === id);
const openaiRaw = `<rss><channel>
  <item><title>OpenAI &amp; ChatGPT</title><link>https://openai.com/index/example?utm_source=rss</link>
    <pubDate>Mon, 23 Nov 2026 18:00:00 GMT</pubDate>
    <description><![CDATA[<p>A <b>short</b> update.</p>]]></description></item>
  <item><title>Yesterday</title><link>https://openai.com/index/older</link>
    <pubDate>Mon, 23 Nov 2026 15:59:59 GMT</pubDate></item></channel></rss>`;

test('editions use Shanghai time and RSS parsing keeps only the selected release date', () => {
  assert.equal(issueDate('2026-11-23T15:59:59Z'), '2026-11-23');
  assert.equal(issueDate('2026-11-23T16:00:00Z'), day);
  const stories = parseFeed(source('openai'), openaiRaw, day);
  assert.equal(stories.length, 1);
  assert.equal(stories[0].title, 'OpenAI & ChatGPT');
  assert.equal(stories[0].summary, 'A short update.');
  assert.equal(stories[0].url, 'https://openai.com/index/example');
});

test('translations preserve product names without changing source number references', () => {
  const { masked, restore } = protectNames('ChatGPT and Google Search [301]');
  assert.equal(masked, '[302] and [303] [301]');
  assert.equal(restore('【302】与［303］[301]'), 'ChatGPT与Google 搜索[301]');
  assert.equal(restore('【302】漏掉了一个名称'), null);
});

test('official newsroom dates are preserved and InBrief uses its published category order', () => {
  const raw = `<main><div class="version_summary"><time>Nov 24, 2026</time>
    <h3><a href="/news/claude-update">Claude update</a></h3></div></main>`;
  assert.equal(parseFeed(source('anthropic'), raw)[0].date, day);
  const data = JSON.stringify({
    status: 'success',
    articles: ['news', 'opensource', 'news'].map((category, index) => ({
      title: 'Headline ' + index,
      url: 'https://example.org/' + index,
      category,
      source: 'Publisher',
      published_at: '2026-11-23T17:00:00Z',
    })),
  });
  assert.deepEqual(
    parseFeed(source('inbrief'), data).map((row) => row.briefRank),
    [1, 1, 2],
  );
});

test('AIHOT uses the real publication time and preserves its attribution and ranking', () => {
  const article = {
    title: 'Claude 中文更新',
    summary: '一条中文摘要',
    publishedAt: '2026-11-23T17:05:00Z',
    discoveredAt: '2026-11-24T01:00:00Z',
    source: { name: '原文媒体' },
    score: 85,
    links: { original: 'https://example.org/1', aihot: 'https://aihot.news/items/1' },
    attribution: { name: 'AIHOT', url: 'https://aihot.news/items/1' },
  };
  const raw = JSON.stringify({
    items: [
      article,
      {
        ...article,
        title: 'Claude 较高热度报道',
        score: 92,
        links: { ...article.links, original: 'https://example.org/2' },
      },
      { ...article, publishedAt: null },
      { ...article, publishedAt: '2026-11-23T15:59:00Z' },
    ],
  });
  const rows = parseFeed(source('aihot'), raw);
  assert.equal(rows.length, 3);
  const stories = selectStories(rows, day).claude;
  assert.deepEqual(
    stories.map((story) => story.aiHot.score),
    [92, 85],
  );
  assert.equal(stories[1].url, 'https://example.org/1');
  assert.equal(stories[1].aiHot.canonical, 'https://aihot.news/items/1');
});

test('AIHOT sends conditional requests and honors cache and retry timing', async () => {
  const previous = { articles: [{ title: '已有消息' }], etag: 'W/"items"' };
  const cached = await fetchFeed(
    source('aihot'),
    async (_url, { headers }) => {
      assert.equal(headers['If-None-Match'], previous.etag);
      return new Response(null, { status: 304, headers: { 'Cache-Control': 'public, s-maxage=60' } });
    },
    day,
    time,
    previous,
  );
  assert.deepEqual(cached, { ...previous, nextAllowedAt: time + 60000 });
  await assert.rejects(
    fetchFeed(
      source('aihot'),
      async () => new Response(null, { status: 429, headers: { 'Retry-After': '75' } }),
      day,
      time,
      previous,
    ),
    (error) => error.retryAfter === time + 75000,
  );
});

test('brand and industry news are routed, deduplicated and capped per section', () => {
  assert.equal(classify({ title: 'Claude 与 Gemini 同场比较', summary: '', source: 'inbrief' }), 'general');
  assert.equal(
    classify({ title: 'AI 行业新规', summary: 'Featuring ChatGPT', source: 'inbrief' }),
    'general',
  );
  assert.equal(
    classify({ title: 'Google Search updates', summary: 'Powered by Gemini', source: 'google' }),
    'gemini',
  );
  assert.equal(classify({ title: 'Public announcement', summary: '', source: 'anthropic' }), 'claude');
  const single = parseFeed(source('openai'), openaiRaw, day)[0];
  const brief = { ...single, source: 'inbrief', title: 'ChatGPT 中文动态', briefRank: 2 };
  const other = Array.from({ length: 6 }, (_, index) => ({
    date: day,
    title: 'OpenAI release ' + index,
    url: 'https://openai.com/item' + index,
    source: 'inbrief',
    summary: '',
    briefRank: index + 1,
  }));
  const { chatgpt, general } = selectStories(
    [
      single,
      brief,
      ...other,
      { ...other[0], title: 'bad', url: 'javascript:alert(1)' },
      { ...other[0], date: '2026-11-23', url: 'https://example.org/old' },
    ],
    day,
  );
  assert.equal(chatgpt.length, 5);
  assert.equal(chatgpt[0].title, brief.title);
  assert.equal(chatgpt[0].sources.length, 2);
  assert.equal(chatgpt[1].briefRank, 1);
  assert.equal(general.length, 0);
});

test('refresh retains successful same-day stories during outages and changes editions at midnight', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'timekeeper-paper-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }));
  let now = time;
  let fail = false;
  let requests = 0;
  const batches = [];
  const opened = [];
  const phases = [];
  const service = createNewspaperService({
    directory,
    now: () => now,
    onChange: (edition) => phases.push(edition.phase),
    openExternal: (url) => opened.push(url),
    translate: async (texts) => {
      batches.push(texts);
      return ['OpenAI 和 ChatGPT', '一则简短更新。'];
    },
    request: async (url) => {
      requests++;
      if (fail || !url.includes('openai.com'))
        return new Response('', { status: 503, headers: { 'Retry-After': '600' } });
      return new Response(openaiRaw, { headers: { 'Cache-Control': 's-maxage=600' } });
    },
  });
  const [first, duplicate] = await Promise.all([service.refresh(), service.refresh()]);
  assert.equal(requests, sources.length);
  assert.deepEqual(first, duplicate);
  assert.deepEqual(phases, ['fetching', 'translating', 'idle']);
  assert.deepEqual(batches, [['OpenAI & ChatGPT', 'A short update.']]);
  assert.equal(first.sections.chatgpt[0].titleZh, 'OpenAI 和 ChatGPT');
  assert.equal(first.sections.chatgpt[0].summaryZh, '一则简短更新。');
  const url = first.sections.chatgpt[0].url;
  await service.openStory(url);
  assert.deepEqual(opened, [url]);
  await assert.rejects(service.openStory('https://example.com'));
  fail = true;
  assert.deepEqual(await service.refresh(), first);
  const partial = await service.refresh(true);
  assert.equal(partial.sections.chatgpt[0].url, url);
  assert.equal(partial.sections.chatgpt[0].titleZh, first.sections.chatgpt[0].titleZh);
  assert.equal(batches.length, 1);
  assert(partial.sources.find((item) => item.id === 'openai').error);
  now = Date.parse('2026-11-25T00:00:00+08:00');
  assert.deepEqual(service.snapshot().sections.chatgpt, []);
  now += 600001;
  await service.refresh();
  assert.equal(requests, sources.length * 3);
});

test('notification failures are reported without changing the shared refresh outcome', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'timekeeper-paper-notification-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }));
  const phases = [];
  const errors = [];
  let requests = 0;
  const service = createNewspaperService({
    directory,
    now: () => time,
    onChange(edition) {
      phases.push(edition.phase);
      if (edition.phase === 'translating')
        return Promise.reject(new Error('translating notification failed'));
      throw new Error(edition.phase + ' notification failed');
    },
    logError: (message, error) => errors.push([message, error.message]),
    openExternal() {},
    async request(url) {
      requests++;
      return url.includes('openai.com') ? new Response(openaiRaw) : new Response('', { status: 503 });
    },
    translate: async () => ['OpenAI 和 ChatGPT', '一则简短更新。'],
  });

  const job = service.refresh();
  assert.equal(service.refresh(true), job);
  const edition = await job;
  assert.equal(requests, sources.length);
  assert.equal(edition.phase, 'idle');
  assert.equal(edition.sections.chatgpt[0].titleZh, 'OpenAI 和 ChatGPT');
  assert.deepEqual(service.snapshot(), edition);
  assert.deepEqual(phases, ['fetching', 'translating', 'idle']);
  assert.deepEqual(
    errors,
    phases.map((phase) => ['日报通知失败', phase + ' notification failed']),
  );
  await service.refresh(true);
  assert.equal(requests, sources.length * 2);
});
