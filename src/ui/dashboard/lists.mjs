import { dayKey } from '../../domain/dates.cjs';
import { listedTask, sortTasks } from '../../domain/tasks.cjs';
import { boardHeading, control, empty, entry, heading } from './components.mjs';

export function alarmsPage({ state, now, highlight }) {
  const alarms = [...state.alarms].sort((a, b) => a.time.localeCompare(b.time) || a.createdAt - b.createdAt);
  return (
    heading('ALARMS', '闹铃', control('+ 新建闹铃', 'new-alarm', 'primary')) +
    `<section class="board">
    ${boardHeading('ALARM LIST', '已设闹铃', `<span class="count">共 <b class="number">${alarms.length}</b> 个</span>`)}
    ${
      alarms.length
        ? `<ul class="entries">${alarms.map((alarm) => entry('alarms', alarm, { now, highlight })).join('')}</ul>`
        : empty('添加闹铃后，可以在这里更改时间、重复方式或启停状态。')
    }
  </section>`
  );
}

export function tasksPage({ state, now, highlight, taskFilter }) {
  const today = dayKey(now);
  const tasks = sortTasks(state.tasks.map((task) => listedTask(task, today)).filter(Boolean)).filter(
    (task) => taskFilter === 'all' || task.done === (taskFilter === 'done'),
  );
  const filters = Object.entries({ all: '全部', pending: '未完成', done: '已完成' })
    .map(
      ([value, label]) =>
        `<button class="cut" data-action="filter" data-filter="${value}" aria-pressed="${taskFilter === value}">${label}</button>`,
    )
    .join('');
  return (
    heading('TASK LOG', '日志清单', control('+ 新建任务', 'new-task', 'primary')) +
    `<section class="board">
    ${boardHeading('TASKS', '任务记录', `<div class="filters" aria-label="筛选任务">${filters}</div>`)}
    ${
      tasks.length
        ? `<ul class="entries">${tasks.map((task) => entry('tasks', task, { now, highlight })).join('')}</ul>`
        : empty(
            taskFilter === 'all' ? '在这里记录待办，有时间的任务会在桌面提醒。' : '当前筛选条件下没有任务。',
          )
    }
  </section>`
  );
}
