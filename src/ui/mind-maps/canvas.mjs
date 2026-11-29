import { defaultOrientation } from '../../domain/mind-maps.cjs';
import { layoutMap } from './layout.mjs';
import { diagram } from './view.mjs';
import { bindViewport } from './viewport.mjs';

export const orientationOf = (map) => map?.orientation ?? defaultOrientation;

export function createMapCanvas(get, pictures) {
  const world = get('world');
  const viewport = bindViewport(get('viewport'), world, get('zoom'));
  let layout;

  function render(map, ids, refit) {
    pictures.clear(world);
    layout = map ? layoutMap(map.nodes, orientationOf(map)) : null;
    world.innerHTML = layout ? diagram(layout, ids) : '';
    if (layout) {
      const buttons = world.querySelectorAll('.map-node');
      for (const [index, box] of layout.boxes.entries()) {
        Object.assign(buttons[index].style, {
          left: `${box.x}px`,
          top: `${box.y}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
        });
      }
      pictures.watch(world, map.id);
    }
    viewport.setBounds(layout?.bounds, refit);
  }

  function markSelected(ids) {
    for (const button of world.querySelectorAll('.map-node')) {
      button.setAttribute('aria-pressed', String(ids.has(button.dataset.id)));
    }
  }

  return {
    render,
    markSelected,
    fit: viewport.fit,
    zoomIn: () => viewport.zoomBy(1.25),
    zoomOut: () => viewport.zoomBy(0.8),
    reveal: (id) => viewport.reveal(layout?.boxes.find((box) => box.node.id === id)),
    focusSelected() {
      const button = world.querySelector('[aria-pressed="true"]');
      button?.focus({ preventScroll: true });
      return Boolean(button);
    },
  };
}
