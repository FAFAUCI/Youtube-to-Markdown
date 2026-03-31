// =========================================================
// Tab State Management Module
// Provides tabId-based state isolation for the Background Service Worker.
// Exported separately for testability.
// =========================================================

import { TabOperationState, PersistedTabState } from './types';

/** Per-tab operation state map (keyed by tabId) */
export const tabStateMap = new Map<number, TabOperationState>();

/** Create a default (idle) tab operation state */
export function createDefaultTabState(tabId: number = 0): TabOperationState {
  return {
    tabId,
    videoId: null,
    transcript: null,
    markdownContent: null,
    metadata: null,
    calibratedContent: null,
    selectedLanguage: null,
    includeTimestamp: true,
    status: 'idle',
    errorMessage: null,
  };
}

/** Get or create the operation state for a given tabId */
export function getTabState(tabId: number): TabOperationState {
  if (!tabStateMap.has(tabId)) {
    tabStateMap.set(tabId, createDefaultTabState(tabId));
  }
  return tabStateMap.get(tabId)!;
}

/** Convert an in-memory TabOperationState to a persistable snapshot */
export function toPersistedState(state: TabOperationState): PersistedTabState {
  return {
    tabId: state.tabId,
    videoId: state.videoId,
    transcript: state.transcript,
    markdownContent: state.markdownContent,
    metadata: state.metadata,
    calibratedContent: state.calibratedContent,
    selectedLanguage: state.selectedLanguage,
    includeTimestamp: state.includeTimestamp,
    savedAt: Date.now(),
  };
}

/** Restore a TabOperationState from a persisted snapshot */
export function fromPersistedState(persisted: PersistedTabState): TabOperationState {
  return {
    tabId: persisted.tabId,
    videoId: persisted.videoId,
    transcript: persisted.transcript,
    markdownContent: persisted.markdownContent,
    metadata: persisted.metadata,
    calibratedContent: persisted.calibratedContent,
    selectedLanguage: persisted.selectedLanguage,
    includeTimestamp: persisted.includeTimestamp,
    status: 'ready',
    errorMessage: null,
  };
}
