import type { Handler, MindMap, NewspaperStory, TimekeeperBridge } from '../src/shared/ipc-contract.js';

declare const bridge: TimekeeperBridge;
bridge.change({ action: 'toggle', kind: 'tasks', id: 'one', occurrenceDate: '2026-11-26' });
bridge.mindMaps.change({ action: 'add-images', mapId: 'map', nodeId: 'node', images: ['base64'] });

bridge.change({
  action: 'save',
  kind: 'tasks',
  // @ts-expect-error A task cannot use the alarm-only repeat mode.
  item: { title: 'task', date: '2026-11-26', time: '', repeat: 'daily' },
});
// @ts-expect-error A task toggle needs an ID.
bridge.change({ action: 'toggle', kind: 'tasks' });
// @ts-expect-error Image batches must be arrays.
bridge.mindMaps.change({ action: 'add-images', mapId: 'map', nodeId: 'node', images: 'base64' });
// @ts-expect-error Popup actions have defined names.
bridge.alertAction({ id: 'one', action: 'delete' });

void bridge.mindMaps.snapshot().then((snapshot): MindMap | null => snapshot.map);
void bridge.newspaper.snapshot().then((snapshot): NewspaperStory => snapshot.sections.chatgpt[0]);
void bridge.snapshot().then((snapshot) => {
  // @ts-expect-error The snapshot contains tasks, not a generic list of items.
  return snapshot.items;
});
bridge.onAlerts(({ alerts }) => {
  for (const alert of alerts) {
    if (alert.kind === 'task') void alert.task.title;
    // @ts-expect-error An alarm payload has no task.
    if (alert.kind === 'alarm') void alert.task;
  }
});

// @ts-expect-error An IPC handler cannot publish a time-zone list as the current time zone.
export const badTimeZoneHandler: Handler<'time-zone:current'> = () => ({ current: {}, choices: [] });
