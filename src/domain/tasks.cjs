const { validDay } = require('./dates.cjs');

const yearlyTime = '09:00';

function anniversary(task, year) {
  const monthDay = task.date.slice(5);
  const date = `${year}-${monthDay}`;
  return monthDay === '02-29' && !validDay(date) ? `${year}-02-28` : date;
}

function yearlyStart(task) {
  return task.startsOn && task.startsOn > task.date ? task.startsOn : task.date;
}

function taskOnDate(task, date) {
  if (task.repeat !== 'yearly') return task.date === date ? task : null;
  if (date < yearlyStart(task) || anniversary(task, Number(date.slice(0, 4))) !== date) return null;
  return { ...task, date, done: Boolean(task.completedDates?.includes(date)) };
}

function tasksOnDate(tasks, date) {
  return tasks.map((task) => taskOnDate(task, date)).filter(Boolean);
}

function listedTask(task, today) {
  if (task.repeat !== 'yearly') return task;
  const start = yearlyStart(task);
  const year = Math.max(Number(today.slice(0, 4)), Number(start.slice(0, 4)));
  const date = anniversary(task, year);
  return taskOnDate(task, date) || (year < 9999 ? taskOnDate(task, anniversary(task, year + 1)) : null);
}

function latestTask(task, today) {
  if (task.repeat !== 'yearly') return task;
  const year = Number(today.slice(0, 4));
  const date = anniversary(task, year);
  return taskOnDate(task, date > today ? anniversary(task, year - 1) : date);
}

function setTaskDone(task, date, done) {
  if (task.repeat !== 'yearly') {
    task.done = done;
    return;
  }
  const completed = (task.completedDates || []).filter((entry) => entry !== date);
  task.completedDates = done ? [...completed, date] : completed;
}

function sortTasks(tasks) {
  return [...tasks].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      a.date.localeCompare(b.date) ||
      (a.time || '99:99').localeCompare(b.time || '99:99') ||
      a.createdAt - b.createdAt,
  );
}

module.exports = { yearlyTime, taskOnDate, tasksOnDate, listedTask, latestTask, setTaskDone, sortTasks };
