import { heading, boardHeading } from '../dashboard/components.mjs';
import { prepareImage } from '../mind-maps/images.mjs';
import { eventButton } from '../shared/dom.mjs';
import { bindSketch } from './sketch.mjs';

const pictureKey = 'workbench.picture.v1';

function editorControls(id, label) {
  return `<div class="wb-editor"><button class="cut" data-editor="${id}" data-command="open">${label} ↗</button>
    <button class="cut primary" data-editor="${id}" data-command="import">导入到 ${label}</button></div>`;
}

function bindPicture(root, report) {
  const picker = root.querySelector('[data-picture-file]');
  const image = root.querySelector('[data-picture]');
  const placeholder = root.querySelector('[data-picture-empty]');
  const choose = root.querySelector('[data-choose-picture]');
  function display(url) {
    if (url) image.src = url;
    image.hidden = !url;
    placeholder.hidden = !!url;
    choose.textContent = url ? '更换图片' : '选择图片';
  }
  display(localStorage.getItem(pictureKey));
  choose.addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    if (!file) return;
    choose.disabled = true;
    try {
      const url = 'data:image/webp;base64,' + (await prepareImage(file));
      localStorage.setItem(pictureKey, url);
      display(url);
    } catch (error) {
      report('图片未能保存。' + error.message);
    } finally {
      choose.disabled = false;
      picker.value = '';
    }
  });
}

/** @param {HTMLElement} root @param {import('../../shared/ipc-contract.js').TimekeeperBridge} api */
export function mountWorkbench(root, api) {
  root.innerHTML =
    heading('WORKBENCH', '工作台') +
    `<div class="wb-layout">
    <aside class="board wb-agents">${boardHeading('AGENTS', 'AI 助手')}
      <div class="shortcut-panel" data-shortcuts="agents"></div></aside>
    <section class="board wb-sketch">${boardHeading('SKETCH', '草图', '<div class="actions"><button class="cut" data-undo>撤销</button><button class="cut" data-redo>重做</button></div>')}
      <svg data-sheet viewBox="0 0 1000 700" preserveAspectRatio="none" aria-label="自由画板"></svg></section>
    <aside class="board wb-picture">${boardHeading('GALLERY', '今日的大白龙')}
      <div class="wb-frame"><p data-picture-empty>从电脑中选择一张图片展示。</p><img data-picture alt="我选择的展示图片" hidden></div>
      <div class="wb-picture-controls"><button class="cut" data-choose-picture>选择图片</button>
      <input type="file" accept="image/png,image/jpeg,image/webp" data-picture-file hidden></div></aside>
    <section class="board wb-editors">${boardHeading('EDITORS', '编程软件')}
      <div class="wb-editor-list">${editorControls('vscode', 'VS Code')}${editorControls('iar', 'IAR')}</div></section>
    </div><p class="wb-status" role="status" hidden></p>`;
  const status = /** @type {HTMLElement} */ (root.querySelector('.wb-status'));
  function message(text, failed = true) {
    status.textContent = text;
    status.hidden = !text;
    status.classList.toggle('warning-message', failed);
  }
  bindSketch(root, message);
  bindPicture(root, message);
  root.addEventListener('click', async (event) => {
    const button = eventButton(event, '[data-editor]');
    if (!button || button.disabled) return;
    button.disabled = true;
    message('');
    const { editor, command } = button.dataset;
    try {
      if ((editor === 'iar' || editor === 'vscode') && (command === 'import' || command === 'open')) {
        const project = await api.workbench({ editor, action: command });
        if (project) message('已打开 ' + project, false);
      }
    } catch (error) {
      message(error.message);
    } finally {
      button.disabled = false;
    }
  });
}
