const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createMindMapService } = require('../src/application/mind-map-service.cjs');
const { createMindMapRepository } = require('../src/storage/mind-map-repository.cjs');
const { imageIdsOf, parentIdsOf } = require('../src/domain/mind-maps.cjs');

const webp = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';

function setup(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'timekeeper-maps-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }));
  const repository = createMindMapRepository(directory);
  return { directory, repository, service: createMindMapService(repository, () => {}) };
}

test('moving a branch cannot create a cycle and deleting it removes its descendants and images', (t) => {
  const { directory, repository, service } = setup(t);
  const { map, selectedId: root } = service.change({ action: 'create-map', title: '中心主题' });
  const change = (action, nodeId, fields) => service.change({ action, mapId: map.id, nodeId, ...fields });
  const { selectedId: branch } = change('add-node', root, { title: '分支' });
  const { selectedId: leaf } = change('add-node', branch, { title: '子节点' });
  assert.throws(() => change('edit-node', branch, { title: '分支', parentId: leaf }), /上级节点/);
  const attached = change('set-image', leaf, { image: webp });
  const imageId = attached.map.nodes.find((node) => node.id === leaf).imageId;
  const reopened = createMindMapService(repository);
  assert.equal(reopened.readImage({ mapId: map.id, imageId }), webp);
  assert.equal(change('delete-node', branch).selectedId, root);
  assert.deepEqual(
    service.snapshot().map.nodes.map((node) => node.id),
    [root],
  );
  assert.deepEqual(fs.readdirSync(path.join(directory, 'mind-map-images')), []);
});

test('a failed replacement keeps the committed image and removes the staged image', (t) => {
  const { directory, repository } = setup(t);
  let fail = false;
  const service = createMindMapService(
    {
      ...repository,
      save(state) {
        if (fail) throw new Error('disk full');
        repository.save(state);
      },
    },
    () => {},
  );
  const { map, selectedId: nodeId } = service.change({ action: 'create-map', title: '测试' });
  const attach = { action: 'set-image', mapId: map.id, nodeId, image: webp };
  const { imageId } = service.change(attach).map.nodes[0];
  fail = true;
  assert.throws(() => service.change(attach), /无法保存/);
  assert.equal(service.snapshot().map.nodes[0].imageId, imageId);
  assert.deepEqual(fs.readdirSync(path.join(directory, 'mind-map-images')), [imageId + '.webp']);
  assert.equal(repository.readImage(imageId), webp);
});

test('a layout change persists per map without altering nodes or requiring old maps to migrate', (t) => {
  const { repository, service } = setup(t);
  const nodes = [{ id: 'root', parentId: null, title: '旧导图', notes: '', imageId: null }];
  repository.save({ version: 1, maps: [{ id: 'old-map', nodes, updatedAt: 0 }] });
  const newMap = service.change({ action: 'create-map', title: '新导图' }).map;
  assert.equal(newMap.orientation, 'horizontal');
  const command = { action: 'set-orientation', mapId: 'old-map', nodeId: 'root' };
  assert.throws(() => service.change({ ...command, orientation: 'diagonal' }), /布局/);
  const result = service.change({ ...command, orientation: 'vertical' });
  assert.equal(result.selectedId, 'root');
  const reopened = createMindMapService(repository);
  const oldMap = reopened.snapshot({ mapId: 'old-map' }).map;
  assert.equal(oldMap.orientation, 'vertical');
  assert.deepEqual(oldMap.nodes, nodes);
  assert.equal(reopened.snapshot({ mapId: newMap.id }).map.orientation, 'horizontal');
});

test('a shared downstream node survives while another parent is still connected', (t) => {
  const { repository, service } = setup(t);
  const { map, selectedId: root } = service.change({ action: 'create-map', title: '中心' });
  const change = (action, nodeId, fields) => service.change({ action, mapId: map.id, nodeId, ...fields });
  const add = (parent, title, parentIds) => change('add-node', parent, { title, parentIds }).selectedId;
  const first = add(root, '甲');
  const second = add(root, '乙');
  const joined = add(first, '合流', [first, second]);
  const next = add(joined, '结论');
  assert.throws(() => change('edit-node', second, { parentId: next, title: '乙' }), /上级节点/);
  assert.throws(() => add(first, '无效', [first, 'missing']), /重新选择/);
  const reopened = createMindMapService(repository).snapshot().map;
  assert.deepEqual(parentIdsOf(reopened.nodes.find((node) => node.id === joined)), [first, second]);
  const remaining = change('delete-node', first).map.nodes;
  assert.deepEqual(
    remaining.map((node) => node.id),
    [root, second, joined, next],
  );
  assert.deepEqual(parentIdsOf(remaining.find((node) => node.id === joined)), [second]);
  assert.deepEqual(
    change('delete-node', second).map.nodes.map((node) => node.id),
    [root],
  );
});

test('a batch appends to the legacy image and removing one picture keeps the others', (t) => {
  const { directory, repository, service } = setup(t);
  const { map, selectedId: nodeId } = service.change({ action: 'create-map', title: '相册' });
  const change = (action, fields) => service.change({ action, mapId: map.id, nodeId, ...fields });
  const legacy = change('set-image', { image: webp }).map.nodes[0].imageId;
  const images = imageIdsOf(change('add-images', { images: [webp, webp] }).map.nodes[0]);
  assert.equal(images.length, 3);
  assert.equal(images[0], legacy);
  assert.throws(() => change('add-images', { images: [webp, 'invalid'] }), /图片/);
  assert.deepEqual(imageIdsOf(service.snapshot().map.nodes[0]), images);
  change('remove-image', { imageId: images[1] });
  const reopened = createMindMapService(repository);
  assert.deepEqual(imageIdsOf(reopened.snapshot().map.nodes[0]), [legacy, images[2]]);
  assert.equal(reopened.readImage({ mapId: map.id, imageId: images[2] }), webp);
  assert.equal(fs.existsSync(path.join(directory, 'mind-map-images', images[1] + '.webp')), false);
});
