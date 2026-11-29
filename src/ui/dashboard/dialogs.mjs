import { dayKey, pad } from '../../domain/dates.cjs';
import { yearlyTime } from '../../domain/tasks.cjs';
import { $ } from '../shared/dom.mjs';
import { bindDialogForm, setDialogError } from '../shared/dialog-form.mjs';

/** @typedef {import('../../shared/ipc-contract.js').RecordKind} RecordKind */
/** @typedef {import('../../shared/ipc-contract.js').ScheduleCommand} ScheduleCommand */
/** @typedef {import('../../shared/ipc-contract.js').Alarm | import('../../shared/ipc-contract.js').Task} ScheduleRecord */
/**
 * @param {Pick<import('../../shared/ipc-contract.js').TimekeeperBridge, 'change' | 'preview'>} api
 * @param {() => import('../../shared/ipc-contract.js').ScheduleSnapshot} getSnapshot
 */
export function bindDialogs(api, getSnapshot) {
  /** @type {{ kind: RecordKind; id?: string }} */
  let editing;
  /** @type {Extract<ScheduleCommand, { action: 'delete' }>} */
  let deleting;

  function updateRepeat() {
    const alarm = editing.kind === 'alarms';
    const yearly = !alarm && $('item-repeat').value === 'yearly';
    $('date-field').hidden = alarm && $('item-repeat').value !== 'once';
    $('item-date').required = !$('date-field').hidden;
    $('item-date').disabled = $('date-field').hidden;
    $('item-time').required = alarm;
    $('time-label').textContent = alarm
      ? '响铃时间'
      : yearly
        ? `提醒时间（默认 ${yearlyTime}）`
        : '提醒时间（选填）';
    $('yearly-help').hidden = !yearly;
  }

  /** @param {RecordKind} kind @param {{ item?: ScheduleRecord, date?: string }} [options] */
  function openEditor(kind, { item, date = dayKey(new Date()) } = {}) {
    const alarm = kind === 'alarms';
    const nextMinute = new Date(Date.now() + 60000);
    editing = { kind, id: item?.id };
    $('editor-label').textContent = alarm ? '// ALARM' : '// TASK';
    $('editor-title').textContent = (item ? '编辑' : '新建') + (alarm ? '闹铃' : '任务');
    $('notes-field').hidden = alarm;
    $('item-title').value = item?.title || '';
    const modes = alarm
      ? [
          ['daily', '每天'],
          ['weekdays', '工作日（周一至周五）'],
        ]
      : [['yearly', '每年重复']];
    $('item-repeat').replaceChildren(
      new Option('仅一次', 'once'),
      ...modes.map(([value, label]) => new Option(label, value)),
    );
    $('item-repeat').value = item?.repeat || 'once';
    $('item-date').value = item?.date || (alarm ? dayKey(nextMinute) : date);
    $('item-time').value =
      item?.time || (alarm ? `${pad(nextMinute.getHours())}:${pad(nextMinute.getMinutes())}` : '');
    $('item-notes').value = item && 'notes' in item ? item.notes || '' : '';
    updateRepeat();
    setDialogError($('editor'), null);
    $('editor').showModal();
  }

  /** @param {RecordKind} kind @param {ScheduleRecord} item */
  function confirmDeletion(kind, item) {
    deleting = { action: 'delete', kind, id: item.id };
    $('confirm-text').textContent =
      item.repeat === 'yearly' ? `删除「${item.title}」的整个年度系列？` : `删除「${item.title}」？`;
    setDialogError($('confirm'), null);
    $('confirm').showModal();
  }

  function openSettings() {
    const state = getSnapshot();
    $('setting-startup').checked = state.startupEnabled;
    $('setting-startup').disabled = !state.startupAvailable;
    $('setting-daily').checked = state.settings.daily;
    $('setting-theme').value = state.settings.theme;
    setDialogError($('preferences'), null);
    $('preferences').showModal();
  }

  /** @param {() => ScheduleCommand} command */
  const bindSubmit = (dialogId, command) => bindDialogForm($(dialogId), () => api.change(command()));
  $('item-repeat').addEventListener('change', updateRepeat);
  $('settings').addEventListener('click', openSettings);
  $('preview').addEventListener('click', async () => {
    try {
      await api.preview();
    } catch (error) {
      setDialogError($('preferences'), error);
    }
  });

  bindSubmit('editor', () => {
    const repeat = $('item-repeat').value;
    const draft = { title: $('item-title').value, time: $('item-time').value, id: editing.id };
    if (editing.kind === 'alarms') {
      if (repeat !== 'once' && repeat !== 'daily' && repeat !== 'weekdays')
        throw new Error('请选择有效的闹铃重复方式。');
      const date = repeat === 'once' ? $('item-date').value : undefined;
      return { action: 'save', kind: 'alarms', item: { ...draft, date, repeat } };
    }
    if (repeat !== 'once' && repeat !== 'yearly') throw new Error('请选择有效的任务重复方式。');
    return {
      action: 'save',
      kind: 'tasks',
      item: { ...draft, repeat, date: $('item-date').value, notes: $('item-notes').value },
    };
  });
  bindSubmit('confirm', () => deleting);
  bindSubmit('preferences', () => {
    const theme = $('setting-theme').value;
    if (theme !== 'light' && theme !== 'dark') throw new Error('请选择有效的界面外观。');
    return {
      action: 'settings',
      startup: $('setting-startup').checked,
      daily: $('setting-daily').checked,
      theme,
    };
  });

  return { openEditor, confirmDeletion };
}
