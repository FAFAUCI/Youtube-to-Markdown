// Page Script - runs in MAIN world on YouTube pages
// Uses InnerTube API approach for reliable transcript extraction

const INNERTUBE_API_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
const INNERTUBE_CLIENT_VERSION = '20.10.38';
const INNERTUBE_CONTEXT = {
  client: {
    clientName: 'ANDROID',
    clientVersion: INNERTUBE_CLIENT_VERSION,
  },
};
const INNERTUBE_USER_AGENT = `com.google.android.youtube/${INNERTUBE_CLIENT_VERSION} (Linux; U; Android 14)`;
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/85.0.4183.83 Safari/537.36,gzip(gfe)';
const RE_XML_TRANSCRIPT = /<text start="([^"]*)" dur="([^"]*)">([^<]*)<\/text>/g;

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function getVideoIdFromUrl(): string | null {
  try { return new URL(window.location.href).searchParams.get('v'); } catch { return null; }
}

function getMetadataFromPage(innerTubeData?: any): any {
  const url = window.location.href;
  const videoId = getVideoIdFromUrl() || '';

  // Priority 1: Use InnerTube API response data (always fresh for current video)
  if (innerTubeData?.videoDetails) {
    const vd = innerTubeData.videoDetails;
    const mf = innerTubeData.microformat?.playerMicroformatRenderer;
    return {
      title: vd.title || mf?.title?.simpleText || '',
      author: vd.author || mf?.ownerChannelName || '',
      date: mf?.publishDate || mf?.uploadDate || '',
      url,
      videoId: vd.videoId || videoId,
    };
  }

  // Priority 2: DOM extraction (works after SPA navigation)
  let title = '';
  let author = '';
  let date = '';

  const titleEl = document.querySelector('h1.ytd-watch-metadata yt-formatted-string')
    || document.querySelector('h1.style-scope.ytd-watch-metadata');
  if (titleEl) title = titleEl.textContent?.trim() || '';

  const authorEl = document.querySelector('#owner #channel-name yt-formatted-string a')
    || document.querySelector('#owner ytd-channel-name yt-formatted-string a');
  if (authorEl) author = authorEl.textContent?.trim() || '';

  const dateEl = document.querySelector('#info-strings yt-formatted-string');
  if (dateEl) date = dateEl.textContent?.trim() || '';

  if (!title) title = document.title.replace(' - YouTube', '');

  return { title, author, date, url, videoId };
}

async function fetchCaptionTracksViaInnerTube(videoId: string): Promise<{ tracks: any[]; playerData: any }> {
  try {
    const resp = await fetch(INNERTUBE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': INNERTUBE_USER_AGENT },
      body: JSON.stringify({ context: INNERTUBE_CONTEXT, videoId }),
    });
    if (!resp.ok) return { tracks: [], playerData: null };
    const data = await resp.json();
    const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    return { tracks: Array.isArray(tracks) ? tracks : [], playerData: data };
  } catch (e) {
    console.warn('[YT-Transcript PageScript] InnerTube API failed:', e);
    return { tracks: [], playerData: null };
  }
}

function parseTranscriptXml(xml: string): any[] {
  const results: any[] = [];
  // srv3 format: <p t="ms" d="ms"><s>word</s>...</p>
  const pRegex = /<p\s+t="(\d+)"\s+d="(\d+)"[^>]*>([\s\S]*?)<\/p>/g;
  let match;
  while ((match = pRegex.exec(xml)) !== null) {
    const startMs = parseInt(match[1], 10);
    const durMs = parseInt(match[2], 10);
    const inner = match[3];
    let text = '';
    const sRegex = /<s[^>]*>([^<]*)<\/s>/g;
    let sMatch;
    while ((sMatch = sRegex.exec(inner)) !== null) { text += sMatch[1]; }
    if (!text) text = inner.replace(/<[^>]+>/g, '');
    text = decodeEntities(text).trim();
    if (text) {
      results.push({ text, startTime: startMs / 1000, duration: durMs / 1000 });
    }
  }
  if (results.length > 0) return results;
  // Classic format: <text start="s" dur="s">content</text>
  const classicResults = [...xml.matchAll(RE_XML_TRANSCRIPT)];
  return classicResults.map(r => ({
    text: decodeEntities(r[3]).trim(),
    startTime: parseFloat(r[1]),
    duration: parseFloat(r[2]),
  })).filter(s => s.text);
}

async function fetchTranscriptFromTrack(track: any, lang?: string): Promise<any[]> {
  const url = track.baseUrl;
  try {
    const resp = await fetch(url, {
      headers: { ...(lang && { 'Accept-Language': lang }), 'User-Agent': USER_AGENT },
    });
    if (!resp.ok) return [];
    const xml = await resp.text();
    console.log('[YT-Transcript PageScript] Fetched XML length:', xml.length);
    if (!xml || xml.length === 0) return [];
    return parseTranscriptXml(xml);
  } catch (e) {
    console.warn('[YT-Transcript PageScript] fetchTranscriptFromTrack error:', e);
    return [];
  }
}

// Main message handler
window.addEventListener('message', async (event) => {
  if (event.source !== window) return;
  if (event.data?.type !== '__YT_TRANSCRIPT_EXTRACT__') return;

  const { requestId, language } = event.data;
  const videoId = getVideoIdFromUrl();
  if (!videoId) {
    window.postMessage({ type: '__YT_TRANSCRIPT_EXTRACT_RESPONSE__', requestId, success: false, error: '请在 YouTube 视频页面使用本插件' }, '*');
    return;
  }

  try {
    // Step 1: Get caption tracks via InnerTube API (most reliable)
    console.log('[YT-Transcript PageScript] Fetching tracks via InnerTube for:', videoId);
    const innerTubeResult = await fetchCaptionTracksViaInnerTube(videoId);
    let tracks = innerTubeResult.tracks;
    let playerData = innerTubeResult.playerData;

    // Step 2: Fallback to page's player response
    if (tracks.length === 0) {
      console.log('[YT-Transcript PageScript] InnerTube returned no tracks, trying page data');
      try {
        const pr = (window as any).ytInitialPlayerResponse;
        const pageTracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        if (Array.isArray(pageTracks) && pageTracks.length > 0) {
          tracks = pageTracks;
          playerData = pr;
        }
      } catch {}
    }

    if (tracks.length === 0) {
      window.postMessage({ type: '__YT_TRANSCRIPT_EXTRACT_RESPONSE__', requestId, success: false, error: '该视频暂无可用的转录内容' }, '*');
      return;
    }

    console.log('[YT-Transcript PageScript] Found', tracks.length, 'tracks');

    // Step 3: Select track and fetch transcript
    let track = language ? tracks.find((t: any) => t.languageCode === language) : undefined;
    if (!track) track = tracks[0];

    const segments = await fetchTranscriptFromTrack(track, language);

    // Step 4: Build response with fresh metadata from InnerTube
    const languages = tracks.map((t: any, i: number) => ({
      code: t.languageCode,
      label: t.name?.simpleText || t.name?.runs?.map((r: any) => r.text).join('') || t.languageCode,
      isDefault: i === 0,
    }));

    const metadata = getMetadataFromPage(playerData);

    if (segments.length > 0) {
      window.postMessage({
        type: '__YT_TRANSCRIPT_EXTRACT_RESPONSE__', requestId, success: true,
        data: { metadata, transcript: segments, availableLanguages: languages },
      }, '*');
    } else {
      window.postMessage({
        type: '__YT_TRANSCRIPT_EXTRACT_RESPONSE__', requestId, success: false,
        error: '该视频暂无可用的转录内容（字幕数据为空）',
      }, '*');
    }
  } catch (e: any) {
    console.error('[YT-Transcript PageScript] Error:', e);
    window.postMessage({ type: '__YT_TRANSCRIPT_EXTRACT_RESPONSE__', requestId, success: false, error: e?.message || 'Unknown error' }, '*');
  }
});

console.log('[YT-Transcript PageScript] MAIN world script loaded');
