import { issueDate, sections } from '../../domain/newspaper.cjs';
import { escapeHtml } from '../shared/dom.mjs';

const clock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const calendar = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', weekday: 'long' });
const deskMarks = { general: 'AI', chatgpt: 'GPT', claude: 'CL', gemini: 'GM' };

function sectionMarkup(id, label, stories, state) {
  let empty = '当前信源暂无当日发布的消息。';
  if (state.refreshing) empty = '正在检查今日信源。';
  else if (state.sources.some((source) => source.error)) empty = '已取得的信源暂无本栏消息。';
  return `<section class="paper-desk" data-paper-desk="${id}" aria-label="${label}">
    <div class="paper-desk-head">
      <h2>${label}</h2><span class="number">${stories.length} / 5</span>
      <span class="paper-emblem" aria-hidden="true">${deskMarks[id]}</span>
    </div>
    ${
      stories.length
        ? `<ol class="paper-stories">${stories
            .map(
              (story, index) => `<li>
      <span class="number paper-rank" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
      <article>
        <p class="paper-byline">${escapeHtml(story.publisher)}
          ${story.aiHot?.url ? ` / <button type="button" class="paper-credit" data-paper-url="${escapeHtml(story.aiHot.url)}">${escapeHtml(story.aiHot.name)}</button>` : ''}
          ${story.sources.length > 1 ? ` / ${story.sources.length} 个信源收录` : ''}</p>
        <h3><button type="button" data-paper-url="${escapeHtml(story.url)}">${escapeHtml(
          story.titleZh || (state.translationStatus === 'translating' ? '正在翻译标题…' : '查看原文'),
        )} <span aria-hidden="true">↗</span></button></h3>
        ${story.summaryZh ? `<p class="paper-summary">${escapeHtml(story.summaryZh)}</p>` : ''}
      </article>
    </li>`,
            )
            .join('')}</ol>`
        : `<p class="paper-empty">${empty}</p>`
    }
  </section>`;
}

/** @param {import('../../shared/ipc-contract.js').TimekeeperBridge['newspaper']} api */
export function createNewspaperPage(root, api) {
  /** @type {import('../../shared/ipc-contract.js').NewspaperSnapshot} */
  let state;
  let initialized = false,
    message = '';

  function render() {
    const active = document.activeElement;
    const focused = active instanceof HTMLButtonElement && root.contains(active) ? active : null;
    const date = state?.date || issueDate(Date.now());
    const formatted = date.replaceAll('-', '.');
    const weekday = calendar.format(new Date(date + 'T12:00:00+08:00'));
    const sources = state?.sources || [];
    const errors = sources.filter((source) => source.error).map((source) => source.name);
    const last = state?.updatedAt ? `更新于 ${clock.format(state.updatedAt)}` : '等待信源更新';
    const status = state?.translationStatus === 'translating' ? '正在翻译今日消息…' : last;
    const notices = [
      message,
      errors.length ? `暂时无法更新 ${errors.join('、')}。已保留本日读取成功的内容。` : '',
      !state?.refreshing && state?.translationStatus === 'unavailable'
        ? '部分译文暂未生成。可以刷新重试，或点击阅读原文。'
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    root.innerHTML = `<div class="paper-mast">
      <div class="paper-date"><span class="number">${formatted}</span><span>${weekday} / 北京时间</span></div>
      <div class="paper-title"><p>人工智能资讯</p><h1>日报</h1></div>
      <div class="paper-tools"><button type="button" class="cut" data-paper-refresh>${state?.refreshing ? '更新中…' : '刷新日报'}</button>
        <span role="status">${escapeHtml(status)}</span></div>
    </div>
    <p class="paper-message warning-message" role="alert" ${notices ? '' : 'hidden'}>${escapeHtml(notices)}</p>
    <div class="paper-grid">${sections
      .map(([id, label]) =>
        sectionMarkup(id, label, state?.sections[id] || [], state || { refreshing: true, sources: [] }),
      )
      .join('')}</div>
    <footer class="paper-footer"><span>信源 / AIHOT · InBrief · Anthropic · Google AI · OpenAI</span>
      <span>参考信源覆盖、InBrief 重要性、AIHOT 评分与官方发布顺序</span></footer>`;
    if (focused) {
      const target = focused.hasAttribute('data-paper-refresh')
        ? root.querySelector('[data-paper-refresh]')
        : [...root.querySelectorAll('[data-paper-url]')].find(
            (link) =>
              link.dataset.paperUrl === focused.dataset.paperUrl &&
              link.classList.contains('paper-credit') === focused.classList.contains('paper-credit'),
          );
      target?.focus({ preventScroll: true });
    }
  }

  /** @param {import('../../shared/ipc-contract.js').NewspaperSnapshot} snapshot */
  function receive(snapshot) {
    state = snapshot;
    render();
  }

  function fail(error) {
    message = error.message;
    render();
  }

  api.onChange(receive);
  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    message = '';
    if (button.hasAttribute('data-paper-refresh')) api.refresh().then(receive).catch(fail);
    else if (button.dataset.paperUrl) api.open(button.dataset.paperUrl).catch(fail);
  });
  return {
    show() {
      if (initialized) return;
      initialized = true;
      render();
      api.snapshot().then(receive).catch(fail);
    },
  };
}
