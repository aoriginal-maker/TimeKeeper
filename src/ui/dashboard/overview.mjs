import { dayKey, localDate, pad, scheduledLocalDate, shiftDay } from '../../domain/dates.cjs';
import { listedTask, sortTasks, tasksOnDate } from '../../domain/tasks.cjs';
import { nextAlarm } from '../../domain/alarms.cjs';
import { escapeHtml } from '../shared/dom.mjs';
import { boardHeading, control, dateLabel, empty, entry, heading, weekdays } from './components.mjs';
import { timeZoneButton } from './time-zone.mjs';

export function overview({ state, now, highlight, timeZone }) {
  const today = dayKey(now);
  const pending = sortTasks(
    state.tasks.map((task) => listedTask(task, today)).filter((task) => task && !task.done),
  );
  const todayTasks = tasksOnDate(state.tasks, today);
  const todayPending = todayTasks.filter((task) => !task.done).length;
  const alarms = state.alarms
    .map((alarm) => ({ alarm, next: nextAlarm(alarm, now) }))
    .filter((item) => item.next)
    .sort((a, b) => a.next - b.next);
  const next = alarms.at(0);
  const upcoming = [
    ...alarms.map(({ alarm, next }) => ({
      kind: 'alarms',
      item: alarm,
      when: next,
      detail: {
        scheduled: dayKey(next) === today ? '' : dayKey(next),
      },
    })),
    ...pending.map((task) => ({
      kind: 'tasks',
      item: task,
      when: scheduledLocalDate(task.date, task.time || '23:59') ?? localDate(task.date, '23:59'),
    })),
  ].sort((a, b) => a.when - b.when);
  const monday = shiftDay(now, -((now.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = shiftDay(monday, index);
    return `<button class="cut" data-action="select-day" data-date="${dayKey(date)}"
      aria-label="${dateLabel(date)}" ${dayKey(date) === today ? 'aria-current="date"' : ''}>
      ${weekdays[date.getDay()]}<span class="number">${pad(date.getDate())}</span></button>`;
  }).join('');
  const nextText = next
    ? `${pad(next.next.getHours())}:${pad(next.next.getMinutes())}　${next.alarm.title}`
    : '暂无闹铃';

  return (
    heading(
      'OVERVIEW',
      '时间总览',
      control('+ 新建任务', 'new-task') + control('+ 新建闹铃', 'new-alarm', 'primary'),
    ) +
    `
  <div class="hero-grid">
    <section class="clock-board board">
      <div class="clock-main">
        <div>
          <div class="eyebrow clock-label">// LOCAL TIME</div>
          <div class="clock-display"><span class="number" id="clock-main"></span><span class="number" id="clock-seconds"></span></div>
          <p id="clock-date"></p>
          ${timeZoneButton(timeZone, now)}
        </div>
        <canvas id="dial" width="360" height="360" aria-hidden="true"></canvas>
      </div>
      <div class="clock-foot">
        <div><span class="eyebrow">NEXT ALARM</span><strong>下次闹铃　${escapeHtml(nextText)}</strong></div>
        <div><span class="eyebrow">ENABLED</span><strong><span class="number">${state.alarms.filter((alarm) => alarm.enabled || alarm.snoozeUntil).length}</span> 个闹铃已启用</strong></div>
      </div>
    </section>
    <section class="today-board board">
      ${boardHeading('TODAY', '今日清单', control('查看日历', 'today'))}
      <div class="today-core">
        <div class="number today-day">${pad(now.getDate())}</div>
        <div><strong>${now.getMonth() + 1} 月　星期${weekdays[now.getDay()]}</strong>
        <p>${todayPending} 项待完成 / ${todayTasks.length} 项任务</p></div>
      </div>
      <div class="week-band" aria-label="本周">${week}</div>
    </section>
  </div>
  <section class="board quick-apps">${boardHeading('QUICK APPS', '快捷应用')}<div class="shortcut-panel" data-shortcuts="quick"></div></section>
  <section class="board">
    ${boardHeading('REMINDER QUEUE', '提醒与待办', `<span class="count">共 <b class="number">${upcoming.length}</b> 项</span>`)}
    ${
      upcoming.length
        ? `<ul class="entries">${upcoming.map((item) => entry(item.kind, item.item, { now, highlight, ...item.detail })).join('')}</ul>`
        : empty('设定闹铃或添加任务后，会在这里看到待办事项。')
    }
  </section>`
  );
}
