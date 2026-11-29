export type Theme = 'light' | 'dark';
export type RecordKind = 'alarms' | 'tasks';
export type AlarmRepeat = 'once' | 'daily' | 'weekdays';
export type TaskRepeat = 'once' | 'yearly';

interface RecordFields {
  id: string;
  title: string;
  createdAt?: number;
}

export interface Alarm extends RecordFields {
  date: string | null;
  time: string;
  repeat: AlarmRepeat;
  enabled: boolean;
  armedAt?: number;
  lastFired?: string;
  snoozeUntil?: number | null;
}

export interface Task extends RecordFields {
  date: string;
  time: string;
  notes?: string;
  repeat?: TaskRepeat;
  done?: boolean;
  reminded?: boolean;
  startsOn?: string;
  completedDates?: string[];
  lastRemindedDate?: string;
}

export interface ScheduleSettings {
  theme: Theme;
  daily: boolean;
  startup: boolean | null;
}

export interface ScheduleSnapshot {
  alarms: Alarm[];
  tasks: Task[];
  settings: ScheduleSettings;
  problem: string;
  startupAvailable: boolean;
  startupEnabled: boolean;
}

type RecordDraft = { id?: string; title: string; time: string };
export type ScheduleCommand =
  | { action: 'settings'; theme: Theme; daily: boolean; startup: boolean }
  | { action: 'save'; kind: 'alarms'; item: RecordDraft & { repeat: AlarmRepeat; date?: string } }
  | {
      action: 'save';
      kind: 'tasks';
      item: RecordDraft & { repeat?: TaskRepeat; date: string; notes?: string };
    }
  | { action: 'delete'; kind: RecordKind; id: string }
  | { action: 'toggle'; kind: RecordKind; id: string; occurrenceDate?: string };

export type Alert =
  | { kind: 'alarm'; id: string; itemId: string; title: string; time: number }
  | { kind: 'task'; id: string; itemId: string; occurrenceDate?: string; task: Task }
  | { kind: 'daily'; id: string; date: string; tasks: Task[] }
  | { kind: 'preview'; id: string };

export type AlertSnapshot = { theme: Theme; alerts: Alert[] };
export type AlertCommand = { id: string; action: 'dismiss' | 'snooze' | 'open' | 'complete' };
export type ReminderRoute = { page: 'calendar'; date: string; id?: string } | { page: 'tasks'; id: string };

export type TimeZone = { id: string; name: string };
export type TimeZoneList = { current: TimeZone; choices: TimeZone[] };

export type MapOrientation = 'horizontal' | 'vertical';
type MapRef = { mapId: string };
type NodeRef = MapRef & { nodeId: string };
type NodeFields = { title: string; notes?: string };
export type MindMapCommand =
  | { action: 'create-map'; title: string }
  | ({ action: 'delete-map' } & MapRef)
  | ({ action: 'set-orientation'; orientation: MapOrientation; nodeId?: string } & MapRef)
  | ({ action: 'add-node'; parentIds?: string[] } & NodeRef & NodeFields)
  | ({ action: 'edit-node'; parentId?: string } & NodeRef & NodeFields)
  | ({ action: 'delete-node' } & NodeRef)
  | ({ action: 'set-image'; image: string } & NodeRef)
  | ({ action: 'remove-image'; imageId?: string } & NodeRef)
  | ({ action: 'add-images'; images: string[] } & NodeRef);

export interface MindMapNode extends NodeFields {
  id: string;
  parentId: string | null;
  parentIds?: string[];
  imageId?: string | null;
  imageIds?: string[];
}

export interface MindMap {
  id: string;
  nodes: MindMapNode[];
  orientation?: MapOrientation;
  updatedAt?: number;
}

export interface MindMapSnapshot {
  maps: { id: string; title: string; updatedAt?: number; count: number }[];
  map: MindMap | null;
  problem: string;
}

export type MindMapChanged = MindMapSnapshot & { selectedId: string | null };

export interface NewspaperStory {
  url: string;
  title: string;
  titleZh: string | null;
  summary: string;
  summaryZh: string | null;
  publisher: string;
  sources: string[];
  aiHot?: { name: string; url: string | null; canonical: string | null; score: number | null };
}

export interface NewspaperSnapshot {
  date: string;
  phase: 'idle' | 'fetching' | 'translating';
  refreshing: boolean;
  translationStatus: 'ready' | 'translating' | 'unavailable';
  updatedAt: number | null;
  sources: { id: string; name: string; at: number | null; tried: number | null; error: string | null }[];
  sections: Record<string, NewspaperStory[]>;
}

type Exchange<Request, Reply> = { request: Request; reply: Reply };

export type ShortcutGroup = 'quick' | 'accelerators' | 'agents';
export type ShortcutCommand = { action: 'add'; group: ShortcutGroup } | { action: 'remove'; id: string };
export type ShortcutSnapshot = {
  items: { id: string; group: ShortcutGroup; label: string }[];
  warning: string;
};

export interface InvokeChannels {
  snapshot: Exchange<undefined, ScheduleSnapshot>;
  change: Exchange<ScheduleCommand, void>;
  preview: Exchange<undefined, void>;
  'shortcuts:snapshot': Exchange<undefined, ShortcutSnapshot>;
  'shortcuts:change': Exchange<ShortcutCommand, ShortcutSnapshot>;
  'shortcuts:launch': Exchange<string, void>;
  'workbench:editor': Exchange<{ editor: 'iar' | 'vscode'; action: 'open' | 'import' }, string | null>;
  'time-zone:current': Exchange<undefined, TimeZone>;
  'time-zone:list': Exchange<undefined, TimeZoneList>;
  'time-zone:set': Exchange<string, TimeZone>;
  'mind-maps:snapshot': Exchange<{ mapId?: string }, MindMapSnapshot>;
  'mind-maps:change': Exchange<MindMapCommand, MindMapChanged>;
  'mind-maps:image': Exchange<MapRef & { imageId: string }, string>;
  'newspaper:snapshot': Exchange<undefined, NewspaperSnapshot>;
  'newspaper:refresh': Exchange<undefined, NewspaperSnapshot>;
  'newspaper:open': Exchange<string, void>;
  'popup-height': Exchange<number, void>;
  'alert-action': Exchange<AlertCommand, void>;
}

export interface EventChannels {
  'time-zone': TimeZone;
  newspaper: NewspaperSnapshot;
  state: ScheduleSnapshot;
  navigate: ReminderRoute;
  alerts: AlertSnapshot;
}

export type EventMessage<Channel extends keyof EventChannels> = {
  [Name in Channel]: [channel: Name, payload: EventChannels[Name]];
}[Channel];

export type IpcReply<Result> = { value: Result; error?: never } | { error: string; value?: never };
export type Handler<Channel extends keyof InvokeChannels> = (
  value: InvokeChannels[Channel]['request'],
) => InvokeChannels[Channel]['reply'] | Promise<InvokeChannels[Channel]['reply']>;
export interface DesktopIpcHandlers {
  snapshot: Handler<'snapshot'>;
  change: Handler<'change'>;
  preview: Handler<'preview'>;
  shortcuts: {
    snapshot: Handler<'shortcuts:snapshot'>;
    change: Handler<'shortcuts:change'>;
    launch: Handler<'shortcuts:launch'>;
  };
  workbench: Handler<'workbench:editor'>;
  timeZone: {
    current: Handler<'time-zone:current'>;
    list: Handler<'time-zone:list'>;
    set: Handler<'time-zone:set'>;
  };
  mindMaps: {
    snapshot: Handler<'mind-maps:snapshot'>;
    change: Handler<'mind-maps:change'>;
    readImage: Handler<'mind-maps:image'>;
  };
  newspaper: {
    snapshot: Handler<'newspaper:snapshot'>;
    refresh(force?: boolean): Promise<NewspaperSnapshot>;
    openStory: Handler<'newspaper:open'>;
  };
  alertAction: Handler<'alert-action'>;
}
type Invoke<Channel extends keyof InvokeChannels> = (
  ...args: InvokeChannels[Channel]['request'] extends undefined ? [] : [InvokeChannels[Channel]['request']]
) => Promise<InvokeChannels[Channel]['reply']>;
type Listen<Channel extends keyof EventChannels> = (
  callback: (value: EventChannels[Channel]) => void,
) => void;

export interface TimekeeperBridge {
  snapshot: Invoke<'snapshot'>;
  change: Invoke<'change'>;
  preview: Invoke<'preview'>;
  shortcuts: {
    snapshot: Invoke<'shortcuts:snapshot'>;
    change: Invoke<'shortcuts:change'>;
    launch: Invoke<'shortcuts:launch'>;
  };
  workbench: Invoke<'workbench:editor'>;
  timeZone: {
    current: Invoke<'time-zone:current'>;
    list: Invoke<'time-zone:list'>;
    set: Invoke<'time-zone:set'>;
    onChange: Listen<'time-zone'>;
  };
  mindMaps: {
    snapshot(mapId?: string): Promise<InvokeChannels['mind-maps:snapshot']['reply']>;
    change: Invoke<'mind-maps:change'>;
    image(mapId: string, imageId: string): Promise<InvokeChannels['mind-maps:image']['reply']>;
  };
  newspaper: {
    snapshot: Invoke<'newspaper:snapshot'>;
    refresh: Invoke<'newspaper:refresh'>;
    open: Invoke<'newspaper:open'>;
    onChange: Listen<'newspaper'>;
  };
  popupHeight: Invoke<'popup-height'>;
  alertAction: Invoke<'alert-action'>;
  onState: Listen<'state'>;
  onNavigate: Listen<'navigate'>;
  onAlerts: Listen<'alerts'>;
}
