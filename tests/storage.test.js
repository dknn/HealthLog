import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ENTRIES_KEY, loadBackupStatus, loadEntries, saveBackupStatus, saveEntries } from '../js/storage.js';

const entry = { id: 'a', timestamp: '2026-01-01T12:00:00.000Z', score: 5, tags: ['Stress'], note: 'Kaffe' };
let stored;

beforeEach(() => {
  stored = new Map();
  const localStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: key => stored.delete(key)
  };
  Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true });
});

test('en ny enhed starter med en tom log', () => {
  assert.deepEqual(loadEntries(), { entries: [], isCorrupt: false });
});

test('gemte registreringer kan læses igen', () => {
  saveEntries([entry]);
  assert.deepEqual(loadEntries(), { entries: [entry], isCorrupt: false });
});

test('ulæselige data lægges til side i stedet for at gå tabt', () => {
  stored.set(ENTRIES_KEY, '{ødelagt');
  assert.deepEqual(loadEntries(), { entries: [], isCorrupt: true });
  assert.equal(stored.has(ENTRIES_KEY), false);
  assert.deepEqual([...stored.values()], ['{ødelagt']);
});

test('backupstatus kan gemmes og læses igen', () => {
  const status = { lastBackupAt: '2026-01-01T12:00:00.000Z', unsavedChanges: 3 };
  saveBackupStatus(status);
  assert.deepEqual(loadBackupStatus(), status);
});

test('manglende eller ulæselig backupstatus giver standardværdier', () => {
  const defaults = { lastBackupAt: null, unsavedChanges: 0 };
  assert.deepEqual(loadBackupStatus(), defaults);
  saveBackupStatus(defaults);
  stored.set([...stored.keys()][0], '{ødelagt');
  assert.deepEqual(loadBackupStatus(), defaults);
});
