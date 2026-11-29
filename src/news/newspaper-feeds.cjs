const { load } = require('cheerio');
const { issueDate, safeUrl } = require('../domain/newspaper.cjs');

const sources = [
  {
    id: 'aihot',
    name: 'AIHOT',
    url: 'https://aihot.news/api/v1/items?mode=selected&window=24h&by=published&limit=100',
  },
  {
    id: 'inbrief',
    name: 'InBrief',
    url: 'https://inbrief.info/api/feed/?lang=zh&include_categories=news%2Copensource',
  },
  { id: 'anthropic', name: 'Anthropic', url: 'https://www.anthropic.com/news' },
  { id: 'google', name: 'Google AI', url: 'https://blog.google/innovation-and-ai/technology/ai/rss/' },
  { id: 'openai', name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
];

const compact = (value) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');
const excerpt = (value) => (value.length > 160 ? value.slice(0, 159).trimEnd() + '…' : value);
const plain = (value) => compact(load(value || '', null, false).text());

function timestamp(value) {
  const input = compact(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return { date: input, time: null };
  const time = Date.parse(input.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/, '$1T$2Z'));
  return Number.isFinite(time) ? { date: issueDate(time), time } : null;
}

function entry(source, data, position) {
  const published = timestamp(data.published);
  const title = compact(data.title);
  const url = safeUrl(data.url, source.url);
  if (!published || !title || !data.url || !url) return null;
  return {
    ...published,
    title,
    url,
    position,
    source: source.id,
    publisher: compact(data.publisher) || source.name,
    summary: excerpt(compact(data.summary)),
  };
}

function inBrief(source, raw) {
  const payload = JSON.parse(raw);
  if (payload.status !== 'success' || !Array.isArray(payload.articles))
    throw new Error('InBrief feed invalid');
  const ranks = new Map();
  return payload.articles.flatMap((row, index) => {
    const rank = (ranks.get(row.category) || 0) + 1;
    ranks.set(row.category, rank);
    const story = entry(
      source,
      {
        title: row.title,
        summary: row.summary,
        published: row.published_at,
        url: row.url,
        publisher: row.source,
      },
      index,
    );
    return story ? [{ ...story, briefRank: rank }] : [];
  });
}

function aiHot(source, raw) {
  const payload = JSON.parse(raw);
  if (!Array.isArray(payload.items)) throw new Error('AIHOT feed invalid');
  return payload.items.flatMap((row, index) => {
    const canonical = safeUrl(row.links?.aihot);
    const url = safeUrl(row.links?.original) || canonical;
    const story = entry(
      source,
      {
        title: row.title || row.originalTitle,
        summary: row.summary,
        published: row.publishedAt,
        url,
        publisher: row.source?.name,
      },
      index,
    );
    if (!story) return [];
    return [
      {
        ...story,
        aiHot: {
          canonical,
          url: safeUrl(row.attribution?.url) || canonical,
          name: compact(row.attribution?.name) || source.name,
          score: Number.isFinite(row.score) ? row.score : null,
        },
      },
    ];
  });
}

function rss(source, raw, date) {
  const $ = load(raw, { xml: true });
  const channel = $('rss > channel');
  if (!channel.length) throw new Error('RSS feed invalid');
  return channel
    .children('item')
    .toArray()
    .map((node, index) => {
      const item = $(node);
      const published = item.children('pubDate').text();
      if (date && timestamp(published)?.date !== date) return null;
      return entry(
        source,
        {
          title: plain(item.children('title').text()),
          url: item.children('link').text().trim(),
          published,
          summary: plain(item.children('description').text()),
        },
        index,
      );
    })
    .filter(Boolean);
}

function anthropic(source, raw) {
  if (/^\s*(?:<\?xml[^>]*>\s*)?<rss\b/i.test(raw)) return rss(source, raw, undefined);
  const $ = load(raw);
  const seen = new Set();
  const result = $('main time')
    .toArray()
    .map((node, index) => {
      const time = $(node);
      const card = time.closest('article,li,[class$="_carousel-info-body"],[class$="_summary"]');
      const row = card.is('[class$="_summary"]') ? card.closest('li').add(card).first() : card;
      const heading = row.find('h1,h2,h3,h4').first();
      const link = heading.closest('a[href]').add(heading.find('a[href]')).first();
      const label = compact(time.text());
      const date = Date.parse(label + ' UTC');
      const story = entry(
        source,
        {
          title: heading.text(),
          url: link.attr('href'),
          published:
            time.attr('datetime') || (Number.isFinite(date) ? new Date(date).toISOString().slice(0, 10) : ''),
          summary: link.find('p').first().text() || row.find('p').first().text(),
        },
        index,
      );
      if (!story || seen.has(story.url)) return null;
      seen.add(story.url);
      return story;
    })
    .filter(Boolean);
  if (!result.length) throw new Error('Anthropic newsroom format invalid');
  return result;
}

function parseFeed(source, raw, date) {
  if (source.id === 'aihot') return aiHot(source, raw);
  if (source.id === 'inbrief') return inBrief(source, raw);
  return source.id === 'anthropic' ? anthropic(source, raw) : rss(source, raw, date);
}

function retryTime(value, started) {
  const time = /^\d+$/.test(value || '') ? started + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}

async function fetchFeed(source, request, date, started, previous, { allDates = false } = {}) {
  const url = new URL(source.url);
  if (source.id === 'inbrief') {
    const midnight = Date.parse(date + 'T00:00:00+08:00');
    url.searchParams.set('hours', String(Math.max(1, Math.ceil((started - midnight) / 3600000))));
  }
  const headers = {};
  if (source.id === 'aihot') {
    headers['User-Agent'] = 'aihot-api/2.0.0';
    if (previous?.etag) headers['If-None-Match'] = previous.etag;
  }
  const response = await request(url.href, { signal: AbortSignal.timeout(14000), headers });
  const cacheSeconds = Number(response.headers.get('cache-control')?.match(/\bs-maxage=(\d+)/i)?.[1]) || 0;
  const nextAllowedAt = started + cacheSeconds * 1000;
  const etag = response.headers.get('etag') || undefined;
  if (response.status === 304 && Array.isArray(previous?.articles)) {
    return { articles: previous.articles, etag: etag || previous.etag, nextAllowedAt };
  }
  if (!response.ok) {
    throw Object.assign(new Error(`HTTP ${response.status}`), {
      retryAfter: retryTime(response.headers.get('retry-after'), started),
    });
  }
  return {
    articles: parseFeed(source, await response.text(), allDates ? undefined : date),
    etag,
    nextAllowedAt,
  };
}

module.exports = { sources, parseFeed, fetchFeed };
