const maxZoom = 2;
const padding = 28;
const clamp = (number, min, max) => Math.min(max, Math.max(min, number));

export function bindViewport(viewport, world, readout) {
  let bounds, drag;
  let camera = { x: 0, y: 0, zoom: 1 };
  let fitted = true;

  function update() {
    world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
    readout.textContent = Math.round(camera.zoom * 100) + '%';
  }

  function fit() {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!bounds || !width || !height) return;
    const { left, right, top, bottom } = bounds;
    const zoom = Math.max(
      0.01,
      Math.min(1, (width - padding * 2) / (right - left), (height - padding * 2) / (bottom - top)),
    );
    camera = { x: (width - (left + right) * zoom) / 2, y: (height - (top + bottom) * zoom) / 2, zoom };
    fitted = true;
    update();
  }

  function zoomBy(factor, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
    const zoom = clamp(camera.zoom * factor, Math.min(0.12, camera.zoom), maxZoom);
    const ratio = zoom / camera.zoom;
    camera = { x: x - (x - camera.x) * ratio, y: y - (y - camera.y) * ratio, zoom };
    fitted = false;
    update();
  }

  function reveal(box) {
    if (!box) return;
    const { x, y, zoom } = camera;
    const outside =
      x + box.x * zoom < 8 ||
      y + box.y * zoom < 8 ||
      x + (box.x + box.width) * zoom > viewport.clientWidth - 8 ||
      y + (box.y + box.height) * zoom > viewport.clientHeight - 8;
    if (!outside) return;
    camera.x = viewport.clientWidth / 2 - (box.x + box.width / 2) * zoom;
    camera.y = viewport.clientHeight / 2 - (box.y + box.height / 2) * zoom;
    fitted = false;
    update();
  }

  viewport.addEventListener('pointerdown', (event) => {
    if ((event.button !== 0 && event.button !== 1) || event.target.closest('button')) return;
    drag = { id: event.pointerId, x: event.clientX - camera.x, y: event.clientY - camera.y };
    viewport.setPointerCapture(drag.id);
    viewport.classList.add('dragging');
  });
  viewport.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    camera.x = event.clientX - drag.x;
    camera.y = event.clientY - drag.y;
    fitted = false;
    update();
  });
  viewport.addEventListener('lostpointercapture', () => {
    drag = null;
    viewport.classList.remove('dragging');
  });
  viewport.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      zoomBy(event.deltaY < 0 ? 1.14 : 1 / 1.14, event.clientX - rect.left, event.clientY - rect.top);
    },
    { passive: false },
  );
  viewport.addEventListener('focusin', (event) => {
    const button = event.target.closest('.map-node');
    if (!button) return;
    // Move the camera instead of letting the browser scroll the clipped viewport.
    viewport.scrollLeft = viewport.scrollTop = 0;
    reveal({
      x: button.offsetLeft,
      y: button.offsetTop,
      width: button.offsetWidth,
      height: button.offsetHeight,
    });
  });
  new ResizeObserver(() => {
    if (fitted) fit();
  }).observe(viewport);

  return {
    fit,
    reveal,
    zoomBy,
    setBounds(next, refit) {
      bounds = next;
      if (next && (refit || fitted)) fit();
    },
  };
}
