import { dayKey, localDate, pad, shiftDay } from '../../domain/dates.cjs';
import { sortTasks, tasksOnDate } from '../../domain/tasks.cjs';
import { boardHeading, control, dateLabel, empty, entry, heading, weekdays } from './components.mjs';

export function calendarPage({ state, now, highlight, calendarMonth, selectedDay }) {
  const today = dayKey(now);
  const first = localDate(calendarMonth + '-01');
  const start = shiftDay(first, -((first.getDay() + 6) % 7));
  const length =
    Math.ceil(
      (((first.getDay() + 6) % 7) + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7,
    ) * 7;
  const calendar = Array.from({ length }, (_, index) => {
    const date = shiftDay(start, index);
    const key = dayKey(date);
    const count = tasksOnDate(state.tasks, key).filter((task) => !task.done).length;
    return `<button class="cut calendar-day ${date.getMonth() !== first.getMonth() ? 'outside' : ''}"
      data-action="select-day" data-date="${key}" aria-pressed="${selectedDay === key}"
      ${key === today ? 'aria-current="date"' : ''} aria-label="${dateLabel(date)}${count ? `，${count} 项待办` : ''}">
      <span class="number">${pad(date.getDate())}</span>${count ? `<small>${count} 项待办</small>` : ''}</button>`;
  }).join('');
  const tasks = sortTasks(tasksOnDate(state.tasks, selectedDay));
  return (
    heading('CALENDAR', '日历', control('+ 新建任务', 'new-task', 'primary')) +
    `<div class="calendar-layout">
    <section class="board">
      ${boardHeading(
        'MONTH',
        first.getFullYear() + ' 年 ' + (first.getMonth() + 1) + ' 月',
        `<div class="month-nav">
        <button class="cut icon" data-action="month-prev" aria-label="上个月">‹</button>
        ${control('今天', 'today')}<button class="cut icon" data-action="month-next" aria-label="下个月">›</button>
      </div>`,
      )}
      <div class="calendar-grid">${[...weekdays.slice(1), weekdays[0]].map((day) => `<span class="weekday">周${day}</span>`).join('')}
        ${calendar}
      </div>
    </section>
    <section class="board calendar-items">
      ${boardHeading('DAY PLAN', dateLabel(localDate(selectedDay)), `<span class="count">${tasks.length} 项</span>`)}
      ${
        tasks.length
          ? `<ul class="entries">${tasks.map((task) => entry('tasks', task, { now, highlight, withDate: false })).join('')}</ul>`
          : empty('这一天还没有任务。')
      }
    </section>
  </div>`
  );
}
