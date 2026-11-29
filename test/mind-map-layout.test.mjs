import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutMap } from '../src/ui/mind-maps/layout.mjs';

const nodes = [
  { id: 'root', parentId: null },
  { id: 'power', parentId: 'root' },
  { id: 'magnetism', parentId: 'root', imageId: 'photo' },
  { id: 'field', parentId: 'magnetism' },
];

test('horizontal layout fans out from one shared spine with right-angle branches', () => {
  const { boxes, bounds, edges } = layoutMap(nodes);
  const [root, power, magnetism, field] = boxes;
  assert.equal(power.x, magnetism.x);
  assert.ok(root.x + root.width < power.x && magnetism.x + magnetism.width < field.x);
  assert.ok(power.y + power.height < magnetism.y);
  assert.equal(edges[0], 'M 188 0 H 217 M 217 -91 V 45 M 217 -91 H 246 M 217 45 H 246');
  assert.equal(bounds.right, field.x + field.width);
});

test('vertical layout leaves room in each level for its tallest image node', () => {
  const { boxes, bounds, edges } = layoutMap(nodes, 'vertical');
  const [root, power, magnetism, field] = boxes;
  assert.ok(root.y + root.height < power.y);
  assert.equal(power.y, magnetism.y);
  assert.ok(power.x + power.width < magnetism.x);
  assert.ok(magnetism.y + magnetism.height < field.y);
  assert.equal(edges[0], 'M 0 62 V 91 M -108 91 H 108 M -108 91 V 120 M 108 91 V 120');
  assert.equal(bounds.bottom, field.y + field.height);
});

test('parallel branches converge on a single node in both orientations', () => {
  const graph = [
    { id: 'root', parentId: null },
    { id: 'a', parentId: 'root' },
    { id: 'b', parentId: 'root' },
    { id: 'join', parentId: 'a', parentIds: ['a', 'b'] },
  ];
  for (const orientation of ['horizontal', 'vertical']) {
    const { boxes, edges } = layoutMap(graph, orientation);
    const [, a, b, join] = boxes;
    const axis = orientation === 'horizontal' ? 'x' : 'y';
    assert.equal(boxes.length, 4);
    assert.equal(a[axis], b[axis]);
    assert.ok(join[axis] > a[axis]);
    assert.equal(edges.length, 2);
    assert.equal(edges[1].split('M ').length - 1, 4);
  }
});
