import { defaultOrientation, groupChildren, imageIdsOf, parentIdsOf } from '../../domain/mind-maps.cjs';

const nodeSize = { width: 188, text: 62, image: 154 };
const levelGap = 58;
const siblingGap = 28;

function groupSpan(branches) {
  return (
    branches.reduce((total, branch) => total + branch.span, 0) + Math.max(0, branches.length - 1) * siblingGap
  );
}

function branchPath(start, center, next, children, horizontal) {
  const spine = next - levelGap / 2;
  const point = (forward, across) => (horizontal ? `${forward} ${across}` : `${across} ${forward}`);
  const forward = horizontal ? 'H' : 'V';
  const across = horizontal ? 'V' : 'H';
  if (children.length === 1 && children[0] === center) return `M ${point(start, center)} ${forward} ${next}`;

  return [
    `M ${point(start, center)} ${forward} ${spine}`,
    `M ${point(spine, Math.min(center, children[0]))} ${across} ${Math.max(center, children.at(-1))}`,
    ...children.map((position) => `M ${point(spine, position)} ${forward} ${next}`),
  ].join(' ');
}

export function layoutMap(nodes, orientation = defaultOrientation) {
  const horizontal = orientation === 'horizontal';
  if (nodes.some((node) => parentIdsOf(node).length > 1)) return layoutJoinedMap(nodes, horizontal);
  const children = groupChildren(nodes);

  const levelSizes = [];
  function measure(node, depth) {
    const width = nodeSize.width;
    const height = imageIdsOf(node).length ? nodeSize.image : nodeSize.text;
    const forwardSize = horizontal ? width : height;
    const crossSize = horizontal ? height : width;
    levelSizes[depth] = Math.max(levelSizes[depth] ?? 0, forwardSize);
    const branches = (children.get(node.id) || []).map((child) => measure(child, depth + 1));
    return {
      node,
      width,
      height,
      forwardSize,
      crossSize,
      branches,
      span: Math.max(crossSize, groupSpan(branches)),
    };
  }

  const tree = measure(nodes[0], 0);
  let levelStart = 0;
  const levelStarts = levelSizes.map((size) => {
    const start = levelStart;
    levelStart += size + levelGap;
    return start;
  });

  const boxes = [];
  const edges = [];
  const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  function place(branch, depth, center) {
    const { node, width, height, forwardSize, crossSize, branches } = branch;
    const forwardStart = levelStarts[depth];
    const crossStart = center - crossSize / 2;
    const x = horizontal ? forwardStart : crossStart;
    const y = horizontal ? crossStart : forwardStart;
    boxes.push({ node, x, y, width, height });
    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x + width);
    bounds.top = Math.min(bounds.top, y);
    bounds.bottom = Math.max(bounds.bottom, y + height);

    if (!branches.length) return;
    let cursor = center - groupSpan(branches) / 2;
    const centers = branches.map((child) => {
      const position = cursor + child.span / 2;
      cursor += child.span + siblingGap;
      return position;
    });
    edges.push(branchPath(forwardStart + forwardSize, center, levelStarts[depth + 1], centers, horizontal));
    branches.forEach((child, index) => place(child, depth + 1, centers[index]));
  }

  place(tree, 0, 0);
  return { boxes, edges, bounds };
}

function layoutJoinedMap(nodes, horizontal) {
  const levels = [];
  const byId = new Map(
    nodes.map((node) => {
      const height = imageIdsOf(node).length ? nodeSize.image : nodeSize.text;
      return [
        node.id,
        {
          node,
          width: nodeSize.width,
          height,
          forwardSize: horizontal ? nodeSize.width : height,
          crossSize: horizontal ? height : nodeSize.width,
        },
      ];
    }),
  );

  function depthOf(box) {
    return (box.depth ??= Math.max(-1, ...parentIdsOf(box.node).map((id) => depthOf(byId.get(id)))) + 1);
  }
  for (const box of byId.values()) (levels[depthOf(box)] ??= []).push(box);

  let forward = 0;
  for (const level of levels) {
    for (const box of level) {
      const parents = parentIdsOf(box.node).map((id) => byId.get(id).center);
      box.desired = parents.length ? parents.reduce((sum, center) => sum + center, 0) / parents.length : 0;
    }
    level.sort((left, right) => left.desired - right.desired);
    let cursor = -Infinity;
    for (const box of level) {
      box.center = Math.max(box.desired, cursor + box.crossSize / 2);
      cursor = box.center + box.crossSize / 2 + siblingGap;
    }
    const shift = level.reduce((sum, box) => sum + box.desired - box.center, 0) / level.length;
    for (const box of level) {
      box.center = Math.round(box.center + shift);
      box.forward = forward;
      const cross = box.center - box.crossSize / 2;
      box.x = horizontal ? forward : cross;
      box.y = horizontal ? cross : forward;
    }
    forward += Math.max(...level.map((box) => box.forwardSize)) + levelGap;
  }

  const boxes = levels.flat();
  let crossMin = Math.min(...boxes.map((box) => box.center - box.crossSize / 2));
  const crossMax = Math.max(...boxes.map((box) => box.center + box.crossSize / 2));
  const edges = [];
  const children = groupChildren(nodes);
  for (const box of boxes) {
    const next = (children.get(box.node.id) || [])
      .filter((child) => parentIdsOf(child).length === 1)
      .map((child) => byId.get(child.id))
      .sort((a, b) => a.center - b.center);
    if (next.length)
      edges.push(
        branchPath(
          box.forward + box.forwardSize,
          box.center,
          next[0].forward,
          next.map((child) => child.center),
          horizontal,
        ),
      );
  }

  const point = (along, across) => (horizontal ? `${along} ${across}` : `${across} ${along}`);
  const moveForward = horizontal ? 'H' : 'V';
  const moveAcross = horizontal ? 'V' : 'H';
  for (const target of boxes) {
    const parents = parentIdsOf(target.node).map((id) => byId.get(id));
    if (parents.length < 2) continue;
    const spine = target.forward - levelGap / 2;
    const coordinates = [target.center];
    const paths = parents.map((parent) => {
      const start = `M ${point(parent.forward + parent.forwardSize, parent.center)}`;
      if (parent.depth === target.depth - 1) {
        coordinates.push(parent.center);
        return `${start} ${moveForward} ${spine}`;
      }
      // Keep connections that skip a level outside the intervening nodes.
      const lane = (crossMin -= 20);
      const exit = levels[parent.depth + 1][0].forward - levelGap / 2;
      coordinates.push(lane);
      return `${start} ${moveForward} ${exit} ${moveAcross} ${lane} ${moveForward} ${spine}`;
    });
    paths.push(
      `M ${point(spine, Math.min(...coordinates))} ${moveAcross} ${Math.max(...coordinates)}`,
      `M ${point(spine, target.center)} ${moveForward} ${target.forward}`,
    );
    edges.push(paths.join(' '));
  }
  const end = forward - levelGap;
  const bounds = horizontal
    ? { left: 0, right: end, top: crossMin, bottom: crossMax }
    : { left: crossMin, right: crossMax, top: 0, bottom: end };
  return { boxes, edges, bounds };
}
