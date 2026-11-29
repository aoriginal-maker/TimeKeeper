const { randomUUID } = require('node:crypto');
const { applyRecordCommand } = require('../domain/records.cjs');
const { advance, visibleAlerts, applyAlertAction } = require('../domain/reminders.cjs');

function applySettings(state, { theme, daily, startup }) {
  if (!['light', 'dark'].includes(theme) || typeof daily !== 'boolean' || typeof startup !== 'boolean') {
    throw new Error('设置无效。');
  }
  state.settings = { ...state.settings, theme, daily, startup };
  if (!daily) state.alerts = state.alerts.filter((alert) => alert.kind !== 'daily');
}

function createScheduleService({
  repository,
  startup,
  now = () => new Date(),
  newId = randomUUID,
  logError = console.error,
}) {
  let state = repository.load();
  let preview = null;
  let problem = '';

  function commit(candidate) {
    repository.save(candidate);
    state = candidate;
    problem = '';
  }

  function commitSettings(candidate) {
    const before = startup.available && startup.isEnabled();
    if (!startup.available || before === candidate.settings.startup) return commit(candidate);

    startup.setEnabled(candidate.settings.startup);
    try {
      commit(candidate);
    } catch (error) {
      try {
        startup.setEnabled(before);
      } catch (rollbackError) {
        logError(rollbackError);
      }
      throw error;
    }
  }

  function initialize() {
    if (!startup.available || state.settings.startup !== null || repository.getProblem?.()) return;
    try {
      commit({ ...state, settings: { ...state.settings, startup: startup.isEnabled() } });
    } catch (error) {
      logError(error);
    }
  }

  /** @returns {import('../shared/ipc-contract.js').ScheduleSnapshot} */
  function snapshot() {
    return {
      alarms: state.alarms,
      tasks: state.tasks,
      settings: state.settings,
      problem: problem || repository.getProblem?.() || '',
      startupAvailable: startup.available,
      startupEnabled: startup.available && startup.isEnabled(),
    };
  }

  function advanceIfAwake(candidate, time, dailyAllowed) {
    return dailyAllowed === null ? candidate : advance(candidate, time, dailyAllowed, newId);
  }

  function tick(dailyAllowed) {
    if (repository.needsManualSave?.()) return false;
    const next = advanceIfAwake(state, now(), dailyAllowed);
    if (next === state) return false;
    commit(next);
    return true;
  }

  /** @param {import('../shared/ipc-contract.js').ScheduleCommand} command */
  function change(command, dailyAllowed) {
    const time = now();
    const candidate = structuredClone(state);
    if (command?.action === 'settings') {
      applySettings(candidate, command);
      commitSettings(advanceIfAwake(candidate, time, dailyAllowed));
    } else {
      if (!command) throw new Error('操作无效。');
      applyRecordCommand(candidate, command, time.getTime(), newId);
      commit(advanceIfAwake(candidate, time, dailyAllowed));
    }
  }

  /** @returns {import('../shared/ipc-contract.js').AlertSnapshot} */
  function alerts() {
    const entries = visibleAlerts(state, now());
    if (preview) entries.push(preview);
    return { theme: state.settings.theme, alerts: entries };
  }

  function previewReminder() {
    preview = { id: newId(), kind: 'preview' };
  }

  /** @param {import('../shared/ipc-contract.js').AlertCommand} [command] */
  function actOnAlert(command) {
    if (!command) return null;
    const { id, action } = command;
    const time = now();
    const alert = preview?.id === id ? preview : visibleAlerts(state, time).find((entry) => entry.id === id);
    if (!alert) return null;
    if (alert.kind === 'preview') {
      preview = null;
      return {};
    }
    const candidate = structuredClone(state);
    const route = applyAlertAction(candidate, alert, action, time.getTime());
    commit(candidate);
    return { route };
  }

  function reportProblem(error) {
    const message = '无法保存提醒数据。请检查磁盘空间和数据文件的权限。';
    if (problem === message) return false;
    logError(error);
    problem = message;
    return true;
  }

  return { initialize, snapshot, tick, change, alerts, previewReminder, actOnAlert, reportProblem };
}

module.exports = { createScheduleService };
