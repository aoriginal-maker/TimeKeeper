import { dayKey, localDate } from '../../domain/dates.cjs';
import { $, eventButton } from '../shared/dom.mjs';
import { createMindMapsPage } from '../mind-maps/page.mjs';
import { createNewspaperPage } from '../newspaper/page.mjs';
import { bindDialogs } from './dialogs.mjs';
import { overview } from './overview.mjs';
import { alarmsPage, tasksPage } from './lists.mjs';
import { calendarPage } from './calendar.mjs';
import { updateClock } from './clock.mjs';
import { heading } from './components.mjs';
import { bindShortcuts } from '../shared/shortcuts.mjs';
import { bindTimeZoneDialog } from './time-zone.mjs';

import { mountWorkbench } from '../workbench/page.mjs';

const api = window.timekeeper;
const workbenchRoot = $('workbench');
const content = $('content');
const mindMapsRoot = $('mind-maps');
const newspaperRoot = $('newspaper');
const pages = {
  overview,
  alarms: alarmsPage,
  tasks: tasksPage,
  calendar: calendarPage,
  accelerators: () =>
    heading('BOOSTERS', '加速器') +
    '<section class="board"><div class="shortcut-panel" data-shortcuts="accelerators"></div></section>',
};
const today = dayKey(new Date());
const view = {
  page: 'overview',
  selectedDay: today,
  calendarMonth: today.slice(0, 7),
  taskFilter: 'all',
  highlight: '',
  timeZone: null,
};
const initialTheme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
/** @type {import('../../shared/ipc-contract.js').ScheduleSnapshot} */
let state = {
  alarms: [],
  tasks: [],
  problem: '',
  settings: { theme: initialTheme, daily: true, startup: null },
  startupAvailable: false,
  startupEnabled: false,
};
let messageTimer,
  lastMinute,
  lastOffset,
  lastDay = today;
const dialogs = bindDialogs(api, () => state);
const openTimeZone = bindTimeZoneDialog(api.timeZone, displayTimeZone);
const renderShortcuts = bindShortcuts($('main'), api.shortcuts, showMessage);
let mindMapsPage, newspaperPage;

function restoreFocus(previousButton, previousRow) {
  const buttons = /** @type {NodeListOf<HTMLButtonElement>} */ (
    content.querySelectorAll('button[data-action]')
  );
  const match = [...buttons].find(
    (button) =>
      button.dataset.action === previousButton.dataset.action &&
      button.dataset.date === previousButton.dataset.date &&
      button.dataset.filter === previousButton.dataset.filter &&
      button.closest('.entry')?.getAttribute('data-id') === previousRow?.getAttribute('data-id'),
  );
  match?.focus({ preventScroll: true });
}

function render(now = new Date()) {
  const day = dayKey(now);
  if (lastOffset !== now.getTimezoneOffset() && view.selectedDay === lastDay) selectDay(day);
  lastDay = day;
  document.documentElement.dataset.theme = state.settings.theme;
  for (const button of document.querySelectorAll('[data-page]')) {
    if (button.getAttribute('data-page') === view.page) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  const isMindMaps = view.page === 'mind-maps';
  const isNewspaper = view.page === 'newspaper';
  const isWorkbench = view.page === 'workbench';
  workbenchRoot.hidden = !isWorkbench;
  content.hidden = isMindMaps || isNewspaper || isWorkbench;
  mindMapsRoot.hidden = !isMindMaps;
  newspaperRoot.hidden = !isNewspaper;
  if (isWorkbench) {
    if (!workbenchRoot.hasChildNodes()) mountWorkbench(workbenchRoot, api);
  } else if (isMindMaps) {
    mindMapsPage ??= createMindMapsPage(mindMapsRoot, api.mindMaps);
    mindMapsPage.show();
  } else if (isNewspaper) {
    newspaperPage ??= createNewspaperPage(newspaperRoot, api.newspaper);
    newspaperPage.show();
  } else {
    const focus = document.activeElement;
    const focusInContent =
      focus instanceof HTMLButtonElement && content.contains(focus) && focus.dataset.action;
    const focusRow = focus?.closest('.entry');
    content.innerHTML = pages[view.page]({ ...view, state, now });
    if (focusInContent) restoreFocus(focus, focusRow);
  }
  renderShortcuts();
  const status = $('footer-status');
  const statusText = state.problem || '提醒运行中';
  if (status.textContent !== statusText) status.textContent = statusText;
  status.classList.toggle('warning-message', Boolean(state.problem));
  $('footer-indicator').hidden = Boolean(state.problem);
  refreshClock(now);
}

function selectDay(date) {
  view.selectedDay = date;
  view.calendarMonth = date.slice(0, 7);
}

/** @param {{ page: string, date?: string, id?: string }} route */
function navigate({ page, date, id }) {
  if (!['mind-maps', 'newspaper', 'workbench'].includes(page) && !Object.hasOwn(pages, page)) return;
  view.page = page;
  view.highlight = id || '';
  if (id && page === 'tasks') view.taskFilter = 'all';
  if (date) selectDay(date);
  render();
  if (id) content.querySelector('[data-highlight]')?.scrollIntoView({ block: 'nearest' });
  else window.scrollTo(0, 0);
}

function showMessage(text) {
  clearTimeout(messageTimer);
  $('message').textContent = text;
  $('message').hidden = false;
  messageTimer = setTimeout(() => {
    $('message').hidden = true;
  }, 7000);
}

document.querySelector('nav').addEventListener('click', (event) => {
  const button = eventButton(event, '[data-page]');
  if (button) navigate({ page: button.dataset.page });
});

function shiftMonth(offset) {
  const month = localDate(view.calendarMonth + '-01');
  month.setMonth(month.getMonth() + offset);
  selectDay(dayKey(month));
  render();
}

/**
 * @typedef {import('../../shared/ipc-contract.js').Alarm | import('../../shared/ipc-contract.js').Task} ScheduleRecord
 * @param {(kind: import('../../shared/ipc-contract.js').RecordKind, item: ScheduleRecord, occurrenceDate?: string) => void} handle
 */
function withRecord(handle) {
  return (button) => {
    const row = button.closest('.entry');
    if (!(row instanceof HTMLElement)) return;
    const { kind, id, occurrenceDate } = row.dataset;
    if (kind !== 'alarms' && kind !== 'tasks') return;
    const item = state[kind]?.find((entry) => entry.id === id);
    if (item) handle(kind, item, occurrenceDate);
  };
}

const openCalendar = (button) =>
  navigate({ page: 'calendar', date: button.dataset.date || dayKey(new Date()) });
const actions = {
  'time-zone': openTimeZone,
  'new-alarm': () => dialogs.openEditor('alarms'),
  'new-task': () =>
    dialogs.openEditor('tasks', { date: view.page === 'calendar' ? view.selectedDay : undefined }),
  today: openCalendar,
  'select-day': openCalendar,
  'month-next': () => shiftMonth(1),
  'month-prev': () => shiftMonth(-1),
  filter(button) {
    view.taskFilter = button.dataset.filter;
    render();
  },
  edit: withRecord((kind, item) => dialogs.openEditor(kind, { item })),
  delete: withRecord(dialogs.confirmDeletion),
  toggle: withRecord((kind, item, occurrenceDate) => {
    api
      .change({ action: 'toggle', kind, id: item.id, occurrenceDate })
      .catch((error) => showMessage(error.message));
  }),
};

content.addEventListener('click', (event) => {
  const button = eventButton(event, '[data-action]');
  if (button && Object.hasOwn(actions, button.dataset.action)) actions[button.dataset.action](button);
});

/** @param {import('../../shared/ipc-contract.js').ScheduleSnapshot} snapshot */
function displaySnapshot(snapshot) {
  state = snapshot;
  render();
}

/** @param {import('../../shared/ipc-contract.js').TimeZone} zone */
function displayTimeZone(zone) {
  if (zone.id === view.timeZone?.id && zone.name === view.timeZone?.name) return;
  view.timeZone = zone;
  render();
}

function refreshTimeZone() {
  api.timeZone
    .current()
    .then(displayTimeZone)
    .catch(() => {});
}

api.onState(displaySnapshot);
api.onNavigate(navigate);
api.timeZone.onChange(displayTimeZone);
window.addEventListener('focus', refreshTimeZone);
refreshTimeZone();
api
  .snapshot()
  .then(displaySnapshot)
  .catch((error) => showMessage(error.message));

function refreshClock(now) {
  updateClock(now);
  lastMinute = Math.floor(now.getTime() / 60000);
  lastOffset = now.getTimezoneOffset();
}

setInterval(() => {
  const now = new Date();
  if (Math.floor(now.getTime() / 60000) !== lastMinute || now.getTimezoneOffset() !== lastOffset) render(now);
  else updateClock(now);
}, 300);
