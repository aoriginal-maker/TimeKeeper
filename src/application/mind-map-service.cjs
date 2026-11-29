const { randomUUID } = require('node:crypto');
const { changeMap, findMap, imageIdsOf, limits, summarizeMaps } = require('../domain/mind-maps.cjs');

function imageBytes(base64) {
  if (
    typeof base64 !== 'string' ||
    base64.length > 4 * Math.ceil(limits.imageBytes / 3) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
  )
    throw new Error('图片无效或尺寸过大。');
  const bytes = Buffer.from(base64, 'base64');
  if (
    bytes.length > limits.imageBytes ||
    bytes.length < 20 ||
    bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.readUInt32LE(4) !== bytes.length - 8 ||
    bytes.toString('ascii', 8, 12) !== 'WEBP' ||
    !['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii', 12, 16))
  ) {
    throw new Error('图片格式无效。');
  }
  return bytes;
}

const imageIds = (map) => new Set(map?.nodes.flatMap(imageIdsOf));

function createMindMapService(repository, logError = console.error) {
  let state;
  const load = () => (state ??= repository.load());

  /**
   * @param {{ mapId?: string | null }} [query]
   * @returns {import('../shared/ipc-contract.js').MindMapSnapshot}
   */
  function snapshot({ mapId } = {}) {
    const current = load();
    return {
      maps: summarizeMaps(current),
      map: mapId ? findMap(current, mapId) : (current.maps[0] ?? null),
      problem: repository.getProblem?.() || '',
    };
  }

  function cleanupImage(id) {
    try {
      repository.deleteImage(id);
    } catch (error) {
      logError(error);
    }
  }

  /**
   * @param {import('../shared/ipc-contract.js').MindMapCommand} command
   * @returns {import('../shared/ipc-contract.js').MindMapChanged}
   */
  function change(command) {
    const current = load();
    const candidate = structuredClone(current);
    const images =
      command?.action === 'set-image'
        ? [command.image]
        : command?.action === 'add-images'
          ? command.images
          : [];
    if (!Array.isArray(images) || images.length > limits.images) throw new Error('选择的图片过多。');
    const uploads = images.map((image) => ({ id: randomUUID(), bytes: imageBytes(image) }));
    const result = changeMap(
      candidate,
      command,
      randomUUID,
      Date.now(),
      uploads.map((image) => image.id),
    );
    const mapId = command && command.action !== 'create-map' ? command.mapId : undefined;
    const oldImages = imageIds(current.maps.find((map) => map.id === mapId));
    const keptImages = imageIds(candidate.maps.find((map) => map.id === mapId));

    try {
      for (const { id, bytes } of uploads) repository.writeImage(id, bytes);
      repository.save(candidate);
    } catch (error) {
      for (const { id } of uploads) cleanupImage(id);
      logError(error);
      throw new Error('无法保存思维导图，请检查磁盘空间和写入权限。');
    }
    state = candidate;
    try {
      for (const id of oldImages) {
        if (!keptImages.has(id)) repository.archiveImage(id);
      }
      if (!repository.getProblem?.()) {
        repository.pruneImages(
          new Set([...current.maps, ...candidate.maps].flatMap((map) => [...imageIds(map)])),
        );
      }
    } catch (error) {
      logError(error);
    }
    return { ...snapshot(result), selectedId: result.selectedId };
  }

  /** @param {{ mapId?: string, imageId?: string }} [query] */
  function readImage({ mapId, imageId } = {}) {
    const map = findMap(load(), mapId);
    if (!imageId || !map.nodes.some((node) => imageIdsOf(node).includes(imageId)))
      throw new Error('图片已不存在。');
    try {
      return repository.readImage(imageId);
    } catch {
      throw new Error('无法读取这张图片。');
    }
  }

  return { snapshot, change, readImage };
}

module.exports = { createMindMapService };
