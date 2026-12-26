import { parseEntries } from './entries.js';

export const ENTRIES_KEY = 'healthlog_entries_v1';
export const BACKUP_KEY = 'healthlog_backup_meta_v1';

/** Ulæselige data lægges til side, så næste gem ikke overskriver dem. */
export function loadEntries() {
  const raw = localStorage.getItem(ENTRIES_KEY);
  if (raw === null) return { entries: [], isCorrupt: false };
  try {
    return { entries: parseEntries(JSON.parse(raw)), isCorrupt: false };
  } catch {
    localStorage.setItem(`${ENTRIES_KEY}_ulaeselig_${Date.now()}`, raw);
    localStorage.removeItem(ENTRIES_KEY);
    return { entries: [], isCorrupt: true };
  }
}

export function saveEntries(entries) {
  localStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
}

export function loadBackupStatus() {
  try {
    const status = JSON.parse(localStorage.getItem(BACKUP_KEY));
    return { lastBackupAt: status?.lastBackupAt ?? null, unsavedChanges: Number(status?.unsavedChanges) || 0 };
  } catch {
    return { lastBackupAt: null, unsavedChanges: 0 };
  }
}

export function saveBackupStatus(status) {
  localStorage.setItem(BACKUP_KEY, JSON.stringify(status));
}
