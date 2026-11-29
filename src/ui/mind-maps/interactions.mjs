import { descendants, imageIdsOf, limits, parentIdsOf, removedBranch } from '../../domain/mind-maps.cjs';
import { eventButton, escapeHtml } from '../shared/dom.mjs';
import { bindDialogForm, setDialogError } from '../shared/dialog-form.mjs';
import { orientationOf } from './canvas.mjs';
import { prepareImage } from './images.mjs';

/** @typedef {import('../../shared/ipc-contract.js').MindMapCommand} MindMapCommand */
/** @typedef {import('../../shared/ipc-contract.js').MindMap} MindMap */
/** @typedef {import('../../shared/ipc-contract.js').MindMapNode} MindMapNode */
/** @typedef {{mapId: string, nodeId: string}} NodeContext */
/**
 * @typedef {{
 *   current: () => MindMap | null,
 *   context: () => NodeContext,
 *   selected: () => MindMapNode | undefined,
 *   selection: () => Set<string>,
 *   change: (command: MindMapCommand) => Promise<void>,
 *   load: (id?: string) => Promise<void>,
 *   addImages: (target: NodeContext, prepare: () => Promise<string[]>) => Promise<void>,
 *   selectNode: (id: string, event: MouseEvent) => void,
 *   toggleSelection: () => void,
 *   clearSelection: () => void,
 *   isPending: () => boolean
 * }} MapController
 */
/**
 * @typedef {{action: 'create-map'} |
 * (NodeContext & {action: 'add-node'; parentIds?: string[]}) |
 * (NodeContext & {action: 'edit-node' | 'delete-node' | 'delete-map'})} MapForm
 */

/** @param {MindMapNode} node @param {MindMapNode[]} parents */
function nodeFields(node, parents = []) {
  const title = `<label>名称<input name="title" type="text" required maxlength="${limits.title}"
    value="${escapeHtml(node?.title)}"></label>`;
  const notes = `<label>备注<textarea name="notes" rows="4" maxlength="${limits.notes}">${escapeHtml(node?.notes)}</textarea></label>`;
  const parent = parents.length
    ? `<label>${parentIdsOf(node).length > 1 ? '主要上级节点' : '上级节点'}<select name="parentId">${parents
        .map(
          (item) =>
            `<option value="${escapeHtml(item.id)}" ${node.parentId === item.id ? 'selected' : ''}>${escapeHtml(item.title)}</option>`,
        )
        .join('')}</select></label>`
    : '';
  return title + notes + parent;
}

/** @param {MapController} controller */
export function bindMapInteractions(root, renderer, canvas, gallery, controller) {
  const { get, status, showEmpty } = renderer;
  const { current, context, selected, selection, change, load } = controller;
  const dialog = get('dialog');
  const fileInput = get('file');
  /** @type {MapForm} */
  let dialogCommand;
  /** @type {NodeContext} */
  let imageTarget;

  /** @param {MapForm} command */
  function openForm(label, title, fields, command, submitLabel = '保存', kind = 'primary') {
    dialogCommand = command;
    get('dialog-label').textContent = '// ' + label;
    dialog.querySelector('h2').textContent = title;
    get('fields').innerHTML = fields;
    const submit = dialog.querySelector('[type="submit"]');
    submit.textContent = submitLabel;
    submit.className = `cut ${kind}`;
    setDialogError(dialog, null);
    dialog.showModal();
    (get('fields').querySelector('input') || dialog.querySelector('.dialog-actions [data-close]')).focus();
  }

  /** @param {'edit-node' | 'add-node'} action */
  function editNode(action) {
    const node = action === 'edit-node' ? selected() : null;
    const map = current();
    const blocked = node?.parentId ? descendants(map.nodes, node.id) : null;
    const parents = blocked ? map.nodes.filter((item) => !blocked.has(item.id)) : [];
    openForm('NODE', node ? '编辑节点' : '添加子节点', nodeFields(node, parents), { action, ...context() });
  }

  /** @param {'delete-map' | 'delete-node'} action */
  function confirmDelete(action) {
    const node = selected();
    const map = current();
    const count = action === 'delete-map' ? map.nodes.length : removedBranch(map.nodes, node.id).size;
    const title = action === 'delete-map' ? '删除导图' : '删除分支';
    openForm(
      'DELETE',
      title,
      `<p class="warning-message">确定删除「${escapeHtml(node.title)}」？将删除 ${count} 个节点及其图片。</p>`,
      { action, ...context() },
      '删除',
      'danger',
    );
  }

  /** @param {HTMLFormElement} form @returns {MindMapCommand} */
  function readCommand(form) {
    const { action } = dialogCommand;
    if (action === 'delete-map' || action === 'delete-node') return { ...dialogCommand, action };
    const fields = new FormData(form);
    const title = String(fields.get('title') ?? '');
    if (action === 'create-map') return { action, title };
    const notes = String(fields.get('notes') ?? '');
    if (action === 'add-node') return { ...dialogCommand, title, notes };
    const parentId = fields.get('parentId');
    return {
      ...dialogCommand,
      action,
      title,
      notes,
      parentId: typeof parentId === 'string' ? parentId : undefined,
    };
  }

  bindDialogForm(dialog, async (form) => {
    await change(readCommand(form));
    dialog.addEventListener(
      'close',
      () => {
        if (!canvas.focusSelected())
          root.querySelector('[data-map-action="create-map"]')?.focus({ preventScroll: true });
      },
      { once: true },
    );
  });

  const actions = {
    'create-map': () =>
      openForm(
        'NEW MAP',
        '新建导图',
        `<label>中心主题<input name="title" type="text" required maxlength="${limits.title}"></label>`,
        { action: 'create-map' },
        '创建',
      ),
    'select-map': (id) => {
      if (current()?.id === id) return;
      return load(id).then(() =>
        get('list').querySelector('[aria-current="true"]')?.focus({ preventScroll: true }),
      );
    },
    'select-node': controller.selectNode,
    'toggle-selection': controller.toggleSelection,
    'clear-selection': () => {
      controller.clearSelection();
      get('select-mode').focus();
    },
    'set-orientation': (orientation) => {
      if (
        (orientation === 'horizontal' || orientation === 'vertical') &&
        orientation !== orientationOf(current())
      )
        return change({ action: 'set-orientation', ...context(), orientation });
    },
    'add-node': () => editNode('add-node'),
    'add-joined-node': () => {
      const ids = selection();
      if (ids.size < 2) return;
      const parentIds = current()
        .nodes.filter((node) => ids.has(node.id))
        .map((node) => node.id);
      openForm(
        'NODE',
        '新建共同下游节点',
        nodeFields(undefined),
        { action: 'add-node', ...context(), parentIds },
        '创建',
      );
    },
    'edit-node': () => editNode('edit-node'),
    'delete-map': () => confirmDelete('delete-map'),
    'delete-node': () => confirmDelete('delete-node'),
    'pick-image': () => {
      imageTarget = context();
      fileInput.click();
    },
    'remove-image': (imageId) => change({ action: 'remove-image', ...context(), imageId }),
    'view-image': (id) => gallery.open(current().id, selected(), id),
    'previous-image': () => gallery.step(-1),
    'next-image': () => gallery.step(1),
    'zoom-in': canvas.zoomIn,
    'zoom-out': canvas.zoomOut,
    fit: canvas.fit,
    retry: () => load().catch(showEmpty),
  };

  root.addEventListener('click', async (event) => {
    const button = eventButton(event, '[data-map-action]');
    if (!button || controller.isPending() || !Object.hasOwn(actions, button.dataset.mapAction)) return;
    try {
      await actions[button.dataset.mapAction](button.dataset.id, event);
    } catch (error) {
      status(error);
    }
  });

  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (!files.length) return;
    const target = imageTarget;
    controller
      .addImages(target, async () => {
        const map = current();
        const node = map?.nodes.find((node) => node.id === target.nodeId);
        if (!node || map.id !== target.mapId) throw new Error('所选节点已变更，请重新添加图片。');
        if (imageIdsOf(node).length + files.length > limits.images) {
          throw new Error(`每个节点最多可添加 ${limits.images} 张图片。`);
        }
        const images = [];
        for (const file of files) images.push(await prepareImage(file));
        return images;
      })
      .catch(status);
  });
}
