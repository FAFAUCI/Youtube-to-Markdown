// =========================================================
// Background Service Worker
// Coordinates messaging between Content Script and Side Panel,
// handles Markdown conversion, LLM API calls, and state management.
// =========================================================

import {
  MessageTypes,
  ExtractTranscriptResponse,
  CompatibilityCheckResult,
  UserPreferences,
  GlossaryEntry,
  CalibrateResult,
  PersistedTabState,
} from './types';
import { convert } from './markdown-converter';
import {
  getAll as getGlossary,
  add as addGlossaryEntry,
  update as updateGlossaryEntry,
  remove as removeGlossaryEntry,
  importBatch as importGlossaryBatch,
  exportAsText as exportGlossaryText,
} from './glossary-manager';
import {
  tabStateMap,
  getTabState,
  createDefaultTabState,
  toPersistedState,
  fromPersistedState,
} from './tab-state';
import { calibrate as llmCalibrate } from './llm-calibrator';
import { handleError } from './error-handler';

// =========================================================
// 6.9 - API Compatibility Check
// =========================================================

/**
 * Check availability of critical Chrome APIs at startup.
 * Returns a result indicating which APIs (if any) are missing.
 */
export function checkAPICompatibility(): CompatibilityCheckResult {
  const requiredAPIs: Array<{ name: string; check: () => boolean }> = [
    { name: 'chrome.sidePanel', check: () => typeof chrome.sidePanel !== 'undefined' },
    { name: 'chrome.storage.local', check: () => typeof chrome.storage?.local !== 'undefined' },
    { name: 'chrome.runtime.sendMessage', check: () => typeof chrome.runtime?.sendMessage === 'function' },
    { name: 'chrome.tabs.sendMessage', check: () => typeof chrome.tabs?.sendMessage === 'function' },
  ];

  const missingAPIs = requiredAPIs
    .filter((api) => !api.check())
    .map((api) => api.name);

  return {
    compatible: missingAPIs.length === 0,
    missingAPIs,
  };
}

// =========================================================
// 6.7 - State Persistence & Restoration
// =========================================================

const MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Restore tab states from chrome.storage.local on startup.
 * Expired entries (> 30 min) are discarded.
 */
async function restoreTabStates(): Promise<void> {
  try {
    const result = await chrome.storage.local.get('persistedTabStates');
    const persistedTabStates: PersistedTabState[] | undefined = result.persistedTabStates;
    if (!persistedTabStates || !Array.isArray(persistedTabStates)) return;

    const now = Date.now();
    for (const saved of persistedTabStates) {
      if (now - saved.savedAt < MAX_AGE_MS) {
        tabStateMap.set(saved.tabId, fromPersistedState(saved));
      }
    }

    // Clean up persisted data after restoration
    await chrome.storage.local.remove('persistedTabStates');
  } catch (error) {
    console.error('[YT-Transcript] Failed to restore tab states:', error);
  }
}

/**
 * Persist all tab states that have meaningful data to chrome.storage.local.
 * Called on chrome.runtime.onSuspend.
 */
function persistTabStates(): void {
  const states: PersistedTabState[] = [];
  for (const [_tabId, state] of tabStateMap.entries()) {
    if (state.transcript || state.calibratedContent) {
      states.push(toPersistedState(state));
    }
  }
  // Use synchronous-style set (best-effort during onSuspend)
  chrome.storage.local.set({ persistedTabStates: states });
}

// =========================================================
// 8.1 - LLM Calibration (delegated to llm-calibrator module)
// =========================================================

// =========================================================
// 6.5 - Message Handler
// =========================================================

/**
 * Handle a message in the context of a specific tab.
 * Returns true if the response will be sent asynchronously.
 */
function handleMessageForTab(
  tabId: number,
  message: { type: string; payload?: any },
  sendResponse: (response: any) => void
): boolean {
  const { type, payload } = message;

  switch (type) {
    // ---- FETCH_TRANSCRIPT ----
    case MessageTypes.FETCH_TRANSCRIPT: {
      const tabState = getTabState(tabId);
      tabState.status = 'fetching';
      tabState.errorMessage = null;

      (async () => {
        try {
          // Forward EXTRACT_TRANSCRIPT to the content script in the same tab
          const csResponse: ExtractTranscriptResponse = await chrome.tabs.sendMessage(
            tabId,
            { type: MessageTypes.EXTRACT_TRANSCRIPT, language: payload?.language }
          );

          if (!csResponse.success || !csResponse.data) {
            tabState.status = 'error';
            tabState.errorMessage = csResponse.error || '转录内容获取失败';
            sendResponse({ success: false, error: tabState.errorMessage });
            return;
          }

          const { metadata, transcript, availableLanguages } = csResponse.data;

          // Convert transcript to Markdown
          tabState.status = 'converting';
          const markdownContent = convert({
            metadata,
            segments: transcript,
            options: {
              includeTimestamp: tabState.includeTimestamp,
              includeFrontMatter: true,
            },
          });

          // Update tab state
          tabState.metadata = metadata;
          tabState.transcript = transcript;
          tabState.markdownContent = markdownContent;
          tabState.videoId = metadata.videoId;
          tabState.selectedLanguage = payload?.language || null;
          tabState.status = 'ready';

          sendResponse({
            success: true,
            data: {
              markdownContent,
              metadata,
              transcript,
              availableLanguages,
            },
          });
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('转录内容获取失败'),
            'fetch-transcript'
          );
          tabState.status = 'error';
          tabState.errorMessage = errorResult.error;
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- CALIBRATE ----
    case MessageTypes.CALIBRATE: {
      const tabState = getTabState(tabId);
      tabState.status = 'calibrating';
      tabState.errorMessage = null;

      (async () => {
        try {
          if (!tabState.markdownContent) {
            tabState.status = 'error';
            tabState.errorMessage = '请先获取转录内容';
            sendResponse({ success: false, error: '请先获取转录内容' });
            return;
          }

          // Get API config
          const configResult = await chrome.storage.local.get('apiConfig');
          const apiConfig = configResult.apiConfig;
          if (!apiConfig || !apiConfig.apiKey) {
            tabState.status = 'error';
            tabState.errorMessage = '请先配置 API 密钥';
            sendResponse({ success: false, error: '请先配置 API 密钥' });
            return;
          }

          // Get glossary
          const glossary = await getGlossary();

          // Call calibrate
          const result: CalibrateResult = await llmCalibrate({
            transcript: tabState.markdownContent,
            glossary,
            apiConfig,
          });

          if (!result.success) {
            tabState.status = 'error';
            tabState.errorMessage = result.error || 'AI 校准失败';
            sendResponse({ success: false, error: result.error });
            return;
          }

          tabState.calibratedContent = result.calibratedText || null;
          tabState.status = 'ready';
          sendResponse({ success: true, data: { calibratedContent: result.calibratedText } });
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('AI 校准失败'),
            'calibrate'
          );
          tabState.status = 'error';
          tabState.errorMessage = errorResult.error;
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- GET_SETTINGS ----
    case MessageTypes.GET_SETTINGS: {
      (async () => {
        try {
          const result = await chrome.storage.local.get(['preferences', 'apiConfig']);
          sendResponse({
            success: true,
            data: {
              preferences: result.preferences || null,
              apiConfig: result.apiConfig || null,
            },
          });
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('读取设置失败'),
            'get-settings'
          );
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- SAVE_SETTINGS ----
    case MessageTypes.SAVE_SETTINGS: {
      (async () => {
        try {
          const toSave: Record<string, any> = {};
          if (payload?.preferences) {
            toSave.preferences = payload.preferences as UserPreferences;
          }
          if (payload?.apiConfig) {
            toSave.apiConfig = payload.apiConfig;
          }
          await chrome.storage.local.set(toSave);
          sendResponse({ success: true });
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('保存设置失败'),
            'save-settings'
          );
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- GET_GLOSSARY ----
    case MessageTypes.GET_GLOSSARY: {
      (async () => {
        try {
          const entries = await getGlossary();
          sendResponse({ success: true, data: entries });
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('读取词库失败'),
            'get-glossary'
          );
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- SAVE_GLOSSARY ----
    case MessageTypes.SAVE_GLOSSARY: {
      (async () => {
        try {
          if (payload?.action === 'add') {
            const result = await addGlossaryEntry(payload.entry);
            sendResponse(result);
          } else if (payload?.action === 'update') {
            const result = await updateGlossaryEntry(payload.id, payload.fields);
            sendResponse(result);
          } else if (payload?.action === 'remove') {
            const result = await removeGlossaryEntry(payload.id);
            sendResponse(result);
          } else {
            sendResponse({ success: false, error: '未知的词库操作' });
          }
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('词库操作失败'),
            'save-glossary'
          );
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- IMPORT_GLOSSARY ----
    case MessageTypes.IMPORT_GLOSSARY: {
      (async () => {
        try {
          const result = await importGlossaryBatch(payload?.text || '');
          sendResponse({ success: true, data: result });
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('词库导入失败'),
            'import-glossary'
          );
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- EXPORT_GLOSSARY ----
    case MessageTypes.EXPORT_GLOSSARY: {
      (async () => {
        try {
          const text = await exportGlossaryText();
          sendResponse({ success: true, data: text });
        } catch (error) {
          const errorResult = handleError(
            error instanceof Error ? error : new Error('词库导出失败'),
            'export-glossary'
          );
          sendResponse(errorResult);
        }
      })();
      return true; // async
    }

    // ---- HEALTH_CHECK ----
    case MessageTypes.HEALTH_CHECK: {
      sendResponse({ alive: true });
      return false; // synchronous
    }

    // ---- RESTORE_STATE ----
    case MessageTypes.RESTORE_STATE: {
      const tabState = getTabState(tabId);
      // Return the current in-memory state for this tab
      sendResponse({
        success: true,
        data: {
          videoId: tabState.videoId,
          transcript: tabState.transcript,
          markdownContent: tabState.markdownContent,
          metadata: tabState.metadata,
          calibratedContent: tabState.calibratedContent,
          selectedLanguage: tabState.selectedLanguage,
          includeTimestamp: tabState.includeTimestamp,
          status: tabState.status,
        },
      });
      return false; // synchronous
    }

    default:
      return false;
  }
}

// =========================================================
// 6.1 / 6.5 - Top-level Event Listeners
// Must be registered synchronously for Service Worker wake-up.
// =========================================================

// Message listener — routes by sender.tab.id
chrome.runtime.onMessage.addListener(
  (message: { type: string; payload?: any }, sender, sendResponse) => {
    const tabId = sender.tab?.id;

    // HEALTH_CHECK works without tab context
    if (message.type === MessageTypes.HEALTH_CHECK) {
      sendResponse({ alive: true });
      return false;
    }

    if (tabId) {
      // Message from content script — has tab context
      return handleMessageForTab(tabId, message, sendResponse);
    }

    // Message from Side Panel (no sender.tab) — resolve active tab
    (async () => {
      try {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) {
          sendResponse({ success: false, error: '无法获取当前标签页' });
          return;
        }
        // handleMessageForTab may return true (async) — we're already async here,
        // so we call it and let it use sendResponse directly
        handleMessageForTab(activeTab.id, message, sendResponse);
      } catch (error) {
        console.error('[YT-Transcript] Failed to resolve active tab:', error);
        sendResponse({ success: false, error: '无法获取当前标签页' });
      }
    })();
    return true; // async response
  }
);

// 6.1 - Clean up state when a tab is closed
chrome.tabs.onRemoved.addListener((tabId: number) => {
  tabStateMap.delete(tabId);
});

// =========================================================
// 6.6 - Extension Icon Click → Toggle Side Panel
// =========================================================

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  try {
    // Open the side panel for the clicked tab
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (error) {
    console.error('[YT-Transcript] Failed to toggle side panel:', error);
  }
});

// =========================================================
// 6.7 - Persist state on Service Worker suspend
// =========================================================

chrome.runtime.onSuspend.addListener(() => {
  persistTabStates();
});

// =========================================================
// Startup: restore state & check compatibility
// =========================================================

(async () => {
  const compat = checkAPICompatibility();
  if (!compat.compatible) {
    console.warn('[YT-Transcript] Missing APIs:', compat.missingAPIs);
  }

  await restoreTabStates();
  console.log('[YT-Transcript] Background service worker initialized');
})();
