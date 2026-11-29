import { orientationOf } from './canvas.mjs';
import { inspector, mapList, selectionInspector, workspace } from './view.mjs';

export function createMindMapRenderer(root, pictures) {
  root.innerHTML = workspace();
  const get = (key) => root.querySelector(`[data-map-${key}]`);
  const details = get('inspector');

  function status(error) {
    get('status').textContent = error?.message || '';
    get('status').hidden = !error;
  }

  function showEmpty(error = undefined) {
    const title = get('empty-title');
    title.textContent = error ? '无法打开导图库' : '还没有思维导图';
    title.classList.toggle('warning-message', Boolean(error));
    get('empty-symbol').hidden = Boolean(error);
    get('empty-text').textContent = error ? error.message : '新建中心主题，即可添加分支、备注和图片。';
    get('empty-create').hidden = Boolean(error);
    get('retry').hidden = !error;
  }

  function renderSelection(map, selection) {
    get('select-mode').setAttribute('aria-pressed', String(selection.mode));
    pictures.clear(details);
    if (!map) {
      details.replaceChildren();
      return;
    }
    const nodes = map.nodes.filter((node) => selection.ids.has(node.id));
    details.innerHTML =
      selection.mode || nodes.length !== 1 ? selectionInspector(nodes) : inspector(nodes[0], map);
    pictures.watch(details, map.id);
  }

  function render({ maps, map }, selection) {
    get('count').textContent = `${maps.length} 张`;
    get('list').innerHTML = mapList(maps, map?.id);
    get('library-empty').hidden = maps.length > 0;
    get('title').textContent = map?.nodes[0].title ?? '画布';
    get('total').textContent = map ? `${map.nodes.length} 个节点` : '';
    for (const key of ['viewport', 'tools', 'tools-head', 'inspector']) get(key).hidden = !map;
    for (const button of get('orientation').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.id === orientationOf(map)));
    }
    get('empty').hidden = Boolean(map);
    root.classList.toggle('has-map', Boolean(map));
    if (!map) showEmpty();
    renderSelection(map, selection);
  }

  return { get, render, renderSelection, showEmpty, status };
}
