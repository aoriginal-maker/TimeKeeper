const { imageIdsOf, limits, mapOrientations, parentIdsOf } = require('../domain/mind-maps.cjs');

const isId = (value) => typeof value === 'string' && value.length > 0;
const isImageId = (value) => typeof value === 'string' && /^[a-f\d-]{36}$/i.test(value);
const unique = (values) => new Set(values).size === values.length;
const matchesFirst = (list, first) => list === undefined || (Array.isArray(list) && list[0] === first);

function validImages(node) {
  if ((node.imageId != null && !isImageId(node.imageId)) || !matchesFirst(node.imageIds, node.imageId)) {
    return false;
  }
  const images = imageIdsOf(node);
  return images.length <= limits.images && images.every(isImageId) && unique(images);
}

function validNode(node) {
  return (
    isId(node?.id) &&
    typeof node.title === 'string' &&
    (node.notes === undefined || typeof node.notes === 'string') &&
    (node.parentId === null || isId(node.parentId)) &&
    matchesFirst(node.parentIds, node.parentId) &&
    validImages(node)
  );
}

function validGraph(nodes) {
  const ids = new Set(nodes.map((node) => node.id));
  const [root, ...branches] = nodes;
  if (ids.size !== nodes.length || parentIdsOf(root).length) return false;

  const links = branches.map((node) => ({ id: node.id, parents: parentIdsOf(node) }));
  if (
    !links.every(({ parents }) => parents.length && unique(parents) && parents.every((id) => ids.has(id)))
  ) {
    return false;
  }
  const reachable = new Set([root.id]);
  while (reachable.size < nodes.length) {
    const previousSize = reachable.size;
    for (const { id, parents } of links) {
      if (parents.every((parent) => reachable.has(parent))) reachable.add(id);
    }
    if (reachable.size === previousSize) return false;
  }
  return true;
}

function validMap(map) {
  return (
    isId(map?.id) &&
    Array.isArray(map.nodes) &&
    map.nodes.length > 0 &&
    map.nodes.length <= limits.nodes &&
    (map.orientation === undefined || mapOrientations.includes(map.orientation)) &&
    map.nodes.every(validNode) &&
    validGraph(map.nodes)
  );
}

const validLibrary = (state) =>
  state?.version === 1 &&
  Array.isArray(state.maps) &&
  state.maps.every(validMap) &&
  unique(state.maps.map((map) => map.id));

module.exports = { isImageId, validLibrary };
