/**
 * @typedef {{
 *   'time-zone-dialog': HTMLDialogElement, editor: HTMLDialogElement, confirm: HTMLDialogElement,
 *   preferences: HTMLDialogElement, 'time-zone-apply': HTMLButtonElement, 'time-zone-list': HTMLSelectElement,
 *   'time-zone-search': HTMLInputElement, 'item-title': HTMLInputElement, 'item-time': HTMLInputElement,
 *   'item-date': HTMLInputElement, 'item-repeat': HTMLSelectElement, 'item-notes': HTMLTextAreaElement,
 *   'setting-startup': HTMLInputElement, 'setting-daily': HTMLInputElement, 'setting-theme': HTMLSelectElement,
 *   dial: HTMLCanvasElement
 * }} ElementById
 */

/** @template {string} ID @param {ID} id @returns {ID extends keyof ElementById ? ElementById[ID] : HTMLElement} */
export const $ = (id) =>
  /** @type {ID extends keyof ElementById ? ElementById[ID] : HTMLElement} */ (document.getElementById(id));

/** @param {Event} event @param {string} selector */
export function eventButton(event, selector) {
  const target = event.target instanceof Element ? event.target.closest(selector) : null;
  return target instanceof HTMLButtonElement ? target : null;
}
export const escapeHtml = (text) =>
  String(text ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
