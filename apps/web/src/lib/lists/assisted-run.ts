export type AssistedSendItem = {
  contactId: string;
  conversationId: string;
  name: string;
  model: string | null;
};

export type AssistedSendTemplate =
  { kind: 'automation'; code: 'M10' } | { kind: 'quick_reply'; id: string };

export type AssistedSendPrepared = {
  listName: string;
  templateBody: string;
  items: AssistedSendItem[];
  skippedNoConversation: number;
  skippedDemo: number;
};

export type AssistedSendRun = {
  runId: string;
  ownerId: string;
  listId: string;
  listName: string;
  templateBody: string;
  items: AssistedSendItem[];
  index: number;
  sent: string[];
  skipped: string[];
};

export type AssistedSendRunInput = Omit<
  AssistedSendRun,
  'index' | 'sent' | 'skipped'
>;

export type AssistedSendSummary = {
  sent: number;
  skipped: number;
};

export type AssistedSendCompletion = AssistedSendSummary & {
  conversationId: string;
  listId: string;
  listName: string;
};

type RunStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storageOrNull(storage?: RunStorage): RunStorage | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  return window.sessionStorage;
}

function storageKey(runId: string) {
  return `zenthor:assisted-run:${runId}`;
}

function isAssistedSendRun(value: unknown): value is AssistedSendRun {
  if (!value || typeof value !== 'object') return false;
  const run = value as Partial<AssistedSendRun>;
  return (
    typeof run.runId === 'string' &&
    typeof run.ownerId === 'string' &&
    typeof run.listId === 'string' &&
    typeof run.listName === 'string' &&
    typeof run.templateBody === 'string' &&
    Array.isArray(run.items) &&
    Number.isInteger(run.index) &&
    Array.isArray(run.sent) &&
    run.sent.every((id) => typeof id === 'string') &&
    Array.isArray(run.skipped) &&
    run.skipped.every((id) => typeof id === 'string') &&
    run.items.every(
      (item) =>
        item &&
        typeof item.contactId === 'string' &&
        typeof item.conversationId === 'string' &&
        typeof item.name === 'string' &&
        (item.model === null || typeof item.model === 'string'),
    )
  );
}

function save(run: AssistedSendRun, storage: RunStorage) {
  storage.setItem(storageKey(run.runId), JSON.stringify(run));
  return run;
}

export function start(input: AssistedSendRunInput, storage?: RunStorage) {
  const target = storageOrNull(storage);
  if (!target) return null;
  return save(
    {
      ...input,
      index: 0,
      sent: [],
      skipped: [],
    },
    target,
  );
}

export function current(runId: string, storage?: RunStorage) {
  const target = storageOrNull(storage);
  if (!target) return null;

  try {
    const value = target.getItem(storageKey(runId));
    if (!value) return null;
    const parsed: unknown = JSON.parse(value);
    return isAssistedSendRun(parsed) && parsed.runId === runId ? parsed : null;
  } catch {
    return null;
  }
}

export function markSent(runId: string, storage?: RunStorage) {
  const target = storageOrNull(storage);
  const run = current(runId, target ?? undefined);
  const item = run?.items[run.index];
  if (!target || !run || !item || run.sent.includes(item.contactId)) {
    return run;
  }

  return save({ ...run, sent: [...run.sent, item.contactId] }, target);
}

export function skip(runId: string, storage?: RunStorage) {
  const target = storageOrNull(storage);
  const run = current(runId, target ?? undefined);
  const item = run?.items[run.index];
  if (!target || !run || !item || run.sent.includes(item.contactId)) {
    return run;
  }

  return save(
    {
      ...run,
      index: run.index + 1,
      skipped: run.skipped.includes(item.contactId)
        ? run.skipped
        : [...run.skipped, item.contactId],
    },
    target,
  );
}

export function next(runId: string, storage?: RunStorage) {
  const target = storageOrNull(storage);
  const run = current(runId, target ?? undefined);
  const item = run?.items[run.index];
  if (!target || !run || !item || !run.sent.includes(item.contactId)) {
    return run;
  }

  return save({ ...run, index: run.index + 1 }, target);
}

export function summary(run: AssistedSendRun): AssistedSendSummary {
  return { sent: run.sent.length, skipped: run.skipped.length };
}

export function clear(runId: string, storage?: RunStorage) {
  storageOrNull(storage)?.removeItem(storageKey(runId));
}
