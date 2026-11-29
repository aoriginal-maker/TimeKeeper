const terms = new Map([
  ['Google Search', 'Google 搜索'],
  ['Google Wallet', 'Google 钱包'],
  ['Google Drive', 'Google 云端硬盘'],
  ['AI Mode', 'AI 模式'],
  ['Personal Intelligence', '个人智能'],
]);
const names =
  /\b(?:Google Search|Google Wallet|Google Drive|AI Mode|Personal Intelligence|ChatGPT|OpenAI|Claude Code|Claude|Anthropic|Gemini|NotebookLM|Codex|Sora|Cisco|DeepSeek|Grok|Qwen|Copilot|GPT-\d+(?:\.\d+)*)\b/g;

function protectNames(text) {
  const values = new Map();
  let index = 301;
  const masked = text.replace(names, (name) => {
    while (text.includes(`[${index}]`)) index++;
    values.set(String(index), terms.get(name) || name);
    return `[${index++}]`;
  });

  function restore(translation) {
    const restored = new Set();
    const output = translation.replace(/[[［【]\s*(\d+)\s*[\]］】]/g, (match, key) => {
      if (!values.has(key)) return match;
      restored.add(key);
      return values.get(key);
    });
    return restored.size === values.size ? output : null;
  }

  return { masked, restore };
}

module.exports = { protectNames };
