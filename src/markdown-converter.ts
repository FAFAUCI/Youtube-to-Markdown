// =========================================================
// Markdown Converter Module
// YouTube Transcript Markdown Chrome Extension
// =========================================================

import { VideoMetadata, ConvertInput, TranscriptSegment } from './types';

// YAML special characters that require the title to be quoted
const YAML_SPECIAL_CHARS = /[:#'"[\]{},%&*?|\->!@`]/;

/**
 * 移除文件系统非法字符，确保输出为合法且非空的文件名。
 * 非法字符：/ \ : * ? " < > |
 *
 * @param title - 原始文件名（通常为视频标题）
 * @returns 净化后的文件名，若结果为空则返回 "untitled"
 */
export function sanitizeFilename(title: string): string {
  // 移除文件系统非法字符
  const sanitized = title.replace(/[/\\:*?"<>|]/g, '').trim();

  // 确保输出为非空字符串
  return sanitized.length > 0 ? sanitized : 'untitled';
}

/**
 * 生成 YAML front matter 块。
 *
 * @param metadata - 视频元数据
 * @returns 包含 --- 分隔符的 YAML front matter 字符串
 */
export function generateFrontMatter(metadata: VideoMetadata): string {
  const title = formatYamlTitle(metadata.title);

  const lines = [
    '---',
    `title: ${title}`,
    `author: ${metadata.author}`,
    `date: ${metadata.date}`,
    `source: ${metadata.url}`,
    'tags: []',
    '---',
  ];

  return lines.join('\n');
}

/**
 * 对包含 YAML 特殊字符的标题使用双引号包裹，并转义内部双引号。
 */
function formatYamlTitle(title: string): string {
  if (YAML_SPECIAL_CHARS.test(title)) {
    // Escape any double quotes inside the title
    const escaped = title.replace(/"/g, '\\"');
    return `"${escaped}"`;
  }
  return title;
}

// CJK character ranges:
// - CJK Unified Ideographs: \u4e00-\u9fff
// - CJK Extension A: \u3400-\u4dbf
// - Common CJK punctuation: \u3000-\u303f (includes 。、「」etc.)
const CJK_CHAR = '[\u4e00-\u9fff\u3400-\u4dbf\u3000-\u303f]';
const ENGLISH_CHAR = '[a-zA-Z]';
const DIGIT_CHAR = '[0-9]';

// Patterns for CJK adjacent to English/digits without a space between them
const CJK_BEFORE_EN_OR_DIGIT = new RegExp(`(${CJK_CHAR})(?! )(${ENGLISH_CHAR}|${DIGIT_CHAR})`, 'g');
const EN_OR_DIGIT_BEFORE_CJK = new RegExp(`(${ENGLISH_CHAR}|${DIGIT_CHAR})(?! )(${CJK_CHAR})`, 'g');

// Patterns for CJK adjacent to English/digits with multiple spaces between them
const CJK_MULTI_SPACE_EN_OR_DIGIT = new RegExp(`(${CJK_CHAR}) {2,}(${ENGLISH_CHAR}|${DIGIT_CHAR})`, 'g');
const EN_OR_DIGIT_MULTI_SPACE_CJK = new RegExp(`(${ENGLISH_CHAR}|${DIGIT_CHAR}) {2,}(${CJK_CHAR})`, 'g');

/**
 * 在中文与英文字符之间、中文与数字之间插入恰好一个空格。
 * 如果已有一个空格则不做处理；如果有多个空格则压缩为一个。
 *
 * @param text - 输入文本
 * @returns 处理后的文本，中英文/中数之间恰好有一个空格
 */
export function insertCJKSpacing(text: string): string {
  let result = text;

  // First, collapse multiple spaces between CJK and English/digits to exactly one
  result = result.replace(CJK_MULTI_SPACE_EN_OR_DIGIT, '$1 $2');
  result = result.replace(EN_OR_DIGIT_MULTI_SPACE_CJK, '$1 $2');

  // Then, insert a space where there is none
  result = result.replace(CJK_BEFORE_EN_OR_DIGIT, '$1 $2');
  result = result.replace(EN_OR_DIGIT_BEFORE_CJK, '$1 $2');

  return result;
}

/**
 * 将秒数转换为 [HH:MM:SS] 格式的时间戳字符串。
 *
 * @param seconds - 时间（秒），负数视为 0
 * @returns 格式化的时间戳，如 [00:01:30]
 */
export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `[${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}]`;
}

// Sentence-ending punctuation that indicates a paragraph boundary
const SENTENCE_END_RE = /[。！？.!?]$/;

// Time gap thresholds (seconds) for paragraph splitting
const PARAGRAPH_GAP_HARD = 3;    // Always split on gaps > 3s (speaker change in dialogue)
const PARAGRAPH_GAP_SOFT = 1.5;  // Split on gaps > 1.5s if previous segment ends with sentence punctuation

// Max characters per paragraph before forcing a split (keeps paragraphs readable)
const MAX_PARAGRAPH_CHARS = 500;

/**
 * 将转录片段按语义分组为段落。
 * 分段依据（优化了多人对话场景）：
 * 1. 相邻片段时间间隔 > 3 秒（硬分段，通常表示说话人切换）
 * 2. 时间间隔 > 1.5 秒且前一片段以句末标点结尾（软分段）
 * 3. 当前段落累计字符数超过 500（防止段落过长）
 */
function groupIntoParagraphs(segments: TranscriptSegment[]): TranscriptSegment[][] {
  if (segments.length === 0) return [];

  const paragraphs: TranscriptSegment[][] = [];
  let current: TranscriptSegment[] = [segments[0]];
  let currentChars = segments[0].text.length;

  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1];
    const curr = segments[i];
    const gap = curr.startTime - (prev.startTime + prev.duration);
    const prevEndsWithSentence = SENTENCE_END_RE.test(prev.text.trim());

    const shouldSplit =
      gap > PARAGRAPH_GAP_HARD ||                          // Hard gap: likely speaker change
      (gap > PARAGRAPH_GAP_SOFT && prevEndsWithSentence) || // Soft gap + sentence end
      currentChars > MAX_PARAGRAPH_CHARS;                   // Paragraph too long

    if (shouldSplit) {
      paragraphs.push(current);
      current = [curr];
      currentChars = curr.text.length;
    } else {
      current.push(curr);
      currentChars += curr.text.length;
    }
  }
  paragraphs.push(current);
  return paragraphs;
}

/**
 * 核心转换函数：将转录数据转换为格式化的 Markdown 字符串。
 *
 * @param input - 包含 metadata、segments、options 的转换输入
 * @returns 格式化的 Markdown 字符串，或以 "Error: " 开头的错误信息
 */
export function convert(input: ConvertInput): string {
  try {
    // Validate input
    if (!input || typeof input !== 'object') {
      return 'Error: 输入数据无效';
    }
    if (!input.metadata || typeof input.metadata !== 'object') {
      return 'Error: 缺少视频元数据';
    }
    const { metadata, segments, options } = input;
    if (!metadata.title && !metadata.url) {
      return 'Error: 视频元数据字段不完整（需要 title 或 url）';
    }
    if (!Array.isArray(segments)) {
      return 'Error: 转录片段数据格式无效';
    }

    const parts: string[] = [];

    // 1. Optional YAML front matter
    if (options?.includeFrontMatter) {
      parts.push(generateFrontMatter(metadata));
      parts.push('');
    }

    // 2. Level-1 heading
    parts.push(`# ${metadata.title}`);
    parts.push('');

    // 3. Handle empty segments
    if (segments.length === 0) {
      return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    // 5. Group segments into semantic paragraphs
    const paragraphs = groupIntoParagraphs(segments);

    // 6. Build paragraph text lines
    const paragraphTexts: string[] = [];
    for (const group of paragraphs) {
      // Join segments with smart spacing:
      // - For CJK text: join directly (no space needed between Chinese chars)
      // - For Latin text: add space between segments if needed
      let joinedText = '';
      for (let i = 0; i < group.length; i++) {
        const segText = group[i].text.trim();
        if (!segText) continue;
        if (joinedText.length > 0) {
          const lastChar = joinedText[joinedText.length - 1];
          const firstChar = segText[0];
          // Add space between Latin words if not already separated
          const lastIsLatin = /[a-zA-Z0-9,.]/.test(lastChar);
          const firstIsLatin = /[a-zA-Z0-9]/.test(firstChar);
          if (lastIsLatin && firstIsLatin) {
            joinedText += ' ';
          }
        }
        joinedText += segText;
      }

      // Apply CJK spacing and clean up
      joinedText = insertCJKSpacing(joinedText);
      const cleanedText = joinedText.replace(/ {2,}/g, ' ').trim();

      if (cleanedText.length === 0) continue;

      let line: string;
      if (options?.includeTimestamp) {
        const ts = formatTimestamp(group[0].startTime);
        line = `${ts} ${cleanedText}`;
      } else {
        line = cleanedText;
      }
      paragraphTexts.push(line);
    }

    // 7. Remove consecutive duplicate paragraphs
    const deduped: string[] = [];
    for (const text of paragraphTexts) {
      if (deduped.length === 0 || deduped[deduped.length - 1] !== text) {
        deduped.push(text);
      }
    }

    // 8. Join paragraphs with exactly one blank line between them
    parts.push(deduped.join('\n\n'));

    // Final assembly: ensure no consecutive blank lines (3+ newlines → 2)
    return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Error: Markdown 转换失败 - ${message}`;
  }
}
