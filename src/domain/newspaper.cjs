const sections = [
  ['general', '综合'],
  ['chatgpt', 'ChatGPT'],
  ['claude', 'Claude'],
  ['gemini', 'Gemini'],
];
const dayFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function issueDate(time) {
  return dayFormatter.format(new Date(time));
}

function safeUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    url.hash = '';
    for (const name of [...url.searchParams.keys()]) {
      if (/^utm_|^(gclid|fbclid|trk|ref|ocid)$/i.test(name)) url.searchParams.delete(name);
    }
    return url.href;
  } catch {
    return null;
  }
}

/** @type {[string, RegExp][]} */
const brands = [
  ['chatgpt', /\b(?:chatgpt|open\s?ai|gpt(?:[- ]?\d+(?:\.\d+)?)?|codex|sora)\b/i],
  ['claude', /\b(?:claude|anthropic)\b/i],
  ['gemini', /\b(?:gemini|google deepmind)\b/i],
];
const industry =
  /AI (?:industry|sector|ecosystem|regulation|governance|market)|AI\s*(?:行业|产业|监管|生态|市场)|人工智能(?:行业|产业|监管|生态)/i;

function classify({ title, summary, source }) {
  const headline = brands.filter(([, pattern]) => pattern.test(title));
  if (headline.length > 1 || (headline.length === 0 && industry.test(title))) return 'general';
  if (headline.length === 1) return headline[0][0];
  if (source === 'openai') return 'chatgpt';
  if (source === 'anthropic') return 'claude';
  const matches = brands.filter(([, pattern]) => pattern.test(summary));
  return matches.length === 1 ? matches[0][0] : 'general';
}

const titleKey = (title) =>
  title
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '');
const urlKey = (url) => url.replace(/^https:\/\/www\./, 'https://').replace(/\/$/, '');

function compare(a, b) {
  return (
    b.sources.length - a.sources.length ||
    (a.briefRank ?? Infinity) - (b.briefRank ?? Infinity) ||
    (b.aiHot?.score ?? -Infinity) - (a.aiHot?.score ?? -Infinity) ||
    (a.position ?? Infinity) - (b.position ?? Infinity) ||
    (b.time || 0) - (a.time || 0) ||
    a.title.localeCompare(b.title)
  );
}

function selectStories(articles, date) {
  const groups = new Map();
  const titles = new Map();
  for (const article of articles) {
    if (article?.date !== date || typeof article.title !== 'string') continue;
    const url = safeUrl(article.url);
    if (!url) continue;
    const key = urlKey(url);
    const title = titleKey(article.title);
    const fallback = title.length >= 12 ? titles.get(title) : undefined;
    const group = groups.get(key) || fallback || { rows: [] };
    group.rows.push({ ...article, url });
    groups.set(key, group);
    if (title.length >= 12) titles.set(title, group);
  }

  const result = Object.fromEntries(sections.map(([id]) => [id, []]));
  for (const { rows } of new Set(groups.values())) {
    const brief = rows.filter((row) => row.source === 'inbrief').sort((a, b) => a.briefRank - b.briefRank)[0];
    const hot = rows
      .filter((row) => row.source === 'aihot')
      .sort((a, b) => (b.aiHot?.score ?? -Infinity) - (a.aiHot?.score ?? -Infinity))[0];
    const official = rows
      .filter((row) => row.source !== 'inbrief' && row.source !== 'aihot')
      .sort((a, b) => a.position - b.position)[0];
    const localized = brief || hot;
    const story = {
      ...official,
      ...localized,
      url: official?.url || localized.url,
      publisher: official?.publisher || localized.publisher,
      aiHot: hot?.aiHot,
      sources: [...new Set(rows.map((row) => row.source))],
      position: official?.position,
    };
    const category = classify({ ...story, source: official?.source || story.source });
    result[category].push(story);
  }
  for (const [id] of sections) result[id] = result[id].sort(compare).slice(0, 5);
  return result;
}

module.exports = { sections, issueDate, safeUrl, classify, selectStories };
