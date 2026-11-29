import { localDate } from '../../domain/dates.cjs';
import { escapeHtml } from '../shared/dom.mjs';

export const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
const repeatLabels = { once: '仅一次', daily: '每天', weekdays: '工作日' };

export const control = (label, action, extra = '') =>
  `<button type="button" class="cut ${extra}" data-action="${action}">${label}</button>`;

export function heading(english, chinese, actions = '') {
  return `<div class="page-head">
    <div><div class="eyebrow">// ${english}</div><h1>${chinese}</h1></div>
    <div class="actions">${actions}</div>
  </div>`;
}

export function boardHeading(english, chinese, right = '') {
  return `<div class="board-head"><div><div class="eyebrow">// ${english}</div><h2>${chinese}</h2></div>${right}</div>`;
}

export function empty(text) {
  return `<div class="empty hatch"><span class="empty-mark" aria-hidden="true">//</span><p>${text}</p></div>`;
}

export function dateLabel(date) {
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日　星期${weekdays[date.getDay()]}`;
}

export function entry(kind, item, detail) {
  const alarm = kind === 'alarms';
  const yearly = !alarm && item.repeat === 'yearly';
  const title = escapeHtml(item.title);
  const displayTime = alarm || item.time ? item.time : '无时间';
  const meta = alarm
    ? item.repeat === 'once'
      ? item.date
      : repeatLabels[item.repeat]
    : detail.withDate === false
      ? ''
      : item.date;
  const on = alarm ? Boolean(item.enabled || item.snoozeUntil) : item.done;
  const toggle = alarm ? (on ? '已启用' : '已停用') : on ? '已完成' : '完成';
  const notes = alarm ? (item.snoozeUntil ? '已延后 5 分钟' : '') : item.notes;
  const overdue = !alarm && !item.done && item.time && localDate(item.date, item.time) < detail.now;
  return `<li class="entry" data-kind="${kind}" data-id="${escapeHtml(item.id)}"
    ${yearly ? `data-occurrence-date="${escapeHtml(item.date)}"` : ''}
    ${detail.highlight === item.id ? 'data-highlight' : ''}>
    <div><span class="number entry-time">${escapeHtml(displayTime)}</span>
      ${meta ? `<span class="entry-meta number">${escapeHtml(meta)}</span>` : ''}
      ${yearly ? '<span class="entry-meta">每年重复</span>' : ''}
      ${detail.scheduled ? `<span class="entry-meta number">${escapeHtml(detail.scheduled)}</span>` : ''}
    </div>
    <div class="${item.done ? 'done' : ''}"><h3>${title}</h3>
      ${notes ? `<p>${escapeHtml(notes)}</p>` : ''}
      ${overdue ? '<p>已到提醒时间</p>' : ''}
    </div>
    <div class="row-actions">
      <button type="button" class="cut" data-action="toggle" aria-label="${alarm ? '启用' : '完成'} ${title}" aria-pressed="${on}">${toggle}</button>
      ${control('编辑', 'edit')}${control('删除', 'delete', 'danger')}
    </div>
  </li>`;
}
