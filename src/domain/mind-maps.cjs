const { cleanText } = require('./text.cjs');
const limits = { title: 80, notes: 2000, nodes: 300, images: 12, imageBytes: 1024 * 1024 };
const mapOrientations = ['horizontal', 'vertical'];
const defaultOrientation = 'horizontal';
const parentIdsOf = (node) => node.parentIds ?? (node.parentId === null ? [] : [node.parentId]);
const imageIdsOf = (node) => node.imageIds ?? (node.imageId ? [node.imageId] : []);

function setParents(node, parentIds) {
  node.parentId = parentIds[0] ?? null;
  if (parentIds.length > 1) node.parentIds = parentIds;
  else delete node.parentIds;
}

function setImages(node, imageIds) {
  if (imageIds.length > limits.images) throw new Error(`每个节点最多可添加 ${limits.images} 张图片。`);
  node.imageId = imageIds[0] ?? null;
  if (imageIds.length > 1) node.imageIds = imageIds;
  else delete node.imageIds;
}

function titleOf(value) {
  const title = cleanText(value, limits.title);
  if (!title) throw new Error('请输入名称。');
  return title;
}

function groupChildren(nodes) {
  const children = new Map();
  for (const node of nodes) {
    for (const id of parentIdsOf(node)) {
      if (!children.has(id)) children.set(id, []);
      children.get(id).push(node);
    }
  }
  return children;
}

function descendants(nodes, id, excluded) {
  const children = groupChildren(nodes);
  const ids = new Set([id]);
  for (const current of ids) {
    for (const child of children.get(current) || []) {
      if (child.id !== excluded) ids.add(child.id);
    }
  }
  return ids;
}

function removedBranch(nodes, id) {
  const retained = descendants(nodes, nodes[0].id, id);
  return new Set(nodes.filter((node) => !retained.has(node.id)).map((node) => node.id));
}

function findMap(state, id) {
  const map = state.maps.find((item) => item.id === id);
  if (!map) throw new Error('这张导图已不存在。');
  return map;
}

function makeNode(id, parentId, { title, notes = '' }) {
  return {
    id,
    parentId,
    title: titleOf(title),
    notes: cleanText(notes, limits.notes),
    imageId: null,
  };
}

function createMap(state, command, newId, now) {
  const id = newId();
  const root = makeNode(newId(), null, { title: command.title });
  state.maps.unshift({ id, nodes: [root], orientation: defaultOrientation, updatedAt: now });
  return { mapId: id, selectedId: root.id };
}

function deleteMap(state, map) {
  state.maps = state.maps.filter((item) => item !== map);
  return { mapId: state.maps[0]?.id ?? null, selectedId: null };
}

function setOrientation(map, { orientation, nodeId }) {
  if (!mapOrientations.includes(orientation)) throw new Error('请选择有效的导图布局。');
  map.orientation = orientation;
  return map.nodes.find((item) => item.id === nodeId)?.id ?? null;
}

function addNode(map, node, { parentIds, title, notes }, newId) {
  if (map.nodes.length >= limits.nodes) throw new Error(`一张导图最多有 ${limits.nodes} 个节点。`);
  const upstream = Array.isArray(parentIds) ? [...new Set(parentIds)] : [node.id];
  const existing = new Set(map.nodes.map((item) => item.id));
  if (!upstream.includes(node.id) || upstream.some((id) => !existing.has(id))) {
    throw new Error('所选上级节点已变更，请重新选择。');
  }
  const child = makeNode(newId(), node.id, { title, notes });
  setParents(child, upstream);
  map.nodes.push(child);
  return child.id;
}

function editNode(map, node, { parentId, title, notes }) {
  const nextTitle = titleOf(title);
  if (node.parentId !== null && parentId !== undefined && parentId !== node.parentId) {
    if (!map.nodes.some((item) => item.id === parentId) || descendants(map.nodes, node.id).has(parentId)) {
      throw new Error('请选择当前分支以外的上级节点。');
    }
    setParents(node, [...new Set([parentId, ...parentIdsOf(node).slice(1)])]);
  }
  Object.assign(node, { title: nextTitle, notes: cleanText(notes, limits.notes) });
}

function deleteNode(map, node) {
  if (node.parentId === null) throw new Error('中心主题只能随整张导图删除。');
  const branch = removedBranch(map.nodes, node.id);
  map.nodes = map.nodes.filter((item) => !branch.has(item.id));
  for (const item of map.nodes)
    setParents(
      item,
      parentIdsOf(item).filter((id) => !branch.has(id)),
    );
  return node.parentId;
}

function attachImages(node, newImages, replaceCover) {
  if (!newImages.length) throw new Error('图片无效。');
  const existing = imageIdsOf(node);
  setImages(node, replaceCover ? [...newImages, ...existing.slice(1)] : [...existing, ...newImages]);
}

function removeImage(node, imageId) {
  const ids = imageIdsOf(node);
  const target = imageId ?? ids[0];
  if (imageId && !ids.includes(imageId)) throw new Error('图片已不存在。');
  setImages(
    node,
    ids.filter((id) => id !== target),
  );
}

const nodeActions = {
  'add-node': ({ map, node, command, newId }) => addNode(map, node, command, newId),
  'edit-node': ({ map, node, command }) => editNode(map, node, command),
  'delete-node': ({ map, node }) => deleteNode(map, node),
  'set-image': ({ node, newImages }) => attachImages(node, newImages, true),
  'add-images': ({ node, newImages }) => attachImages(node, newImages, false),
  'remove-image': ({ node, command }) => removeImage(node, command.imageId),
};

function changeMap(state, command, newId, now, newImages = []) {
  const { action, mapId, nodeId } = command || {};
  if (action === 'create-map') return createMap(state, command, newId, now);
  const map = findMap(state, mapId);
  if (action === 'delete-map') return deleteMap(state, map);

  let selectedId;
  if (action === 'set-orientation') {
    selectedId = setOrientation(map, command);
  } else {
    const node = map.nodes.find((item) => item.id === nodeId);
    if (!node) throw new Error('这个节点已不存在。');
    if (!Object.hasOwn(nodeActions, action)) throw new Error('导图操作无效。');
    selectedId = nodeActions[action]({ map, node, command, newId, newImages }) ?? node.id;
  }
  map.updatedAt = now;
  return { mapId, selectedId };
}

function summarizeMaps(state) {
  return state.maps.map(({ id, nodes, updatedAt }) => ({
    id,
    title: nodes[0].title,
    updatedAt,
    count: nodes.length,
  }));
}

module.exports = {
  changeMap,
  defaultOrientation,
  descendants,
  findMap,
  groupChildren,
  imageIdsOf,
  limits,
  mapOrientations,
  parentIdsOf,
  removedBranch,
  summarizeMaps,
};
