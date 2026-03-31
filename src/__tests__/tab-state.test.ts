import {
  tabStateMap,
  getTabState,
  createDefaultTabState,
  toPersistedState,
  fromPersistedState,
} from '../tab-state';

describe('Tab State Management', () => {
  beforeEach(() => {
    tabStateMap.clear();
  });

  // ---- createDefaultTabState ----

  test('createDefaultTabState returns idle state with given tabId', () => {
    const state = createDefaultTabState(42);
    expect(state.tabId).toBe(42);
    expect(state.status).toBe('idle');
    expect(state.videoId).toBeNull();
    expect(state.transcript).toBeNull();
    expect(state.markdownContent).toBeNull();
    expect(state.metadata).toBeNull();
    expect(state.calibratedContent).toBeNull();
    expect(state.selectedLanguage).toBeNull();
    expect(state.includeTimestamp).toBe(true);
    expect(state.errorMessage).toBeNull();
  });

  test('createDefaultTabState defaults tabId to 0', () => {
    const state = createDefaultTabState();
    expect(state.tabId).toBe(0);
  });

  // ---- getTabState ----

  test('getTabState creates new state for unknown tabId', () => {
    expect(tabStateMap.has(100)).toBe(false);
    const state = getTabState(100);
    expect(state.tabId).toBe(100);
    expect(state.status).toBe('idle');
    expect(tabStateMap.has(100)).toBe(true);
  });

  test('getTabState returns existing state for known tabId', () => {
    const state = getTabState(200);
    state.videoId = 'abc123';
    const same = getTabState(200);
    expect(same.videoId).toBe('abc123');
    expect(same).toBe(state); // same reference
  });

  test('getTabState isolates state between different tabIds', () => {
    const s1 = getTabState(1);
    const s2 = getTabState(2);
    s1.markdownContent = 'tab1 content';
    expect(s2.markdownContent).toBeNull();
  });

  // ---- tabStateMap cleanup ----

  test('deleting from tabStateMap removes state', () => {
    getTabState(300);
    expect(tabStateMap.has(300)).toBe(true);
    tabStateMap.delete(300);
    expect(tabStateMap.has(300)).toBe(false);
    // Next getTabState should create fresh state
    const fresh = getTabState(300);
    expect(fresh.status).toBe('idle');
  });

  // ---- toPersistedState / fromPersistedState ----

  test('toPersistedState captures persistable fields and sets savedAt', () => {
    const state = createDefaultTabState(10);
    state.videoId = 'vid1';
    state.markdownContent = '# Hello';
    state.includeTimestamp = false;

    const before = Date.now();
    const persisted = toPersistedState(state);
    const after = Date.now();

    expect(persisted.tabId).toBe(10);
    expect(persisted.videoId).toBe('vid1');
    expect(persisted.markdownContent).toBe('# Hello');
    expect(persisted.includeTimestamp).toBe(false);
    expect(persisted.savedAt).toBeGreaterThanOrEqual(before);
    expect(persisted.savedAt).toBeLessThanOrEqual(after);
    // Should NOT have status or errorMessage
    expect((persisted as any).status).toBeUndefined();
    expect((persisted as any).errorMessage).toBeUndefined();
  });

  test('fromPersistedState restores state with ready status', () => {
    const persisted = {
      tabId: 20,
      videoId: 'vid2',
      transcript: [{ text: 'hello', startTime: 0, duration: 1 }],
      markdownContent: '# Test',
      metadata: { title: 'T', author: 'A', date: '2024-01-01', url: 'http://x', videoId: 'vid2' },
      calibratedContent: 'calibrated',
      selectedLanguage: 'en',
      includeTimestamp: true,
      savedAt: Date.now(),
    };

    const restored = fromPersistedState(persisted);
    expect(restored.tabId).toBe(20);
    expect(restored.videoId).toBe('vid2');
    expect(restored.transcript).toEqual(persisted.transcript);
    expect(restored.markdownContent).toBe('# Test');
    expect(restored.metadata).toEqual(persisted.metadata);
    expect(restored.calibratedContent).toBe('calibrated');
    expect(restored.selectedLanguage).toBe('en');
    expect(restored.includeTimestamp).toBe(true);
    expect(restored.status).toBe('ready');
    expect(restored.errorMessage).toBeNull();
  });

  test('round-trip: toPersistedState then fromPersistedState preserves data', () => {
    const state = createDefaultTabState(50);
    state.videoId = 'roundtrip';
    state.transcript = [{ text: 'seg', startTime: 5, duration: 2 }];
    state.markdownContent = '# Round Trip';
    state.calibratedContent = 'calibrated text';
    state.selectedLanguage = 'zh-Hans';
    state.includeTimestamp = false;

    const persisted = toPersistedState(state);
    const restored = fromPersistedState(persisted);

    expect(restored.tabId).toBe(state.tabId);
    expect(restored.videoId).toBe(state.videoId);
    expect(restored.transcript).toEqual(state.transcript);
    expect(restored.markdownContent).toBe(state.markdownContent);
    expect(restored.calibratedContent).toBe(state.calibratedContent);
    expect(restored.selectedLanguage).toBe(state.selectedLanguage);
    expect(restored.includeTimestamp).toBe(state.includeTimestamp);
  });
});
