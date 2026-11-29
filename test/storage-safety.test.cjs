const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { readJson } = require('../src/storage/json-file.cjs');
const { createScheduleRepository } = require('../src/storage/schedule-repository.cjs');
const { createMindMapRepository } = require('../src/storage/mind-map-repository.cjs');
const { createMindMapService } = require('../src/application/mind-map-service.cjs');

function profile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timekeeper-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

test('JSON errors carry the path and a malformed task falls back to the last valid schedule', (t) => {
  const dir = profile(t);
  const file = path.join(dir, 'schedule.json');
  const repository = createScheduleRepository(dir);
  const valid = repository.load();
  valid.tasks.push({ id: 'old', title: '有备份', date: '2026-11-26', time: '' });
  repository.save(valid);
  repository.save({ ...valid, tasks: [] });
  const broken = JSON.stringify({ ...valid, tasks: [{ id: 'broken', date: 1 }] });
  fs.writeFileSync(file, broken);
  assert.deepEqual(repository.load(), valid);
  assert(repository.getProblem().includes(file + '.bak'));
  repository.save(valid);
  const damaged = fs.readdirSync(dir).find((name) => name.includes('.corrupt-'));
  assert.equal(fs.readFileSync(path.join(dir, damaged), 'utf8'), broken);
  assert.deepEqual(JSON.parse(fs.readFileSync(file + '.bak', 'utf8')), valid);
  const errorFile = path.join(dir, 'unreadable.json');
  fs.writeFileSync(errorFile, '{');
  assert.throws(
    () => readJson(errorFile, () => [], Array.isArray),
    (error) => error.message.includes(errorFile),
  );
});

test('damaged data without a usable backup opens an empty list and retains the original', (t) => {
  const dir = profile(t);
  const file = path.join(dir, 'schedule.json');
  fs.writeFileSync(file, '{}');
  const repository = createScheduleRepository(dir);
  assert.deepEqual(repository.load().tasks, []);
  assert(repository.getProblem().includes(file));
  assert.equal(fs.readFileSync(file, 'utf8'), '{}');
});

test('a cyclic map cannot be saved and restoring the previous graph restores its deleted image', (t) => {
  const dir = profile(t);
  const file = path.join(dir, 'mind-maps.json');
  const repository = createMindMapRepository(dir);
  const service = createMindMapService(repository);
  const image = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  const { map, selectedId: nodeId } = service.change({ action: 'create-map', title: '恢复测试' });
  const { imageId } = service.change({ action: 'set-image', mapId: map.id, nodeId, image }).map.nodes[0];
  const invalid = repository.load();
  invalid.maps[0].nodes.push({ id: 'branch', parentId: 'branch', title: '循环' });
  assert.throws(
    () => repository.save(invalid),
    (error) => error.message.includes(file),
  );
  service.change({ action: 'delete-map', mapId: map.id, nodeId });
  fs.writeFileSync(file, '{}');
  const recovered = createMindMapService(createMindMapRepository(dir));
  assert.equal(recovered.snapshot().map.id, map.id);
  assert.equal(recovered.readImage({ mapId: map.id, imageId }), image);
});
