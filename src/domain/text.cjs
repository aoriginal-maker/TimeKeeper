const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' });

function cleanText(value, limit) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (text.length <= limit) return text;
  for (const { index, segment } of graphemes.segment(text)) {
    if (index + segment.length > limit) return text.slice(0, index);
  }
  return text;
}

module.exports = { cleanText };
