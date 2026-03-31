// =========================================================
// LLM Calibrator Module
// Handles prompt construction, LLM API calls, and API config storage.
// Runs in the Background Service Worker context.
// =========================================================

import { GlossaryEntry, APIConfig, CalibrateInput, CalibrateResult } from './types';

// =========================================================
// 8.1 - Prompt Construction
// =========================================================

/**
 * Build a calibration prompt that includes all glossary entries and the transcript.
 * Ensures every glossary entry's original and correct terms are present in the prompt.
 */
export function buildCalibrationPrompt(transcript: string, glossary: GlossaryEntry[]): string {
  let prompt = '你是一个专业的转录校准助手。请找出以下转录内容中的错误并输出修改列表。\n\n';
  prompt += '## 输出格式要求\n';
  prompt += '请严格按以下 JSON 数组格式输出，不要输出其他任何内容：\n';
  prompt += '```json\n';
  prompt += '[\n';
  prompt += '  {"find": "错误的文本", "replace": "正确的文本"},\n';
  prompt += '  {"find": "另一个错误", "replace": "修正后的文本"}\n';
  prompt += ']\n';
  prompt += '```\n\n';
  prompt += '## 校准规则\n';
  prompt += '1. 只修正明显的语音识别错误和错别字\n';
  prompt += '2. 修正标点符号错误\n';
  prompt += '3. 如果没有需要修正的内容，输出空数组 []\n';
  prompt += '4. find 字段必须是原文中实际存在的文本片段\n';
  prompt += '5. 不要修改时间戳、Markdown 格式或正确的内容\n\n';

  if (glossary.length > 0) {
    prompt += '## 词库（优先使用以下术语）\n';
    for (const entry of glossary) {
      prompt += `- "${entry.original}" 应改为 "${entry.correct}"\n`;
    }
    prompt += '\n';
  }

  prompt += '## 转录内容\n';
  prompt += transcript;

  return prompt;
}

// =========================================================
// 8.3 - LLM API Call
// =========================================================

const TIMEOUT_MS = 180_000; // 3 minutes per chunk
const MAX_CHUNK_CHARS = 6000; // ~2K tokens per chunk, safe for 8k models

/**
 * Split text into chunks at paragraph boundaries, respecting max size.
 */
function splitIntoChunks(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const chunks: string[] = [];
  const paragraphs = text.split(/\n\n+/);
  let current = '';

  for (const para of paragraphs) {
    if (current.length + para.length + 2 > maxChars && current.length > 0) {
      chunks.push(current.trim());
      current = para;
    } else {
      current += (current ? '\n\n' : '') + para;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/**
 * Call LLM API for a single chunk of text.
 */
async function calibrateChunk(
  chunkText: string,
  glossary: GlossaryEntry[],
  apiConfig: APIConfig,
  chunkIndex: number,
  totalChunks: number,
): Promise<CalibrateResult> {
  let prompt = buildCalibrationPrompt(chunkText, glossary);
  if (totalChunks > 1) {
    prompt += `\n\n（这是第 ${chunkIndex + 1}/${totalChunks} 段，请只校准这一段内容）`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  const response = await fetch(apiConfig.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiConfig.apiKey}`,
    },
    body: JSON.stringify({
      model: apiConfig.model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 16000,
    }),
    signal: controller.signal,
  });

  clearTimeout(timeoutId);

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    return { success: false, error: `API 请求失败 (${response.status}): ${errorText || response.statusText}` };
  }

  const data = await response.json();
  const calibratedText = data?.choices?.[0]?.message?.content;
  if (!calibratedText) {
    return { success: false, error: 'API 返回数据格式异常' };
  }
  return { success: true, calibratedText };
}

/**
 * Parse the LLM response to extract find/replace corrections.
 */
function parseCorrections(response: string): Array<{ find: string; replace: string }> {
  // Try to extract JSON from the response (may be wrapped in markdown code block)
  let jsonStr = response.trim();
  const codeBlockMatch = jsonStr.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    jsonStr = codeBlockMatch[1].trim();
  }
  
  try {
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) {
      return parsed.filter(item => item.find && item.replace && item.find !== item.replace);
    }
  } catch {
    // Try to find array in the response
    const arrayMatch = jsonStr.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
      try {
        const parsed = JSON.parse(arrayMatch[0]);
        if (Array.isArray(parsed)) {
          return parsed.filter(item => item.find && item.replace && item.find !== item.replace);
        }
      } catch { /* give up */ }
    }
  }
  return [];
}

/**
 * Apply find/replace corrections to the original text.
 * Rejects any single correction that would remove more than 50 chars net.
 */
function applyCorrections(text: string, corrections: Array<{ find: string; replace: string }>): string {
  let result = text;
  for (const { find, replace } of corrections) {
    // Safety: skip corrections where find is much longer than replace (likely LLM trying to delete content)
    if (find.length > replace.length + 50) {
      console.warn('[YT-Transcript] Skipping suspicious correction (would delete too much):', find.substring(0, 50), '→', replace.substring(0, 50));
      continue;
    }
    // Safety: skip if find text is longer than 200 chars (likely a whole paragraph, not a word fix)
    if (find.length > 200) {
      console.warn('[YT-Transcript] Skipping oversized correction:', find.substring(0, 50));
      continue;
    }
    result = result.split(find).join(replace);
  }
  return result;
}

/**
 * Calibrate transcript content using diff-based approach.
 * LLM returns only corrections (find/replace pairs), not the full text.
 * This prevents content loss from LLM summarization.
 */
export async function calibrate(input: CalibrateInput): Promise<CalibrateResult> {
  const { transcript, glossary, apiConfig } = input;

  if (!apiConfig || !apiConfig.apiKey || !apiConfig.endpoint || !apiConfig.model) {
    return { success: false, error: '请先配置 API 密钥、端点和模型' };
  }

  try {
    const chunks = splitIntoChunks(transcript, MAX_CHUNK_CHARS);
    console.log(`[YT-Transcript] Calibrating ${chunks.length} chunk(s), total length: ${transcript.length}`);

    let calibratedText = transcript;
    let totalCorrections = 0;

    for (let i = 0; i < chunks.length; i++) {
      const result = await calibrateChunk(chunks[i], glossary, apiConfig, i, chunks.length);
      if (!result.success) {
        return { success: false, error: result.error || `第 ${i + 1} 段校准失败` };
      }

      const corrections = parseCorrections(result.calibratedText!);
      console.log(`[YT-Transcript] Chunk ${i + 1}: ${corrections.length} corrections`);
      
      if (corrections.length > 0) {
        calibratedText = applyCorrections(calibratedText, corrections);
        totalCorrections += corrections.length;
      }
    }

    console.log(`[YT-Transcript] Total corrections applied: ${totalCorrections}`);
    
    // Final safety check: if calibrated text lost more than 5% of content, reject
    const lengthRatio = calibratedText.length / transcript.length;
    if (lengthRatio < 0.95) {
      console.warn(`[YT-Transcript] Calibration rejected: text shrunk by ${Math.round((1 - lengthRatio) * 100)}% (${transcript.length} → ${calibratedText.length})`);
      return { success: true, calibratedText: transcript }; // Return original unchanged
    }
    
    return { success: true, calibratedText };
  } catch (error: any) {
    if (
      (error instanceof Error && error.name === 'AbortError') ||
      error?.name === 'AbortError' ||
      (error instanceof DOMException && error.message.includes('aborted'))
    ) {
      return { success: false, error: '请求超时，请检查网络后重试' };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `AI 校准失败: ${message}` };
  }
}

// =========================================================
// 8.4 - API Config Storage
// =========================================================

const API_CONFIG_KEY = 'apiConfig';

/**
 * Save API configuration to chrome.storage.local.
 */
export async function saveAPIConfig(config: APIConfig): Promise<void> {
  await chrome.storage.local.set({ [API_CONFIG_KEY]: config });
}

/**
 * Retrieve API configuration from chrome.storage.local.
 */
export async function getAPIConfig(): Promise<APIConfig | null> {
  const result = await chrome.storage.local.get(API_CONFIG_KEY);
  return result[API_CONFIG_KEY] || null;
}
