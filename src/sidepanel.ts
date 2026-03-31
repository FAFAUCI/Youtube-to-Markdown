// =========================================================
// Side Panel UI Logic
// Handles user interactions, state management, and communication
// with the Background Service Worker.
// =========================================================

import { MessageTypes, PanelState, LanguageOption, GlossaryEntry } from './types';
import { sanitizeFilename, convert } from './markdown-converter';

// =========================================================
// 10.2 - Panel State Management
// =========================================================

const state: PanelState = {
  status: 'idle',
  transcript: null,
  markdownContent: null,
  metadata: null,
  availableLanguages: [],
  selectedLanguage: null,
  includeTimestamp: true,
  errorMessage: null,
};

/** Calibrated content stored separately from original */
let calibratedContent: string | null = null;

/** Which tab is active: 'original' or 'calibrated' */
let activeTab: 'original' | 'calibrated' = 'original';

/** Last action for retry (Task 10.6) */
let lastAction: (() => void) | null = null;

// =========================================================
// DOM Element References
// =========================================================

function $(id: string): HTMLElement {
  return document.getElementById(id)!;
}

const btnFetch = $('btn-fetch') as HTMLButtonElement;
const selectLanguage = $('select-language') as HTMLSelectElement;
const chkTimestamp = $('chk-timestamp') as HTMLInputElement;
const btnCalibrate = $('btn-calibrate') as HTMLButtonElement;
const btnSettings = $('btn-settings') as HTMLButtonElement;
const btnCopy = $('btn-copy') as HTMLButtonElement;
const btnDownload = $('btn-download') as HTMLButtonElement;
const disconnectBanner = $('disconnect-banner');
const btnRefresh = $('btn-refresh') as HTMLButtonElement;
const statusBar = $('status-bar');
const statusText = $('status-text');
const btnRetry = $('btn-retry') as HTMLButtonElement;
const loadingEl = $('loading');
const loadingText = $('loading-text');
const previewEl = $('preview');
const previewPlaceholder = $('preview-placeholder');
const tabBar = $('tab-bar');
const tabOriginal = $('tab-original') as HTMLButtonElement;
const tabCalibrated = $('tab-calibrated') as HTMLButtonElement;
const settingsOverlay = $('settings-overlay');
const btnSettingsCancel = $('btn-settings-cancel') as HTMLButtonElement;
const btnSettingsSave = $('btn-settings-save') as HTMLButtonElement;
const inputApiEndpoint = $('input-api-endpoint') as HTMLInputElement;
const inputApiKey = $('input-api-key') as HTMLInputElement;
const inputApiModel = $('input-api-model') as HTMLInputElement;

// Glossary Management DOM References (Task 12.1)
const glossaryOverlay = $('glossary-overlay');
const btnGlossaryOpen = $('btn-glossary-open') as HTMLButtonElement;
const btnGlossaryClose = $('btn-glossary-close') as HTMLButtonElement;
const btnGlossaryDone = $('btn-glossary-done') as HTMLButtonElement;
const btnGlossaryAdd = $('btn-glossary-add') as HTMLButtonElement;
const btnGlossaryImport = $('btn-glossary-import') as HTMLButtonElement;
const btnGlossaryExport = $('btn-glossary-export') as HTMLButtonElement;
const inputGlossaryOriginal = $('input-glossary-original') as HTMLInputElement;
const inputGlossaryCorrect = $('input-glossary-correct') as HTMLInputElement;
const textareaGlossaryImport = $('textarea-glossary-import') as HTMLTextAreaElement;
const glossaryListEl = $('glossary-list');
const glossaryListEmpty = $('glossary-list-empty');
const glossaryErrorEl = $('glossary-error');

// =========================================================
// 10.2 - State Transition & UI Update
// =========================================================

function setState(updates: Partial<PanelState>): void {
  Object.assign(state, updates);
  updateUI();
}

function updateUI(): void {
  const { status } = state;

  // Loading indicator
  if (status === 'loading' || status === 'calibrating') {
    loadingEl.classList.remove('hidden');
    loadingText.textContent = status === 'calibrating' ? 'AI 校准中...' : '加载中...';
  } else {
    loadingEl.classList.add('hidden');
  }

  // Preview content — show based on active tab
  const displayContent = activeTab === 'calibrated' && calibratedContent
    ? calibratedContent
    : state.markdownContent;

  if (displayContent) {
    previewPlaceholder.classList.add('hidden');
    previewEl.textContent = displayContent;
  } else {
    previewPlaceholder.classList.remove('hidden');
    previewEl.textContent = '';
    previewEl.appendChild(previewPlaceholder);
  }

  // Show tab bar only when we have calibrated content
  if (calibratedContent && state.markdownContent) {
    tabBar.classList.remove('hidden');
    tabOriginal.classList.toggle('active', activeTab === 'original');
    tabCalibrated.classList.toggle('active', activeTab === 'calibrated');
  } else {
    tabBar.classList.add('hidden');
  }

  // Button states (Task 10.2: disable copy/download when no transcript)
  const hasContent = !!state.markdownContent;
  btnCopy.disabled = !hasContent;
  btnDownload.disabled = !hasContent;
  btnCalibrate.disabled = !hasContent || status === 'calibrating' || status === 'loading';
  btnFetch.disabled = status === 'loading' || status === 'calibrating';

  // Language selector
  selectLanguage.disabled = state.availableLanguages.length === 0;

  // Error display (Task 10.6)
  if (status === 'error' && state.errorMessage) {
    showStatus(state.errorMessage, 'error', !!lastAction);
  } else {
    hideStatus();
  }
}

// =========================================================
// 10.6 - Status Messages & Error Display
// =========================================================

function showStatus(message: string, type: 'error' | 'success' | 'warning', showRetry = false): void {
  statusBar.classList.remove('hidden', 'error', 'success', 'warning');
  statusBar.classList.add(type);
  statusText.textContent = message;

  if (showRetry) {
    btnRetry.classList.remove('hidden');
  } else {
    btnRetry.classList.add('hidden');
  }
}

function hideStatus(): void {
  statusBar.classList.add('hidden');
}

function showSuccessToast(message: string): void {
  showStatus(message, 'success', false);
  setTimeout(() => {
    // Only hide if still showing a success message
    if (statusBar.classList.contains('success')) {
      hideStatus();
    }
  }, 2000);
}

// =========================================================
// 10.3 - Message Communication with Service Worker
// =========================================================

async function sendMessage(type: string, payload?: any): Promise<any> {
  try {
    const response = await chrome.runtime.sendMessage({ type, payload });
    return response;
  } catch (error) {
    console.error(`[YT-Transcript] sendMessage(${type}) failed:`, error);
    throw error;
  }
}

// =========================================================
// 10.3 - Fetch Transcript
// =========================================================

async function fetchTranscript(language?: string): Promise<void> {
  lastAction = () => fetchTranscript(language);
  calibratedContent = null;
  activeTab = 'original';
  setState({ status: 'loading', errorMessage: null });

  try {
    const response = await sendMessage(MessageTypes.FETCH_TRANSCRIPT, { language });

    if (!response?.success) {
      const errorMsg = response?.error || '转录内容获取失败';
      setState({ status: 'error', errorMessage: errorMsg });
      return;
    }

    const { markdownContent, metadata, availableLanguages, transcript } = response.data;

    setState({
      status: 'preview',
      markdownContent,
      metadata,
      transcript: transcript || null,
      availableLanguages: availableLanguages || [],
      selectedLanguage: language || null,
      errorMessage: null,
    });

    // Populate language selector
    populateLanguages(availableLanguages || []);
  } catch (error) {
    const msg = getErrorMessage(error);
    setState({ status: 'error', errorMessage: msg });
  }
}

// =========================================================
// 10.3 - Calibrate
// =========================================================

async function calibrateTranscript(): Promise<void> {
  if (!state.markdownContent) return;

  lastAction = () => calibrateTranscript();
  setState({ status: 'calibrating', errorMessage: null });

  try {
    const response = await sendMessage(MessageTypes.CALIBRATE);

    if (!response?.success) {
      const errorMsg = response?.error || 'AI 校准失败';
      // Check if it's an API config issue (Task 10.6)
      if (errorMsg.includes('API') || errorMsg.includes('密钥')) {
        setState({ status: 'error', errorMessage: errorMsg + '。请在设置中配置 API。' });
        return;
      }
      setState({ status: 'error', errorMessage: errorMsg });
      return;
    }

    const { calibratedContent: calResult } = response.data;
    if (calResult) {
      calibratedContent = calResult;
      activeTab = 'calibrated';
    }
    setState({
      status: 'preview',
      errorMessage: null,
    });

    showSuccessToast('AI 校准完成');
  } catch (error) {
    const msg = getErrorMessage(error);
    setState({ status: 'error', errorMessage: msg });
  }
}

// =========================================================
// Language Selector
// =========================================================

function populateLanguages(languages: LanguageOption[]): void {
  // Clear existing options except the first placeholder
  while (selectLanguage.options.length > 1) {
    selectLanguage.remove(1);
  }

  for (const lang of languages) {
    const option = document.createElement('option');
    option.value = lang.code;
    option.textContent = lang.label;
    if (lang.isDefault) {
      option.selected = true;
    }
    selectLanguage.appendChild(option);
  }

  selectLanguage.disabled = languages.length === 0;
}

// =========================================================
// 10.3 - Settings (GET_SETTINGS / SAVE_SETTINGS)
// =========================================================

async function loadSettings(): Promise<void> {
  try {
    const response = await sendMessage(MessageTypes.GET_SETTINGS);
    if (response?.success && response.data) {
      const { preferences, apiConfig } = response.data;

      // Restore timestamp preference
      if (preferences) {
        state.includeTimestamp = preferences.includeTimestamp ?? true;
        chkTimestamp.checked = state.includeTimestamp;
      }

      // Populate settings form
      if (apiConfig) {
        inputApiEndpoint.value = apiConfig.endpoint || '';
        inputApiKey.value = apiConfig.apiKey || '';
        inputApiModel.value = apiConfig.model || '';
      }
    }
  } catch (error) {
    console.error('[YT-Transcript] Failed to load settings:', error);
  }
}

async function saveSettings(): Promise<void> {
  try {
    const apiConfig = {
      endpoint: inputApiEndpoint.value.trim(),
      apiKey: inputApiKey.value.trim(),
      model: inputApiModel.value.trim(),
    };

    await sendMessage(MessageTypes.SAVE_SETTINGS, { apiConfig });
    settingsOverlay.classList.add('hidden');
    showSuccessToast('设置已保存');
  } catch (error) {
    console.error('[YT-Transcript] Failed to save settings:', error);
    showStatus('保存设置失败', 'error', false);
  }
}

// =========================================================
// 10.3 - Copy & Download (delegated to File_Downloader)
// =========================================================

async function copyToClipboard(): Promise<void> {
  const content = activeTab === 'calibrated' && calibratedContent
    ? calibratedContent : state.markdownContent;
  if (!content) return;

  try {
    await navigator.clipboard.writeText(content);
    showSuccessToast('已复制到剪贴板');
  } catch (error) {
    console.error('[YT-Transcript] Copy failed:', error);
    showStatus('复制失败，请重试', 'error', false);
  }
}

function downloadMarkdown(): void {
  const content = activeTab === 'calibrated' && calibratedContent
    ? calibratedContent : state.markdownContent;
  if (!content || !state.metadata) return;

  const suffix = activeTab === 'calibrated' ? '-AI校准版' : '';
  const filename = sanitizeFilename(state.metadata.title) + suffix + '.md';
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showSuccessToast('下载成功');
}

// =========================================================
// 10.3 - Timestamp Toggle (re-render preview)
// =========================================================

async function handleTimestampChange(): Promise<void> {
  state.includeTimestamp = chkTimestamp.checked;

  // Save preference
  try {
    await sendMessage(MessageTypes.SAVE_SETTINGS, {
      preferences: { includeTimestamp: state.includeTimestamp },
    });
  } catch {
    // Non-critical, continue
  }

  // Re-convert with new timestamp option using stored transcript data
  if (state.transcript && state.metadata) {
    const markdownContent = convert({
      metadata: state.metadata,
      segments: state.transcript,
      options: {
        includeTimestamp: state.includeTimestamp,
        includeFrontMatter: true,
      },
    });
    setState({ markdownContent, status: 'preview' });
  }
}

// =========================================================
// 10.4 - Heartbeat Detection & Disconnect Prompt
// =========================================================

let heartbeatInterval: ReturnType<typeof setInterval> | null = null;
let heartbeatFailCount = 0;
const HEARTBEAT_INTERVAL_MS = 5000;
const HEARTBEAT_MAX_FAILURES = 1;

function startHeartbeat(): void {
  if (heartbeatInterval) return;

  heartbeatInterval = setInterval(async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type: MessageTypes.HEALTH_CHECK });
      if (response?.alive) {
        heartbeatFailCount = 0;
        disconnectBanner.classList.add('hidden');
      } else {
        handleHeartbeatFailure();
      }
    } catch {
      handleHeartbeatFailure();
    }
  }, HEARTBEAT_INTERVAL_MS);
}

function stopHeartbeat(): void {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
}

function handleHeartbeatFailure(): void {
  heartbeatFailCount++;
  if (heartbeatFailCount >= HEARTBEAT_MAX_FAILURES) {
    stopHeartbeat();
    showDisconnectedUI();
  }
}

function showDisconnectedUI(): void {
  disconnectBanner.classList.remove('hidden');
  // Disable all action buttons
  btnFetch.disabled = true;
  btnCalibrate.disabled = true;
  btnCopy.disabled = true;
  btnDownload.disabled = true;
}

// =========================================================
// 10.5 - State Restoration on Page Load
// =========================================================

async function restoreState(): Promise<void> {
  try {
    const response = await sendMessage(MessageTypes.RESTORE_STATE);

    if (response?.success && response.data) {
      const {
        transcript,
        markdownContent,
        metadata,
        calibratedContent,
        selectedLanguage,
        includeTimestamp,
        status,
      } = response.data;

      // Restore state if there's meaningful data
      if (markdownContent || transcript) {
        state.transcript = transcript;
        state.markdownContent = calibratedContent || markdownContent;
        state.metadata = metadata;
        state.selectedLanguage = selectedLanguage;

        if (typeof includeTimestamp === 'boolean') {
          state.includeTimestamp = includeTimestamp;
          chkTimestamp.checked = includeTimestamp;
        }

        // Map service worker status to panel status
        if (status === 'ready' || markdownContent) {
          state.status = 'preview';
        } else if (status === 'error') {
          state.status = 'idle';
        } else {
          state.status = 'idle';
        }

        updateUI();
      }
    }
  } catch (error) {
    // Silent failure on restore — start fresh (Task 10.5)
    console.warn('[YT-Transcript] State restoration failed, starting fresh:', error);
  }
}

// =========================================================
// 10.6 - Error Message Helpers
// =========================================================

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const msg = error.message;
    if (msg.includes('Extension context invalidated')) {
      return '插件已更新，请刷新页面后重试';
    }
    if (msg.includes('Could not establish connection')) {
      return '连接已断开，请刷新页面';
    }
    if (msg.includes('AbortError') || msg.includes('timeout')) {
      return '请求超时，请检查网络后重试';
    }
    if (msg.includes('fetch') || msg.includes('network') || msg.includes('Network')) {
      return '网络连接失败，请检查网络后重试';
    }
    return msg;
  }
  return '操作失败，请重试';
}

// =========================================================
// 10.7 - Theme Detection
// =========================================================

function initTheme(): void {
  // Theme is handled via CSS prefers-color-scheme media query.
  // We also listen for changes to update any JS-dependent theme logic.
  const darkMQ = window.matchMedia('(prefers-color-scheme: dark)');

  const applyTheme = (isDark: boolean) => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  };

  applyTheme(darkMQ.matches);

  darkMQ.addEventListener('change', (e) => {
    applyTheme(e.matches);
  });
}

// =========================================================
// 12.1 / 12.2 - Glossary Management
// =========================================================

/** Currently editing entry id (null = not editing) */
let editingEntryId: string | null = null;

function showGlossaryError(msg: string): void {
  glossaryErrorEl.textContent = msg;
}

function clearGlossaryError(): void {
  glossaryErrorEl.textContent = '';
}

/** Open glossary overlay and load entries */
async function openGlossary(): Promise<void> {
  settingsOverlay.classList.add('hidden');
  glossaryOverlay.classList.remove('hidden');
  clearGlossaryError();
  await loadGlossaryEntries();
}

function closeGlossary(): void {
  glossaryOverlay.classList.add('hidden');
  editingEntryId = null;
  clearGlossaryError();
}

/** Load glossary entries from service worker and render list */
async function loadGlossaryEntries(): Promise<void> {
  try {
    const response = await sendMessage(MessageTypes.GET_GLOSSARY);
    if (response?.success) {
      renderGlossaryList(response.data || []);
    } else {
      showGlossaryError(response?.error || '读取词库失败');
    }
  } catch (error) {
    console.error('[YT-Transcript] loadGlossaryEntries failed:', error);
    showGlossaryError('读取词库失败');
  }
}

/** Render the glossary entry list */
function renderGlossaryList(entries: GlossaryEntry[]): void {
  // Remove all children except the empty placeholder
  while (glossaryListEl.firstChild) {
    glossaryListEl.removeChild(glossaryListEl.firstChild);
  }

  if (entries.length === 0) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'glossary-list-empty';
    emptyEl.textContent = '暂无词条';
    glossaryListEl.appendChild(emptyEl);
    return;
  }

  for (const entry of entries) {
    const row = document.createElement('div');
    row.className = 'glossary-entry';
    row.dataset.id = entry.id;

    if (editingEntryId === entry.id) {
      // Edit mode
      row.innerHTML = `
        <input type="text" class="edit-original" value="${escapeHtml(entry.original)}">
        <span class="entry-arrow">→</span>
        <input type="text" class="edit-correct" value="${escapeHtml(entry.correct)}">
        <div class="entry-actions">
          <button class="btn-save-edit" title="保存">✓</button>
          <button class="btn-cancel-edit" title="取消">✕</button>
        </div>
      `;
    } else {
      // Display mode
      row.innerHTML = `
        <span class="entry-text">${escapeHtml(entry.original)}</span>
        <span class="entry-arrow">→</span>
        <span class="entry-text">${escapeHtml(entry.correct)}</span>
        <div class="entry-actions">
          <button class="btn-edit-entry" title="编辑">✏</button>
          <button class="btn-delete-entry" title="删除">🗑</button>
        </div>
      `;
    }

    glossaryListEl.appendChild(row);
  }

  // Bind entry-level event handlers via delegation
  bindGlossaryEntryEvents();
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Bind click events on glossary entry buttons (edit/delete/save/cancel) */
function bindGlossaryEntryEvents(): void {
  // Use event delegation on the list container — re-bind on each render
  glossaryListEl.onclick = async (e) => {
    const target = e.target as HTMLElement;
    const row = target.closest('.glossary-entry') as HTMLElement | null;
    if (!row) return;
    const entryId = row.dataset.id;
    if (!entryId) return;

    if (target.classList.contains('btn-edit-entry')) {
      editingEntryId = entryId;
      clearGlossaryError();
      await loadGlossaryEntries();
    } else if (target.classList.contains('btn-delete-entry')) {
      await deleteGlossaryEntry(entryId);
    } else if (target.classList.contains('btn-save-edit')) {
      const origInput = row.querySelector('.edit-original') as HTMLInputElement;
      const corrInput = row.querySelector('.edit-correct') as HTMLInputElement;
      await saveEditGlossaryEntry(entryId, origInput.value, corrInput.value);
    } else if (target.classList.contains('btn-cancel-edit')) {
      editingEntryId = null;
      clearGlossaryError();
      await loadGlossaryEntries();
    }
  };
}

/** Add a new glossary entry */
async function addGlossaryEntry(): Promise<void> {
  clearGlossaryError();
  const original = inputGlossaryOriginal.value.trim();
  const correct = inputGlossaryCorrect.value.trim();

  if (!original || !correct) {
    showGlossaryError('原始词和正确词不能为空');
    return;
  }

  try {
    const response = await sendMessage(MessageTypes.SAVE_GLOSSARY, {
      action: 'add',
      entry: { id: '', original, correct },
    });

    if (response?.success) {
      inputGlossaryOriginal.value = '';
      inputGlossaryCorrect.value = '';
      await loadGlossaryEntries();
    } else {
      showGlossaryError(response?.error || '添加失败');
    }
  } catch (error) {
    console.error('[YT-Transcript] addGlossaryEntry failed:', error);
    showGlossaryError('添加词条失败');
  }
}

/** Delete a glossary entry */
async function deleteGlossaryEntry(id: string): Promise<void> {
  clearGlossaryError();
  try {
    const response = await sendMessage(MessageTypes.SAVE_GLOSSARY, {
      action: 'remove',
      id,
    });

    if (response?.success) {
      await loadGlossaryEntries();
    } else {
      showGlossaryError(response?.error || '删除失败');
    }
  } catch (error) {
    console.error('[YT-Transcript] deleteGlossaryEntry failed:', error);
    showGlossaryError('删除词条失败');
  }
}

/** Save an edited glossary entry */
async function saveEditGlossaryEntry(id: string, original: string, correct: string): Promise<void> {
  clearGlossaryError();
  const trimOriginal = original.trim();
  const trimCorrect = correct.trim();

  if (!trimOriginal || !trimCorrect) {
    showGlossaryError('原始词和正确词不能为空');
    return;
  }

  try {
    const response = await sendMessage(MessageTypes.SAVE_GLOSSARY, {
      action: 'update',
      id,
      fields: { original: trimOriginal, correct: trimCorrect },
    });

    if (response?.success) {
      editingEntryId = null;
      await loadGlossaryEntries();
    } else {
      showGlossaryError(response?.error || '更新失败');
    }
  } catch (error) {
    console.error('[YT-Transcript] saveEditGlossaryEntry failed:', error);
    showGlossaryError('更新词条失败');
  }
}

/** Import glossary entries from batch text */
async function importGlossary(): Promise<void> {
  clearGlossaryError();
  const text = textareaGlossaryImport.value.trim();

  if (!text) {
    showGlossaryError('请输入要导入的内容');
    return;
  }

  try {
    const response = await sendMessage(MessageTypes.IMPORT_GLOSSARY, { text });

    if (response?.success) {
      const { imported, skipped } = response.data;
      textareaGlossaryImport.value = '';
      showGlossaryError(''); // clear
      showSuccessToast(`导入完成：${imported} 条成功，${skipped} 条跳过`);
      await loadGlossaryEntries();
    } else {
      showGlossaryError(response?.error || '导入失败');
    }
  } catch (error) {
    console.error('[YT-Transcript] importGlossary failed:', error);
    showGlossaryError('词库导入失败');
  }
}

/** Export glossary entries as text */
async function exportGlossary(): Promise<void> {
  clearGlossaryError();
  try {
    const response = await sendMessage(MessageTypes.EXPORT_GLOSSARY);

    if (response?.success) {
      const text = response.data as string;
      if (!text) {
        showGlossaryError('词库为空，无内容可导出');
        return;
      }
      // Download as text file
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'glossary.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showSuccessToast('词库导出成功');
    } else {
      showGlossaryError(response?.error || '导出失败');
    }
  } catch (error) {
    console.error('[YT-Transcript] exportGlossary failed:', error);
    showGlossaryError('词库导出失败');
  }
}

// =========================================================
// Event Handlers
// =========================================================

function bindEvents(): void {
  // Fetch transcript
  btnFetch.addEventListener('click', () => {
    const language = selectLanguage.value || undefined;
    fetchTranscript(language);
  });

  // Language change → re-fetch
  selectLanguage.addEventListener('change', () => {
    const language = selectLanguage.value || undefined;
    if (state.status === 'preview' || state.markdownContent) {
      fetchTranscript(language);
    }
  });

  // Timestamp toggle
  chkTimestamp.addEventListener('change', () => {
    handleTimestampChange();
  });

  // Calibrate
  btnCalibrate.addEventListener('click', () => {
    calibrateTranscript();
  });

  // Copy
  btnCopy.addEventListener('click', () => {
    copyToClipboard();
  });

  // Download
  btnDownload.addEventListener('click', () => {
    downloadMarkdown();
  });

  // Settings open
  btnSettings.addEventListener('click', () => {
    settingsOverlay.classList.remove('hidden');
  });

  // Settings cancel
  btnSettingsCancel.addEventListener('click', () => {
    settingsOverlay.classList.add('hidden');
  });

  // Settings save
  btnSettingsSave.addEventListener('click', () => {
    saveSettings();
  });

  // API key show/hide toggle
  const btnToggleKey = $('btn-toggle-key') as HTMLButtonElement;
  btnToggleKey.addEventListener('click', () => {
    if (inputApiKey.type === 'password') {
      inputApiKey.type = 'text';
      btnToggleKey.textContent = '🙈';
    } else {
      inputApiKey.type = 'password';
      btnToggleKey.textContent = '👁';
    }
  });

  // Close settings on overlay click
  settingsOverlay.addEventListener('click', (e) => {
    if (e.target === settingsOverlay) {
      settingsOverlay.classList.add('hidden');
    }
  });

  // Retry button (Task 10.6)
  btnRetry.addEventListener('click', () => {
    if (lastAction) {
      hideStatus();
      lastAction();
    }
  });

  // Refresh button (Task 10.4)
  btnRefresh.addEventListener('click', () => {
    window.location.reload();
  });

  // Tab switching
  tabOriginal.addEventListener('click', () => {
    activeTab = 'original';
    updateUI();
  });
  tabCalibrated.addEventListener('click', () => {
    activeTab = 'calibrated';
    updateUI();
  });

  // Glossary management (Task 12.1 / 12.2)
  btnGlossaryOpen.addEventListener('click', () => {
    openGlossary();
  });

  btnGlossaryClose.addEventListener('click', () => {
    closeGlossary();
  });

  btnGlossaryDone.addEventListener('click', () => {
    closeGlossary();
  });

  glossaryOverlay.addEventListener('click', (e) => {
    if (e.target === glossaryOverlay) {
      closeGlossary();
    }
  });

  btnGlossaryAdd.addEventListener('click', () => {
    addGlossaryEntry();
  });

  // Allow Enter key to add entry
  inputGlossaryCorrect.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      addGlossaryEntry();
    }
  });

  btnGlossaryImport.addEventListener('click', () => {
    importGlossary();
  });

  btnGlossaryExport.addEventListener('click', () => {
    exportGlossary();
  });
}

// =========================================================
// Initialization
// =========================================================

async function init(): Promise<void> {
  console.log('[YT-Transcript] Side panel loaded');

  // 10.7 - Initialize theme
  initTheme();

  // Bind UI events
  bindEvents();

  // 10.5 - Load settings and restore state
  await loadSettings();
  await restoreState();

  // 10.4 - Start heartbeat
  startHeartbeat();
}

// Run on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
