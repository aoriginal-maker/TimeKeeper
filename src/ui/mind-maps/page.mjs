import { createMapCanvas, orientationOf } from './canvas.mjs';
import { bindGallery, createImageLoader } from './gallery.mjs';
import { bindMapInteractions } from './interactions.mjs';
import { createMindMapRenderer } from './render.mjs';

/** @typedef {import('../../shared/ipc-contract.js').MindMapSnapshot} MindMapSnapshot */
/** @typedef {MindMapSnapshot & { selectedId?: string | null }} PageSnapshot */
/** @param {string} [id] */
const singleSelection = (id) => ({ id, ids: new Set(id ? [id] : []), mode: false });

/** @param {import('../../shared/ipc-contract.js').TimekeeperBridge['mindMaps']} api */
export function createMindMapsPage(root, api) {
  let started = false;
  let pending = false;
  /** @type {MindMapSnapshot} */
  let library = { maps: [], map: null, problem: '' };
  let selection = singleSelection(undefined);
  const pictures = createImageLoader(api);
  const renderer = createMindMapRenderer(root, pictures);
  const canvas = createMapCanvas(renderer.get, pictures);
  const gallery = bindGallery(renderer.get, pictures);

  /** @param {PageSnapshot} result */
  function display(result, preserveSelection) {
    const previous = library.map;
    const refit = result.map?.id !== previous?.id || orientationOf(result.map) !== orientationOf(previous);
    library = result;
    if (!preserveSelection) selection = singleSelection(result.selectedId ?? result.map?.nodes[0].id);
    renderer.render(library, selection);
    canvas.render(library.map, selection.ids, refit);
    if (result.problem) renderer.status({ message: result.problem });
    if (!refit && result.selectedId) canvas.reveal(selection.id);
  }

  /** @param {() => Promise<PageSnapshot>} operation */
  async function run(operation, preserveSelection = false) {
    if (pending) throw new Error('正在处理上一项操作，请稍候。');
    pending = true;
    renderer.status(null);
    try {
      display(await operation(), preserveSelection);
    } finally {
      pending = false;
    }
  }

  function updateSelection(next) {
    selection = next;
    canvas.markSelected(selection.ids);
    renderer.renderSelection(library.map, selection);
  }

  const load = (id) => run(() => api.snapshot(id));
  bindMapInteractions(root, renderer, canvas, gallery, {
    load,
    change: (command) => run(() => api.change(command), command.action === 'set-orientation'),
    addImages: (target, prepare) =>
      run(async () => api.change({ action: 'add-images', ...target, images: await prepare() })),
    current: () => library.map,
    context: () => ({ mapId: library.map.id, nodeId: selection.id }),
    selected: () => library.map?.nodes.find((node) => node.id === selection.id),
    selection: () => selection.ids,
    isPending: () => pending,
    selectNode(id, event) {
      if (!library.map.nodes.some((node) => node.id === id)) return;
      if (!selection.mode && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        updateSelection(singleSelection(id));
        return;
      }
      const ids = new Set(selection.ids);
      if (!ids.delete(id)) ids.add(id);
      updateSelection({ ...selection, ids, id: [...ids].at(-1) });
    },
    toggleSelection() {
      updateSelection(
        selection.mode
          ? singleSelection(selection.id ?? library.map.nodes[0].id)
          : { ...selection, mode: true },
      );
    },
    clearSelection: () => updateSelection({ ...singleSelection(undefined), mode: true }),
  });

  return {
    show() {
      if (started) return;
      started = true;
      load().catch(renderer.showEmpty);
    },
  };
}
