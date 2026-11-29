import { boardHeading, heading } from '../dashboard/components.mjs';
import { escapeHtml } from '../shared/dom.mjs';
import { imageIdsOf, limits, mapOrientations, parentIdsOf } from '../../domain/mind-maps.cjs';

const orientationLabels = { horizontal: '横向', vertical: '纵向' };

export function mapButton(label, action, kind = '', attributes = '') {
  return `<button type="button" class="cut ${kind}" data-map-action="${action}" ${attributes}>${label}</button>`;
}

export function workspace() {
  return `${heading('MIND MAPS', '思维导图', mapButton('+ 新建导图', 'create-map', 'primary'))}
    <div class="map-workspace">
      <aside class="board map-library" aria-label="导图库">
        ${boardHeading('LIBRARY', '导图库', '<span class="count number" data-map-count></span>')}
        <p class="map-library-empty" data-map-library-empty>新建的导图会出现在这里。</p>
        <ul class="map-list" data-map-list></ul>
      </aside>
      <section class="board map-stage" aria-label="导图画布">
        <header class="map-stage-head">
          <div><div class="eyebrow">// CANVAS</div><h2 data-map-title>画布</h2></div>
          <div class="map-stage-meta" data-map-tools-head hidden>
            <span class="map-total number" data-map-total></span>
            <div class="map-orientation" role="group" aria-label="导图布局" data-map-orientation>
              ${mapOrientations
                .map((value) =>
                  mapButton(
                    orientationLabels[value],
                    'set-orientation',
                    '',
                    `data-id="${value}" aria-pressed="false"`,
                  ),
                )
                .join('')}
            </div>
          </div>
        </header>
        <div class="map-surface">
          <div class="map-viewport" data-map-viewport hidden>
            <div class="map-world" data-map-world></div>
          </div>
          <div class="map-empty" data-map-empty>
            <div class="map-empty-symbol" data-map-empty-symbol aria-hidden="true"><i></i><i></i><i></i></div>
            <strong data-map-empty-title>加载导图中</strong>
            <p data-map-empty-text></p>
            ${mapButton('新建第一张导图', 'create-map', 'primary', 'data-map-empty-create hidden')}
            ${mapButton('重试', 'retry', '', 'data-map-retry hidden')}
          </div>
        </div>
        <div class="map-stage-footer" data-map-tools hidden>
          <div class="map-zoom" aria-label="画布缩放">
            ${mapButton('−', 'zoom-out', 'map-zoom-key', 'aria-label="缩小"')}
            <span class="number" data-map-zoom>100%</span>
            ${mapButton('+', 'zoom-in', 'map-zoom-key', 'aria-label="放大"')}
            ${mapButton('适应画布', 'fit')}
          </div>
          ${mapButton('多选节点', 'toggle-selection', 'map-select-mode', 'data-map-select-mode aria-pressed="false"')}
          <span class="map-gesture">Ctrl + 点击多选 / Ctrl + 滚轮缩放</span>
        </div>
      </section>
      <aside class="board map-inspector" aria-label="节点详情" data-map-inspector hidden></aside>
    </div>
    <input type="file" data-map-file accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" multiple hidden>
    <p class="map-status warning-message" role="alert" data-map-status hidden></p>
    <dialog class="map-dialog" aria-labelledby="map-dialog-title" data-map-dialog>
      <form>
        <header class="dialog-head">
          <div><div class="eyebrow" data-map-dialog-label></div><h2 id="map-dialog-title"></h2></div>
          <button type="button" class="cut icon" data-close aria-label="关闭">×</button>
        </header>
        <div class="form-body"><div class="map-dialog-fields" data-map-fields></div>
          <p class="form-error warning-message" role="alert" hidden></p></div>
        <div class="dialog-actions"><button type="button" class="cut" data-close>取消</button>
          <button type="submit" class="cut primary">保存</button></div>
      </form>
    </dialog>
    <dialog class="map-image-dialog" aria-labelledby="map-image-title" data-map-image-dialog>
      <header class="dialog-head"><div><div class="eyebrow">// IMAGE</div><h2 id="map-image-title"></h2></div>
        <form method="dialog"><button class="cut icon" aria-label="关闭图片">×</button></form></header>
      <figure data-map-image-body></figure>
      <div class="map-gallery-nav">
        ${mapButton('上一张', 'previous-image', '', 'data-map-previous-image')}
        <span class="number" data-map-image-position role="status"></span>
        ${mapButton('下一张', 'next-image', '', 'data-map-next-image')}
      </div>
    </dialog>`;
}

export function mapList(maps, mapId) {
  return maps
    .map(
      (map, index) =>
        `<li>${mapButton(
          `<span class="number map-list-index">${String(index + 1).padStart(2, '0')}</span>
     <span class="map-list-name">${escapeHtml(map.title)}</span>
     <span class="number map-list-count" aria-label="${map.count} 个节点">${map.count}</span>`,
          'select-map',
          'map-list-button',
          `data-id="${escapeHtml(map.id)}" ${map.id === mapId ? 'aria-current="true"' : ''}`,
        )}</li>`,
    )
    .join('');
}

export const mapImage = (id, alt = '') =>
  `<img data-map-image="${escapeHtml(id)}" alt="${escapeHtml(alt)}" decoding="async">`;

export function selectionInspector(nodes) {
  return `${boardHeading('SELECTION', '已选节点', `<span class="count number">${nodes.length} 个</span>`)}
    <div class="map-inspector-body">
      ${
        nodes.length
          ? `<ul class="map-selected-list">${nodes.map((node) => `<li>${escapeHtml(node.title)}</li>`).join('')}</ul>`
          : '<p>点击画布上的节点，将它加入选择。</p>'
      }
      <div class="map-inspector-actions">
        ${mapButton('+ 新建共同下游节点', 'add-joined-node', 'primary', nodes.length < 2 ? 'disabled' : '')}
        ${mapButton('清空选择', 'clear-selection', '', nodes.length ? '' : 'disabled')}
      </div>
    </div>`;
}

export function inspector(node, map) {
  const isRoot = node.parentId === null;
  const parents = parentIdsOf(node);
  const children = map.nodes.filter((item) => parentIdsOf(item).includes(node.id)).length;
  const images = imageIdsOf(node);
  return `${boardHeading('NODE DETAILS', '节点详情')}
    <div class="map-inspector-body">
      <div class="map-node-meta"><span>${isRoot ? '中心主题' : parents.length > 1 ? '汇合节点' : '分支节点'}</span><span>下级 <b class="number">${children}</b></span></div>
      <h3>${escapeHtml(node.title)}</h3>
      ${
        parents.length > 1
          ? `<p class="map-node-links">上级 · ${map.nodes
              .filter((item) => parents.includes(item.id))
              .map((item) => escapeHtml(item.title))
              .join('、')}</p>`
          : ''
      }
      ${node.notes ? `<p class="map-notes">${escapeHtml(node.notes)}</p>` : ''}
      <section class="map-attachments" aria-label="节点图片">
        <div class="map-node-meta"><strong>图片</strong><span class="number">${images.length} / ${limits.images}</span></div>
        ${
          images.length
            ? `<ul class="map-photos">${images
                .map(
                  (id, index) => `<li>
          ${mapButton(mapImage(id, `查看第 ${index + 1} 张图片`), 'view-image', 'map-photo', `data-id="${escapeHtml(id)}"`)}
          ${mapButton(
            '移除',
            'remove-image',
            'map-photo-remove danger',
            `data-id="${escapeHtml(id)}" aria-label="移除第 ${index + 1} 张图片"`,
          )}
        </li>`,
                )
                .join('')}</ul>`
            : ''
        }
        ${mapButton('+ 添加图片', 'pick-image', 'map-add-image', images.length >= limits.images ? 'disabled' : '')}
      </section>
      <div class="map-inspector-actions">
        ${mapButton('+ 添加子节点', 'add-node', 'primary')}
        ${mapButton('编辑节点', 'edit-node')}
      </div>
      <div class="map-delete">${
        isRoot
          ? mapButton('删除导图', 'delete-map', 'danger')
          : mapButton('删除分支', 'delete-node', 'danger')
      }</div>
    </div>`;
}

export function diagram({ boxes, edges }, selectedIds) {
  return `<svg class="map-connections" aria-hidden="true" width="1" height="1">
    ${edges.map((path) => `<path d="${path}"></path>`).join('')}
  </svg>${boxes
    .map(({ node }) => {
      const images = imageIdsOf(node);
      return mapButton(
        `${images.length ? mapImage(images[0]) : ''}<span class="map-node-caption">
      <span class="map-node-title">${escapeHtml(node.title)}</span>
      ${images.length > 1 ? `<span class="map-node-photo-count number" aria-label="${images.length} 张图片">${images.length}</span>` : ''}
    </span>`,
        'select-node',
        `map-node${node.parentId === null ? ' map-root-node' : ''}`,
        `data-id="${escapeHtml(node.id)}" aria-pressed="${selectedIds.has(node.id)}" title="${escapeHtml(node.title)}"`,
      );
    })
    .join('')}`;
}
