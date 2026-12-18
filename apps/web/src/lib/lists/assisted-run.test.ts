import { describe, expect, it } from 'vitest';
import {
  clear,
  current,
  markSent,
  next,
  skip,
  start,
  summary,
} from './assisted-run';

class MemoryStorage {
  values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }

  removeItem(key: string) {
    this.values.delete(key);
  }
}

const runInput = {
  runId: 'run-1',
  ownerId: 'user-1',
  listId: 'list-1',
  listName: 'Perdidos por preço',
  templateBody: 'Olá, {name}!',
  items: [
    {
      contactId: 'contact-1',
      conversationId: 'conversation-1',
      name: 'Ana',
      model: 'ZTX',
    },
    {
      contactId: 'contact-2',
      conversationId: 'conversation-2',
      name: 'Bia',
      model: null,
    },
  ],
};

describe('assisted send run state', () => {
  it('starts and loads a run from its session storage key', () => {
    const storage = new MemoryStorage();
    const run = start(runInput, storage);

    expect(run).toMatchObject({
      ...runInput,
      index: 0,
      sent: [],
      skipped: [],
    });
    expect(current('run-1', storage)).toEqual(run);
    expect(storage.getItem('zenthor:assisted-run:run-1')).toBe(
      JSON.stringify(run),
    );
  });

  it('marks the current contact sent once and advances only after sending', () => {
    const storage = new MemoryStorage();
    start(runInput, storage);

    expect(next('run-1', storage)?.index).toBe(0);
    expect(markSent('run-1', storage)?.sent).toEqual(['contact-1']);
    expect(markSent('run-1', storage)?.sent).toEqual(['contact-1']);
    expect(next('run-1', storage)?.index).toBe(1);
    expect(summary(current('run-1', storage)!)).toEqual({
      sent: 1,
      skipped: 0,
    });
  });

  it('skips the current contact and advances the run', () => {
    const storage = new MemoryStorage();
    start(runInput, storage);

    expect(skip('run-1', storage)).toMatchObject({
      index: 1,
      skipped: ['contact-1'],
    });
    expect(summary(current('run-1', storage)!)).toEqual({
      sent: 0,
      skipped: 1,
    });
  });

  it('returns null for missing, corrupt, or mismatched runs', () => {
    const storage = new MemoryStorage();
    expect(current('missing', storage)).toBeNull();

    storage.setItem('zenthor:assisted-run:run-1', '{');
    expect(current('run-1', storage)).toBeNull();

    storage.setItem(
      'zenthor:assisted-run:run-1',
      JSON.stringify({
        ...runInput,
        runId: 'other',
        index: 0,
        sent: [],
        skipped: [],
      }),
    );
    expect(current('run-1', storage)).toBeNull();
  });

  it('rejects a stored run without an owner id', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'zenthor:assisted-run:run-1',
      JSON.stringify({
        runId: 'run-1',
        listId: 'list-1',
        listName: 'Perdidos por preço',
        templateBody: 'Olá, {name}!',
        items: [],
        index: 0,
        sent: [],
        skipped: [],
      }),
    );

    expect(current('run-1', storage)).toBeNull();
  });

  it('clears a completed run from storage', () => {
    const storage = new MemoryStorage();
    start(runInput, storage);

    clear('run-1', storage);

    expect(current('run-1', storage)).toBeNull();
  });
});
