const ns = 'http://www.w3.org/2000/svg';
const storageKey = 'workbench.sketch.v1';

// Coordinates belong to the sheet, so resizing the window keeps every stroke.
export function bindSketch(root, report) {
  const sheet = root.querySelector('svg[data-sheet]');
  const undo = root.querySelector('[data-undo]');
  const redo = root.querySelector('[data-redo]');
  const future = [];
  let pointer = null;
  let current;
  function line(points) {
    const stroke = document.createElementNS(ns, 'polyline');
    stroke.setAttribute('points', points);
    sheet.append(stroke);
    return stroke;
  }
  function syncButtons() {
    undo.disabled = !sheet.childElementCount;
    redo.disabled = !future.length;
  }
  function save() {
    syncButtons();
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify([...sheet.children].map((el) => el.getAttribute('points'))),
      );
    } catch {
      report('画板存储空间已满。本次笔迹仅在当前窗口保留。');
    }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) for (const points of saved) if (typeof points === 'string') line(points);
  } catch {
    report('无法读取上次保存的画板。');
  }
  syncButtons();
  function point(event) {
    const bounds = sheet.getBoundingClientRect();
    return (
      Math.round((1000 * (event.clientX - bounds.left)) / bounds.width) +
      ',' +
      Math.round((700 * (event.clientY - bounds.top)) / bounds.height)
    );
  }
  sheet.addEventListener('pointerdown', (event) => {
    if (pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    sheet.setPointerCapture(pointer);
    const start = point(event);
    current = line(start + ' ' + start);
  });
  sheet.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    current.setAttribute('points', current.getAttribute('points') + ' ' + point(event));
  });
  function finish(event) {
    if (event.pointerId !== pointer) return;
    pointer = null;
    future.length = 0;
    save();
  }
  sheet.addEventListener('pointerup', finish);
  sheet.addEventListener('lostpointercapture', finish);
  undo.addEventListener('click', () => {
    if (pointer !== null || !sheet.lastElementChild) return;
    future.push(sheet.removeChild(sheet.lastElementChild));
    save();
  });
  redo.addEventListener('click', () => {
    if (pointer !== null || !future.length) return;
    sheet.append(future.pop());
    save();
  });
}
