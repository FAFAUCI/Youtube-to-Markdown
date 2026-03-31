import { UserPreferences } from './types';
import { StorageAdapter, ChromeStorageAdapter } from './glossary-manager';

// =========================================================
// Constants
// =========================================================

const PREFERENCES_KEY = 'preferences';

const DEFAULT_PREFERENCES: UserPreferences = {
  includeTimestamp: true,
  panelWidth: 360,
  theme: 'system',
};

// =========================================================
// Preferences Module
// =========================================================

let storage: StorageAdapter = new ChromeStorageAdapter();

/** Replace the storage adapter (useful for testing) */
export function setStorageAdapter(adapter: StorageAdapter): void {
  storage = adapter;
}

/** Return the default preferences object */
export function getDefaultPreferences(): UserPreferences {
  return { ...DEFAULT_PREFERENCES };
}

/** Read preferences from storage, merging with defaults for any missing fields */
export async function getPreferences(): Promise<UserPreferences> {
  const stored = await storage.get(PREFERENCES_KEY);
  if (!stored || typeof stored !== 'object') {
    return getDefaultPreferences();
  }
  return { ...DEFAULT_PREFERENCES, ...stored };
}

/** Write preferences to storage */
export async function savePreferences(prefs: UserPreferences): Promise<void> {
  await storage.set(PREFERENCES_KEY, prefs);
}
