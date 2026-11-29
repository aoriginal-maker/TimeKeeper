import { $, escapeHtml, eventButton } from '../shared/dom.mjs';
import { setRinging } from './ringtone.mjs';

const popup = $('popup');
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });

/** @param {import('../../shared/ipc-contract.js').AlertCommand['action']} action */
const button = (label, action, extra = '') =>
  `<button class="cut ${extra}" data-action="${action}">${label}</button>`;

/** @param {import('../../shared/ipc-contract.js').Alert} alert */
function alertContent(alert) {
  if (alert.kind === 'alarm')
    return {
      kind: 'ALARM',
      title: alert.title,
      body: `<p class="alert-body">响铃时间 <span class="number">${timeFormat.format(new Date(alert.time))}</span></p>`,
      actions: button('延后 5 分钟', 'snooze') + button('停止响铃', 'dismiss', 'primary'),
    };
  if (alert.kind === 'task')
    return {
      kind: 'TASK REMINDER',
      title: alert.task.title,
      body: `<p class="alert-body number">${escapeHtml(alert.task.date)} / ${escapeHtml(alert.task.time)}</p>
      ${alert.task.notes ? `<p class="alert-body detail">${escapeHtml(alert.task.notes)}</p>` : ''}`,
      actions: button('查看任务', 'open') + button('标记完成', 'complete', 'primary'),
    };
  if (alert.kind === 'daily')
    return {
      kind: 'TODAY',
      title: '今日清单',
      body: `<p class="alert-body">今天有 ${alert.tasks.length} 项待完成任务。</p>
      <ul>${alert.tasks.map((task) => `<li><span class="number">${escapeHtml(task.time || '无时间')}</span>${escapeHtml(task.title)}</li>`).join('')}</ul>`,
      actions: button('打开日历', 'open', 'primary'),
    };
  return {
    kind: 'TEST REMINDER',
    title: '桌面提醒测试',
    body: '<p class="alert-body">闹铃和任务提醒会在这里出现。</p>',
    actions: button('关闭', 'dismiss', 'primary'),
  };
}

function reportHeight() {
  window.timekeeper.popupHeight(Math.ceil(popup.getBoundingClientRect().height)).catch(console.error);
}

window.timekeeper.onAlerts(({ theme, alerts }) => {
  document.documentElement.dataset.theme = theme;
  const focused = document.activeElement;
  const focusId = focused?.closest('.alert')?.getAttribute('data-id');
  const focusAction = focused?.getAttribute('data-action');
  popup.innerHTML = alerts
    .map((alert) => {
      const content = alertContent(alert);
      return `<article class="alert" data-id="${escapeHtml(alert.id)}">
      <div class="alert-top">
        <div><div class="eyebrow alert-label signal">// ${content.kind}</div><h1>${escapeHtml(content.title)}</h1></div>
        <button class="cut icon" data-action="dismiss" aria-label="${alert.kind === 'alarm' ? '停止响铃' : '关闭提醒'}">×</button>
      </div>
      ${content.body}
      <div class="alert-actions">${content.actions}</div>
      <p class="alert-error warning-message" role="alert" hidden></p>
    </article>`;
    })
    .join('');
  const match = [...popup.querySelectorAll('button')].find(
    (button) =>
      button.dataset.action === focusAction && button.closest('.alert')?.getAttribute('data-id') === focusId,
  );
  match?.focus({ preventScroll: true });
  setRinging(alerts.some((alert) => alert.kind === 'alarm'));
  reportHeight();
});

popup.addEventListener('click', async (event) => {
  const button = eventButton(event, '[data-action]');
  if (!button) return;
  const alert = button.closest('.alert');
  const id = alert?.getAttribute('data-id');
  const { action } = button.dataset;
  if (!id || (action !== 'dismiss' && action !== 'snooze' && action !== 'open' && action !== 'complete'))
    return;
  try {
    await window.timekeeper.alertAction({ id, action });
  } catch (error) {
    const message = alert.querySelector('p.alert-error');
    if (!(message instanceof HTMLElement)) return;
    message.textContent = error.message;
    message.hidden = false;
  }
});

new ResizeObserver(reportHeight).observe(popup);
