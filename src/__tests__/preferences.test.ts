import {
  getPreferences,
  savePreferences,
  getDefaultPreferences,
  setStorageAdapter,
} from '../preferences';
import { StorageAdapter } from '../glossary-manager';
import { UserPreferences } from '../types';

// =========================================================
// In-memory mock storage adapter
// =========================================================

class MockStorageAdapter implements StorageAdapter {
  private store: Record<string, any> = {};

  async get(key: string): Promise<any> {
    return this.store[key];
  }

  async set(key: string, value: any): Promise<void> {
    this.store[key] = value;
  }

  clear(): void {
    this.store = {};
  }
}

// =========================================================
// Tests
// =========================================================

describe('Preferences', () => {
  let mockStorage: MockStorageAdapter;

  beforeEach(() => {
    mockStorage = new MockStorageAdapter();
    setStorageAdapter(mockStorage);
  });

  // ----- getDefaultPreferences -----

  test('getDefaultPreferences returns correct defaults', () => {
    const defaults = getDefaultPreferences();
    expect(defaults).toEqual({
      includeTimestamp: true,
      panelWidth: 360,
      theme: 'system',
    });
  });

  test('getDefaultPreferences returns a new object each time', () => {
    const a = getDefaultPreferences();
    const b = getDefaultPreferences();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });

  // ----- getPreferences -----

  test('getPreferences returns defaults when nothing stored', async () => {
    const prefs = await getPreferences();
    expect(prefs).toEqual({
      includeTimestamp: true,
      panelWidth: 360,
      theme: 'system',
    });
  });

  test('getPreferences returns stored values', async () => {
    const stored: UserPreferences = {
      includeTimestamp: false,
      panelWidth: 500,
      theme: 'dark',
    };
    await mockStorage.set('preferences', stored);

    const prefs = await getPreferences();
    expect(prefs).toEqual(stored);
  });

  test('getPreferences merges defaults for missing fields', async () => {
    // Store only partial preferences
    await mockStorage.set('preferences', { theme: 'light' });

    const prefs = await getPreferences();
    expect(prefs).toEqual({
      includeTimestamp: true,
      panelWidth: 360,
      theme: 'light',
    });
  });

  test('getPreferences returns defaults for non-object stored value', async () => {
    await mockStorage.set('preferences', 'invalid');

    const prefs = await getPreferences();
    expect(prefs).toEqual(getDefaultPreferences());
  });

  test('getPreferences returns defaults for null stored value', async () => {
    await mockStorage.set('preferences', null);

    const prefs = await getPreferences();
    expect(prefs).toEqual(getDefaultPreferences());
  });

  // ----- savePreferences -----

  test('savePreferences writes to storage', async () => {
    const prefs: UserPreferences = {
      includeTimestamp: false,
      panelWidth: 450,
      theme: 'dark',
    };

    await savePreferences(prefs);

    const stored = await mockStorage.get('preferences');
    expect(stored).toEqual(prefs);
  });

  test('savePreferences overwrites previous values', async () => {
    await savePreferences({
      includeTimestamp: true,
      panelWidth: 360,
      theme: 'system',
    });

    const updated: UserPreferences = {
      includeTimestamp: false,
      panelWidth: 280,
      theme: 'light',
    };
    await savePreferences(updated);

    const stored = await mockStorage.get('preferences');
    expect(stored).toEqual(updated);
  });

  // ----- round-trip -----

  test('save then get returns equivalent preferences', async () => {
    const prefs: UserPreferences = {
      includeTimestamp: false,
      panelWidth: 500,
      theme: 'dark',
    };

    await savePreferences(prefs);
    const loaded = await getPreferences();
    expect(loaded).toEqual(prefs);
  });
});
