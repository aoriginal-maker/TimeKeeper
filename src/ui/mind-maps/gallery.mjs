import { imageIdsOf } from '../../domain/mind-maps.cjs';
import { mapImage } from './view.mjs';

export function createImageLoader(api) {
  const cache = new Map();
  const selector = 'img[data-map-image]';
  function showImageError(img) {
    if (!img.isConnected) return;
    const warning = document.createElement('span');
    warning.className = 'map-image-error warning-message';
    warning.textContent = '图片无法读取';
    img.replaceWith(warning);
  }

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !(target instanceof HTMLImageElement)) continue;
      observer.unobserve(target);
      const { mapId, mapImage: id } = target.dataset;
      if (!cache.has(id)) {
        if (cache.size === 32) cache.delete(cache.keys().next().value);
        cache.set(
          id,
          api
            .image(mapId, id)
            .then((encoded) => `data:image/webp;base64,${encoded}`)
            .catch((error) => {
              cache.delete(id);
              throw error;
            }),
        );
      }
      cache.get(id).then(
        (url) => {
          if (!target.isConnected) return;
          target.addEventListener('error', () => showImageError(target), { once: true });
          target.src = url;
        },
        () => showImageError(target),
      );
    }
  });
  return {
    watch(container, mapId) {
      for (const img of container.querySelectorAll(selector)) {
        img.dataset.mapId = mapId;
        observer.observe(img);
      }
    },
    clear(container) {
      for (const img of container.querySelectorAll(selector)) observer.unobserve(img);
    },
  };
}

export function bindGallery(get, pictures) {
  const dialog = get('image-dialog');
  const body = get('image-body');
  const previous = get('previous-image');
  const next = get('next-image');
  let mapId, node, index;

  function show(at) {
    const images = imageIdsOf(node);
    if (at < 0 || at >= images.length) return;
    index = at;
    dialog.querySelector('h2').textContent = node.title;
    pictures.clear(body);
    body.innerHTML = mapImage(images[index], `${node.title}的第 ${index + 1} 张图片`);
    get('image-position').textContent = `${index + 1} / ${images.length}`;
    const focused = document.activeElement;
    previous.disabled = index === 0;
    next.disabled = index === images.length - 1;
    if (focused === previous && previous.disabled) next.focus();
    if (focused === next && next.disabled) previous.focus();
    if (!dialog.open) dialog.showModal();
    pictures.watch(body, mapId);
  }

  function step(delta) {
    if (dialog.open) show(index + delta);
  }

  dialog.addEventListener('close', () => {
    pictures.clear(body);
    body.replaceChildren();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });
  return {
    open(map, selected, id) {
      mapId = map;
      node = selected;
      show(imageIdsOf(node).indexOf(id));
    },
    step,
  };
}
