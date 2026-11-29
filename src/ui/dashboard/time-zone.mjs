import { pad } from '../../domain/dates.cjs';
import { bindDialogForm, setDialogError } from '../shared/dialog-form.mjs';
import { $, escapeHtml } from '../shared/dom.mjs';
import { timeZoneLabel } from './time-zone-label.mjs';

function utcOffset(date) {
  const minutes = -date.getTimezoneOffset();
  return `UTC${minutes < 0 ? '−' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
}

export function timeZoneButton(zone, now) {
  const offset = utcOffset(now);
  const name = timeZoneLabel(zone);
  return `<button type="button" class="cut clock-zone" data-action="time-zone" aria-haspopup="dialog"
    aria-label="更改 Windows 时区" aria-describedby="clock-zone-current" title="${escapeHtml(`${offset} ${name}`)}">
    <span class="eyebrow">// TIME ZONE</span>
    <span class="clock-zone-value" id="clock-zone-current"><b class="number">${offset}</b><span>${escapeHtml(name)}</span></span>
    <span class="clock-zone-arrow" aria-hidden="true">›</span>
  </button>`;
}

/**
 * @param {import('../../shared/ipc-contract.js').TimekeeperBridge['timeZone']} api
 * @param {(zone: import('../../shared/ipc-contract.js').TimeZone) => void} showTimeZone
 */
export function bindTimeZoneDialog(api, showTimeZone) {
  const dialog = $('time-zone-dialog');
  const search = $('time-zone-search');
  const list = $('time-zone-list');
  const submit = $('time-zone-apply');
  const hint = $('time-zone-list-status');
  let request = 0,
    choices = [];

  function showChoices(preferred) {
    const terms = search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = choices.filter(({ name, id }) => {
      const text = `${name} ${id}`.toLocaleLowerCase();
      return terms.every((term) => text.includes(term));
    });
    list.replaceChildren(...matches.map(({ id, name }) => new Option(name, id)));
    list.value = preferred;
    submit.disabled = !list.value;
    hint.hidden = matches.length > 0;
    hint.textContent = '没有符合条件的时区。';
  }

  search.addEventListener('input', () => showChoices(list.value));
  list.addEventListener('change', () => {
    submit.disabled = !list.value;
  });
  dialog.addEventListener('close', () => {
    const button = document.querySelector('[data-action="time-zone"]');
    if (button instanceof HTMLElement) button.focus({ preventScroll: true });
  });

  bindDialogForm(dialog, async () => {
    search.disabled = list.disabled = true;
    try {
      showTimeZone(await api.set(list.value));
    } finally {
      search.disabled = list.disabled = false;
    }
  });

  return async function openTimeZone() {
    const id = ++request;
    search.value = '';
    list.replaceChildren();
    search.disabled = list.disabled = submit.disabled = true;
    hint.hidden = false;
    hint.textContent = '正在读取 Windows 时区…';
    setDialogError(dialog, null);
    dialog.showModal();
    try {
      const result = await api.list();
      if (request !== id || !dialog.open) return;
      choices = result.choices;
      showTimeZone(result.current);
      search.disabled = list.disabled = false;
      showChoices(result.current.id);
      search.focus();
    } catch (error) {
      if (request !== id || !dialog.open) return;
      hint.hidden = true;
      setDialogError(dialog, error);
    }
  };
}
