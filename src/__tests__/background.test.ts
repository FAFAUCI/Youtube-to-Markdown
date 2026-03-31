/**
 * Tests for Background Service Worker logic.
 * Tests checkAPICompatibility, message handling, tab cleanup,
 * side panel toggle, and state persistence.
 */

// =========================================================
// Chrome API Mocks — must be set up BEFORE importing background
// =========================================================

const mockStorageData: Record<string, any> = {};

const mockChromeStorage = {
  local: {
    get: jest.fn((keys: string | string[]) => {
      const result: Record<string, any> = {};
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const k of keyList) {
        if (mockStorageData[k] !== undefined) {
          result[k] = mockStorageData[k];
        }
      }
      return Promise.resolve(result);
    }),
    set: jest.fn((items: Record<string, any>) => {
      Object.assign(mockStorageData, items);
      return Promise.resolve();
    }),
    remove: jest.fn((keys: string | string[]) => {
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const k of keyList) {
        delete mockStorageData[k];
      }
      return Promise.resolve();
    }),
  },
};

const mockListeners: Record<string, Function[]> = {
  onMessage: [],
  onRemoved: [],
  onClicked: [],
  onSuspend: [],
};

(globalThis as any).chrome = {
  storage: mockChromeStorage,
  runtime: {
    id: 'test-extension-id',
    sendMessage: jest.fn(),
    onMessage: {
      addListener: jest.fn((fn: Function) => {
        mockListeners.onMessage.push(fn);
      }),
    },
    onSuspend: {
      addListener: jest.fn((fn: Function) => {
        mockListeners.onSuspend.push(fn);
      }),
    },
  },
  tabs: {
    sendMessage: jest.fn(),
    onRemoved: {
      addListener: jest.fn((fn: Function) => {
        mockListeners.onRemoved.push(fn);
      }),
    },
  },
  action: {
    onClicked: {
      addListener: jest.fn((fn: Function) => {
        mockListeners.onClicked.push(fn);
      }),
    },
  },
  sidePanel: {
    open: jest.fn(() => Promise.resolve()),
  },
};

// Import after chrome mock is set up
import { checkAPICompatibility } from '../background';
import { tabStateMap, getTabState } from '../tab-state';

// =========================================================
// Helpers
// =========================================================

function getHandler(name: string): Function {
  return mockListeners[name][0];
}

function createSender(tabId: number) {
  return { tab: { id: tabId } };
}

// =========================================================
// Tests
// =========================================================

describe('Background Service Worker', () => {
  beforeEach(() => {
    tabStateMap.clear();
    Object.keys(mockStorageData).forEach((k) => delete mockStorageData[k]);
    jest.clearAllMocks();
  });

  // ---- 6.9: API Compatibility Check ----

  describe('checkAPICompatibility', () => {
    test('returns compatible when all APIs are available', () => {
      const result = checkAPICompatibility();
      expect(result.compatible).toBe(true);
      expect(result.missingAPIs).toEqual([]);
    });

    test('detects missing sidePanel API', () => {
      const original = (globalThis as any).chrome.sidePanel;
      delete (globalThis as any).chrome.sidePanel;
      const result = checkAPICompatibility();
      expect(result.compatible).toBe(false);
      expect(result.missingAPIs).toContain('chrome.sidePanel');
      (globalThis as any).chrome.sidePanel = original;
    });

    test('detects missing storage.local API', () => {
      const original = (globalThis as any).chrome.storage;
      (globalThis as any).chrome.storage = {};
      const result = checkAPICompatibility();
      expect(result.compatible).toBe(false);
      expect(result.missingAPIs).toContain('chrome.storage.local');
      (globalThis as any).chrome.storage = original;
    });
  });

  // ---- 6.1: Tab cleanup on removal ----

  describe('tab cleanup', () => {
    test('onRemoved listener is registered', () => {
      expect(mockListeners.onRemoved.length).toBeGreaterThan(0);
    });

    test('removes tab state when tab is closed', () => {
      getTabState(999);
      expect(tabStateMap.has(999)).toBe(true);
      getHandler('onRemoved')(999);
      expect(tabStateMap.has(999)).toBe(false);
    });
  });

  // ---- 6.5: Message handling ----

  describe('message handling', () => {
    test('onMessage listener is registered', () => {
      expect(mockListeners.onMessage.length).toBeGreaterThan(0);
    });

    test('HEALTH_CHECK responds with alive: true (with tab)', () => {
      const sendResponse = jest.fn();
      const result = getHandler('onMessage')(
        { type: 'HEALTH_CHECK' },
        createSender(1),
        sendResponse
      );
      expect(sendResponse).toHaveBeenCalledWith({ alive: true });
      expect(result).toBe(false);
    });

    test('HEALTH_CHECK works without tab context', () => {
      const sendResponse = jest.fn();
      getHandler('onMessage')({ type: 'HEALTH_CHECK' }, {}, sendResponse);
      expect(sendResponse).toHaveBeenCalledWith({ alive: true });
    });

    test('RESTORE_STATE returns current tab state', () => {
      const state = getTabState(10);
      state.videoId = 'test-vid';
      state.markdownContent = '# Test';

      const sendResponse = jest.fn();
      getHandler('onMessage')(
        { type: 'RESTORE_STATE' },
        createSender(10),
        sendResponse
      );

      expect(sendResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            videoId: 'test-vid',
            markdownContent: '# Test',
          }),
        })
      );
    });

    test('FETCH_TRANSCRIPT returns true (async) and calls content script', async () => {
      const mockCSResponse = {
        success: true,
        data: {
          metadata: {
            title: 'Test Video',
            author: 'Author',
            date: '2024-01-01',
            url: 'https://youtube.com/watch?v=abc',
            videoId: 'abc',
          },
          transcript: [{ text: 'Hello world', startTime: 0, duration: 2 }],
          availableLanguages: [{ code: 'en', label: 'English', isDefault: true }],
        },
      };
      (chrome.tabs.sendMessage as jest.Mock).mockResolvedValue(mockCSResponse);

      const sendResponse = jest.fn();
      const result = getHandler('onMessage')(
        { type: 'FETCH_TRANSCRIPT', payload: { language: 'en' } },
        createSender(5),
        sendResponse
      );
      expect(result).toBe(true);

      // Wait for async handler
      await new Promise((r) => setTimeout(r, 50));

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
        type: 'EXTRACT_TRANSCRIPT',
        language: 'en',
      });
      expect(sendResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            markdownContent: expect.any(String),
          }),
        })
      );

      // Tab state should be updated
      const tabState = getTabState(5);
      expect(tabState.videoId).toBe('abc');
      expect(tabState.status).toBe('ready');
    });

    test('FETCH_TRANSCRIPT handles content script error', async () => {
      (chrome.tabs.sendMessage as jest.Mock).mockResolvedValue({
        success: false,
        error: '该视频暂无可用的转录内容',
      });

      const sendResponse = jest.fn();
      getHandler('onMessage')(
        { type: 'FETCH_TRANSCRIPT', payload: {} },
        createSender(6),
        sendResponse
      );

      await new Promise((r) => setTimeout(r, 50));

      expect(sendResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: '该视频暂无可用的转录内容',
        })
      );
      expect(getTabState(6).status).toBe('error');
    });

    test('GET_SETTINGS reads from storage', async () => {
      mockStorageData.preferences = { includeTimestamp: true, panelWidth: 400, theme: 'dark' };
      mockStorageData.apiConfig = { apiKey: 'key', endpoint: 'url', model: 'gpt' };

      const sendResponse = jest.fn();
      getHandler('onMessage')(
        { type: 'GET_SETTINGS' },
        createSender(1),
        sendResponse
      );

      await new Promise((r) => setTimeout(r, 50));

      expect(sendResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            preferences: expect.objectContaining({ theme: 'dark' }),
            apiConfig: expect.objectContaining({ apiKey: 'key' }),
          }),
        })
      );
    });

    test('SAVE_SETTINGS writes to storage', async () => {
      const sendResponse = jest.fn();
      getHandler('onMessage')(
        {
          type: 'SAVE_SETTINGS',
          payload: { preferences: { includeTimestamp: false, panelWidth: 300, theme: 'light' } },
        },
        createSender(1),
        sendResponse
      );

      await new Promise((r) => setTimeout(r, 50));

      expect(sendResponse).toHaveBeenCalledWith({ success: true });
      expect(mockStorageData.preferences).toEqual({
        includeTimestamp: false,
        panelWidth: 300,
        theme: 'light',
      });
    });

    test('unknown message type returns false', () => {
      const sendResponse = jest.fn();
      const result = getHandler('onMessage')(
        { type: 'UNKNOWN_TYPE' },
        createSender(1),
        sendResponse
      );
      expect(result).toBe(false);
      expect(sendResponse).not.toHaveBeenCalled();
    });
  });

  // ---- 6.6: Extension icon click ----

  describe('extension icon click', () => {
    test('onClicked listener is registered', () => {
      expect(mockListeners.onClicked.length).toBeGreaterThan(0);
    });

    test('opens side panel on icon click', async () => {
      const handler = getHandler('onClicked');
      await handler({ id: 42 });
      expect(chrome.sidePanel.open).toHaveBeenCalledWith({ tabId: 42 });
    });

    test('does nothing when tab has no id', async () => {
      const handler = getHandler('onClicked');
      await handler({});
      expect(chrome.sidePanel.open).not.toHaveBeenCalled();
    });
  });

  // ---- 6.7: State persistence ----

  describe('state persistence', () => {
    test('onSuspend listener is registered', () => {
      expect(mockListeners.onSuspend.length).toBeGreaterThan(0);
    });

    test('onSuspend persists tab states with data', () => {
      const state = getTabState(100);
      state.transcript = [{ text: 'hello', startTime: 0, duration: 1 }];
      state.markdownContent = '# Hello';

      // Also add an empty tab (should NOT be persisted)
      getTabState(200);

      getHandler('onSuspend')();

      expect(chrome.storage.local.set).toHaveBeenCalled();
      const savedStates = mockStorageData.persistedTabStates;
      expect(savedStates).toHaveLength(1);
      expect(savedStates[0].tabId).toBe(100);
    });
  });
});
