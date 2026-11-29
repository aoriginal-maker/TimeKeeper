const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { load } = require('cheerio');

const ext = (file) => path.extname(file).slice(1).toLowerCase();
const normalize = (file) => (process.platform === 'win32' ? file.toLowerCase() : file);
const editorFolders =
  /^(iar|ewarm|ide|projects?|project[_-]?config|configs?|build|timekeeper-iar-[0-9a-f]{12})$/i;

async function entries(directory) {
  try {
    return await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function commonDirectory(files) {
  let directory = path.dirname(files[0]);
  for (const file of files.slice(1)) {
    while (directory !== path.dirname(directory)) {
      const relative = path.relative(directory, file);
      if (!path.isAbsolute(relative) && !relative.startsWith('..' + path.sep)) break;
      directory = path.dirname(directory);
    }
  }
  return directory;
}

async function* ancestors(start) {
  const boundaries = new Set([os.homedir(), os.tmpdir()].map(normalize));
  let directory = start;
  while (directory !== path.dirname(directory)) {
    const boundary = boundaries.has(normalize(directory));
    if (boundary && directory !== start) break;
    const listing = await entries(directory);
    yield { directory, listing };
    if (boundary || listing.some((entry) => entry.name === '.git')) break;
    directory = path.dirname(directory);
  }
}

async function configuredVsCode(files, chooseWorkspace) {
  for await (const { directory, listing } of ancestors(commonDirectory(files))) {
    if (listing.some((entry) => entry.name.toLowerCase() === '.vscode')) return [directory, ...files];
    const workspaces = listing
      .filter((entry) => entry.isFile() && ext(entry.name) === 'code-workspace')
      .map((entry) => path.join(directory, entry.name));
    if (workspaces.length === 1) return [workspaces[0], ...files];
    if (workspaces.length) {
      const selected = await chooseWorkspace(directory);
      return selected ? [selected, ...files] : [];
    }
  }
  return null;
}

async function collectIar(directory, listing, candidates, depth = 3) {
  for (const entry of listing) {
    const file = path.join(directory, entry.name);
    if (entry.isFile() && ['eww', 'ewp'].includes(ext(file))) candidates.set(normalize(file), file);
    if (depth && entry.isDirectory() && editorFolders.test(entry.name)) {
      await collectIar(file, await entries(file), candidates, depth - 1);
    }
  }
}

async function xmlReferences(file, selector, macro) {
  const contents = await fs.readFile(file);
  const encoding = contents[0] === 0xff && contents[1] === 0xfe ? 'utf16le' : 'utf8';
  const $ = load(contents.toString(encoding), { xmlMode: true });
  return $(selector)
    .map((_, element) => {
      const reference = $(element).text().trim().replaceAll('\\', '/');
      if (!reference) return null;
      const local = reference.startsWith(macro + '/') ? reference.slice(macro.length + 1) : reference;
      if (local.includes('$')) return null;
      return normalize(path.resolve(path.dirname(file), local));
    })
    .get();
}

async function configuredIar(files, chooseProject) {
  const candidates = new Map();
  let nearest;
  for await (const { directory, listing } of ancestors(commonDirectory(files))) {
    const count = candidates.size;
    await collectIar(directory, listing, candidates);
    if (candidates.size > count) nearest ??= directory;
  }
  if (!nearest) return null;

  const sourcePaths = files.map((file) => normalize(path.resolve(file)));
  const matching = new Set();
  for (const file of candidates.values()) {
    if (ext(file) !== 'ewp') continue;
    const references = new Set(await xmlReferences(file, 'file > name', '$PROJ_DIR$'));
    if (sourcePaths.some((source) => references.has(source))) matching.add(normalize(file));
  }

  const ranked = [];
  for (const file of candidates.values()) {
    if (ext(file) !== 'eww') continue;
    const projects = await xmlReferences(file, 'workspace > project > path', '$WS_DIR$');
    const hits = projects.filter((project) => matching.has(project));
    if (hits.length) ranked.push({ file, projects: hits.length });
  }
  const best = Math.max(0, ...ranked.map(({ projects }) => projects));
  const workspaces = ranked.filter(({ projects }) => projects === best);
  if (workspaces.length === 1 && best === matching.size) return [workspaces[0].file];
  if (!workspaces.length && matching.size === 1) {
    return [candidates.get(matching.keys().next().value)];
  }

  const selected = await chooseProject(nearest);
  return selected ? [selected] : [];
}

module.exports = { configuredVsCode, configuredIar, ext };
