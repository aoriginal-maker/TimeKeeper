const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./json-file.cjs');
const { isImageId, validLibrary } = require('./mind-map-validation.cjs');

function createMindMapRepository(directory) {
  const file = path.join(directory, 'mind-maps.json');
  const imageDirectory = path.join(directory, 'mind-map-images');
  const imageBackup = path.join(directory, 'mind-map-images-backup');
  let problem = '';
  function imagePath(id, location = imageDirectory) {
    if (!isImageId(id)) throw new Error('图片编号无效。');
    return path.join(location, id + '.webp');
  }

  return {
    load: () =>
      readJson(
        file,
        () => ({ version: 1, maps: [] }),
        validLibrary,
        (message) => {
          problem = message;
        },
      ),
    save: (state) => writeJson(file, state, validLibrary),
    getProblem: () => problem,
    readImage(id) {
      try {
        return fs.readFileSync(imagePath(id)).toString('base64');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return fs.readFileSync(imagePath(id, imageBackup)).toString('base64');
      }
    },
    writeImage(id, bytes) {
      fs.mkdirSync(imageDirectory, { recursive: true });
      fs.writeFileSync(imagePath(id), bytes, { flag: 'wx', flush: true });
    },
    deleteImage: (id) => fs.rmSync(imagePath(id), { force: true }),
    archiveImage(id) {
      fs.mkdirSync(imageBackup, { recursive: true });
      try {
        fs.renameSync(imagePath(id), imagePath(id, imageBackup));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    },
    pruneImages(kept) {
      if (!fs.existsSync(imageBackup)) return;
      for (const file of fs.readdirSync(imageBackup)) {
        const id = path.basename(file, '.webp');
        if (isImageId(id) && !kept.has(id)) fs.rmSync(imagePath(id, imageBackup), { force: true });
      }
    },
  };
}

module.exports = { createMindMapRepository };
