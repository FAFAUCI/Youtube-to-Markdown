// Content Script - runs in ISOLATED world on YouTube pages
// Relays messages between Background Service Worker and MAIN world page-script

import {
  MessageTypes,
  DetectVideoResponse,
  ExtractTranscriptResponse,
} from './types';

// =========================================================
// YouTube Video Page Detection
// =========================================================

function isYouTubeVideoPage(): boolean {
  try {
    const url = new URL(window.location.href);
    return (
      (url.hostname === 'www.youtube.com' || url.hostname === 'youtube.com') &&
      url.pathname === '/watch' &&
      url.searchParams.has('v')
    );
  } catch {
    return false;
  }
}

function extractVideoId(): string | null {
  try {
    return new URL(window.location.href).searchParams.get('v') || null;
  } catch {
    return null;
  }
}

// =========================================================
// Communication with MAIN world page-script via postMessage
// =========================================================

function requestFromPageScript(language?: string): Promise<ExtractTranscriptResponse> {
  return new Promise((resolve) => {
    const requestId = '__yt_extract_' + Date.now() + '_' + Math.random();

    const handler = (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.data?.type !== '__YT_TRANSCRIPT_EXTRACT_RESPONSE__') return;
      if (event.data?.requestId !== requestId) return;

      window.removeEventListener('message', handler);
      clearTimeout(timer);

      const { success, error, data } = event.data;
      console.log('[YT-Transcript] Page script response:', success, error || 'ok');
      resolve({ success, error, data });
    };

    window.addEventListener('message', handler);
    window.postMessage({ type: '__YT_TRANSCRIPT_EXTRACT__', requestId, language }, '*');

    const timer = setTimeout(() => {
      window.removeEventListener('message', handler);
      console.log('[YT-Transcript] Page script request timed out');
      resolve({ success: false, error: '请求超时，请刷新页面重试' });
    }, 15000);
  });
}

// =========================================================
// Message Listener for Background Service Worker
// =========================================================

function handleMessage(
  message: { type: string; language?: string },
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void
): boolean {
  if (message.type === MessageTypes.DETECT_VIDEO) {
    sendResponse({
      isVideoPage: isYouTubeVideoPage(),
      videoId: extractVideoId() || undefined,
    } as DetectVideoResponse);
    return false;
  }

  if (message.type === MessageTypes.EXTRACT_TRANSCRIPT) {
    (async () => {
      try {
        if (!isYouTubeVideoPage()) {
          sendResponse({ success: false, error: '请在 YouTube 视频页面使用本插件' });
          return;
        }
        const result = await requestFromPageScript(message.language);
        sendResponse(result);
      } catch (error) {
        console.error('[YT-Transcript] Extract error:', error);
        sendResponse({ success: false, error: error instanceof Error ? error.message : '转录内容提取失败' });
      }
    })();
    return true;
  }

  return false;
}

// =========================================================
// SPA Navigation Observer
// =========================================================

function isExtensionContextValid(): boolean {
  try { return !!chrome.runtime?.id; } catch { return false; }
}

let lastVideoId: string | null = null;

function checkAndNotifyVideoChange(): void {
  if (!isExtensionContextValid()) return;
  const vid = extractVideoId();
  if (vid && vid !== lastVideoId) {
    lastVideoId = vid;
    try {
      chrome.runtime.sendMessage({ type: MessageTypes.VIDEO_CHANGED, payload: { videoId: vid, isVideoPage: true } });
    } catch (e) {
      console.error('[YT-Transcript] VIDEO_CHANGED failed:', e);
    }
  }
}

// =========================================================
// Init
// =========================================================

chrome.runtime.onMessage.addListener(handleMessage);
document.addEventListener('yt-navigate-finish', () => checkAndNotifyVideoChange());
checkAndNotifyVideoChange();
console.log('[YT-Transcript] Content script initialized');
