import { escapeHtml, eventButton } from './dom.mjs';

function shortcutRow({ label, id }) {
  const name = escapeHtml(label);
  const token = escapeHtml(id);
  return `<li><button type="button" class="cut shortcut-open" data-shortcut-open="${token}">
    <span>${name}</span><span aria-hidden="true">↗</span></button>
    <button type="button" class="cut danger shortcut-remove" data-shortcut-remove="${token}"
      aria-label="移除快捷入口 ${name}">×</button></li>`;
}

/** @param {HTMLElement} root @param {import('../../shared/ipc-contract.js').TimekeeperBridge['shortcuts']} api */
export function bindShortcuts(root, api, report) {
  /** @type {import('../../shared/ipc-contract.js').ShortcutSnapshot} */
  let state = { items: [], warning: '' };
  let pending = false;
  const rendered = new WeakSet();

  function render(force = false) {
    for (const host of root.querySelectorAll('[data-shortcuts]')) {
      if (!force && rendered.has(host)) continue;
      rendered.add(host);
      const items = state.items.filter(({ group }) => group === host.getAttribute('data-shortcuts'));
      const warning = state.warning ? `<p class="warning-message">${escapeHtml(state.warning)}</p>` : '';
      const list = items.length
        ? `<ul class="shortcut-list">${items.map(shortcutRow).join('')}</ul>`
        : '<p class="shortcut-empty">还没有添加快捷入口。</p>';
      host.innerHTML =
        warning + list + '<button type="button" class="cut" data-shortcut-add>添加快捷入口</button>';
    }
  }

  root.addEventListener('click', async (event) => {
    const button = eventButton(event, '[data-shortcut-add], [data-shortcut-open], [data-shortcut-remove]');
    if (!button || pending) return;
    const host = button.closest('[data-shortcuts]');
    pending = true;
    button.disabled = true;
    try {
      const { shortcutOpen, shortcutRemove } = button.dataset;
      if (shortcutOpen) {
        await api.launch(shortcutOpen);
        return;
      }
      const group = host.getAttribute('data-shortcuts');
      if (group !== 'quick' && group !== 'accelerators' && group !== 'agents') return;
      state = await api.change(
        shortcutRemove ? { action: 'remove', id: shortcutRemove } : { action: 'add', group },
      );
      render(true);
      const addButton = host.querySelector('[data-shortcut-add]');
      if (host.isConnected && addButton instanceof HTMLButtonElement) {
        addButton.focus({ preventScroll: true });
      }
    } catch (error) {
      report(error.message);
    } finally {
      pending = false;
      button.disabled = false;
    }
  });

  api
    .snapshot()
    .then((snapshot) => {
      state = snapshot;
      render(true);
    })
    .catch((error) => report(error.message));

  return render;
}
