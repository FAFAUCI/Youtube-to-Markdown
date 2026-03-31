import { sanitizeFilename, generateFrontMatter } from '../markdown-converter';
import { VideoMetadata } from '../types';

describe('sanitizeFilename', () => {
  it('should return the title unchanged when no illegal characters are present', () => {
    expect(sanitizeFilename('My Video Title')).toBe('My Video Title');
  });

  it('should remove forward slashes', () => {
    expect(sanitizeFilename('path/to/file')).toBe('pathtofile');
  });

  it('should remove backslashes', () => {
    expect(sanitizeFilename('path\\to\\file')).toBe('pathtofile');
  });

  it('should remove colons', () => {
    expect(sanitizeFilename('Title: Subtitle')).toBe('Title Subtitle');
  });

  it('should remove asterisks', () => {
    expect(sanitizeFilename('important*file')).toBe('importantfile');
  });

  it('should remove question marks', () => {
    expect(sanitizeFilename('What is this?')).toBe('What is this');
  });

  it('should remove double quotes', () => {
    expect(sanitizeFilename('"quoted"')).toBe('quoted');
  });

  it('should remove angle brackets', () => {
    expect(sanitizeFilename('<tag>')).toBe('tag');
  });

  it('should remove pipe characters', () => {
    expect(sanitizeFilename('a|b|c')).toBe('abc');
  });

  it('should remove all illegal characters from a mixed string', () => {
    expect(sanitizeFilename('a/b\\c:d*e?f"g<h>i|j')).toBe('abcdefghij');
  });

  it('should trim leading and trailing whitespace', () => {
    expect(sanitizeFilename('  hello  ')).toBe('hello');
  });

  it('should return "untitled" for an empty string', () => {
    expect(sanitizeFilename('')).toBe('untitled');
  });

  it('should return "untitled" for a string of only whitespace', () => {
    expect(sanitizeFilename('   ')).toBe('untitled');
  });

  it('should return "untitled" when all characters are illegal', () => {
    expect(sanitizeFilename('/\\:*?"<>|')).toBe('untitled');
  });

  it('should handle Chinese characters correctly', () => {
    // Chinese full-width colon ： (U+FF1A) is NOT a filesystem illegal character
    expect(sanitizeFilename('视频标题：测试')).toBe('视频标题：测试');
  });

  it('should handle mixed Chinese and English with illegal chars', () => {
    expect(sanitizeFilename('YouTube视频 | 2024年最新')).toBe('YouTube视频  2024年最新');
  });
});

describe('generateFrontMatter', () => {
  const baseMetadata: VideoMetadata = {
    title: 'Test Video',
    author: 'Test Author',
    date: '2024-01-15',
    url: 'https://www.youtube.com/watch?v=abc123',
    videoId: 'abc123',
  };

  it('should generate a valid YAML front matter block with --- delimiters', () => {
    const result = generateFrontMatter(baseMetadata);
    expect(result.startsWith('---\n')).toBe(true);
    expect(result.endsWith('\n---')).toBe(true);
  });

  it('should include all required fields: title, author, date, source, tags', () => {
    const result = generateFrontMatter(baseMetadata);
    expect(result).toContain('title: Test Video');
    expect(result).toContain('author: Test Author');
    expect(result).toContain('date: 2024-01-15');
    expect(result).toContain('source: https://www.youtube.com/watch?v=abc123');
    expect(result).toContain('tags: []');
  });

  it('should wrap title in double quotes when it contains a colon', () => {
    const metadata = { ...baseMetadata, title: 'Title: Subtitle' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "Title: Subtitle"');
  });

  it('should wrap title in double quotes when it contains a hash', () => {
    const metadata = { ...baseMetadata, title: 'C# Programming' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "C# Programming"');
  });

  it('should wrap title in double quotes when it contains single quotes', () => {
    const metadata = { ...baseMetadata, title: "It's a test" };
    const result = generateFrontMatter(metadata);
    expect(result).toContain("title: \"It's a test\"");
  });

  it('should escape double quotes inside the title when wrapping', () => {
    const metadata = { ...baseMetadata, title: 'He said "hello"' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "He said \\"hello\\""');
  });

  it('should wrap title with square brackets', () => {
    const metadata = { ...baseMetadata, title: '[Episode 1] Introduction' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "[Episode 1] Introduction"');
  });

  it('should wrap title with curly braces', () => {
    const metadata = { ...baseMetadata, title: '{Config} Setup' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "{Config} Setup"');
  });

  it('should wrap title with ampersand', () => {
    const metadata = { ...baseMetadata, title: 'Tom & Jerry' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "Tom & Jerry"');
  });

  it('should wrap title with asterisk', () => {
    const metadata = { ...baseMetadata, title: 'Important * Note' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "Important * Note"');
  });

  it('should wrap title with exclamation mark', () => {
    const metadata = { ...baseMetadata, title: 'Breaking News!' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "Breaking News!"');
  });

  it('should wrap title with percent sign', () => {
    const metadata = { ...baseMetadata, title: '100% Complete' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "100% Complete"');
  });

  it('should wrap title with at sign', () => {
    const metadata = { ...baseMetadata, title: 'user@domain' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "user@domain"');
  });

  it('should wrap title with backtick', () => {
    const metadata = { ...baseMetadata, title: 'Use `code` here' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "Use `code` here"');
  });

  it('should wrap title with pipe character', () => {
    const metadata = { ...baseMetadata, title: 'Option A | Option B' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "Option A | Option B"');
  });

  it('should wrap title with greater-than sign', () => {
    const metadata = { ...baseMetadata, title: 'A > B comparison' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "A > B comparison"');
  });

  it('should wrap title with dash at start', () => {
    const metadata = { ...baseMetadata, title: '- List item title' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "- List item title"');
  });

  it('should wrap title with question mark', () => {
    const metadata = { ...baseMetadata, title: 'What is this?' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "What is this?"');
  });

  it('should wrap title with comma', () => {
    const metadata = { ...baseMetadata, title: 'Hello, World' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "Hello, World"');
  });

  it('should not wrap a plain title without special characters', () => {
    const result = generateFrontMatter(baseMetadata);
    expect(result).toContain('title: Test Video');
    expect(result).not.toContain('title: "Test Video"');
  });

  it('should handle Chinese titles with special characters', () => {
    const metadata = { ...baseMetadata, title: '视频标题：测试内容' };
    const result = generateFrontMatter(metadata);
    // Full-width colon ： is not in the special char set, but this title doesn't have ASCII special chars
    // Actually ： is not matched. Let's test with an ASCII colon
    expect(result).toContain('title: 视频标题：测试内容');
  });

  it('should handle Chinese title with ASCII colon', () => {
    const metadata = { ...baseMetadata, title: '视频标题: 测试内容' };
    const result = generateFrontMatter(metadata);
    expect(result).toContain('title: "视频标题: 测试内容"');
  });

  it('should use source field for the video URL', () => {
    const result = generateFrontMatter(baseMetadata);
    const lines = result.split('\n');
    const sourceLine = lines.find(l => l.startsWith('source:'));
    expect(sourceLine).toBe('source: https://www.youtube.com/watch?v=abc123');
  });

  it('should default tags to an empty array', () => {
    const result = generateFrontMatter(baseMetadata);
    expect(result).toContain('tags: []');
  });
});

import { insertCJKSpacing } from '../markdown-converter';

describe('insertCJKSpacing', () => {
  // Chinese → English: insert space
  it('should insert a space between Chinese and English characters', () => {
    expect(insertCJKSpacing('中文English')).toBe('中文 English');
  });

  // English → Chinese: insert space
  it('should insert a space between English and Chinese characters', () => {
    expect(insertCJKSpacing('English中文')).toBe('English 中文');
  });

  // Chinese → Digit: insert space
  it('should insert a space between Chinese and digits', () => {
    expect(insertCJKSpacing('第3章')).toBe('第 3 章');
  });

  // Digit → Chinese: insert space
  it('should insert a space between digits and Chinese characters', () => {
    expect(insertCJKSpacing('100个')).toBe('100 个');
  });

  // Already has one space — no change
  it('should not add extra space if one already exists between Chinese and English', () => {
    expect(insertCJKSpacing('中文 English')).toBe('中文 English');
  });

  it('should not add extra space if one already exists between English and Chinese', () => {
    expect(insertCJKSpacing('English 中文')).toBe('English 中文');
  });

  it('should not add extra space if one already exists between Chinese and digit', () => {
    expect(insertCJKSpacing('第 3 章')).toBe('第 3 章');
  });

  // Multiple spaces → collapse to one
  it('should collapse multiple spaces between Chinese and English to one', () => {
    expect(insertCJKSpacing('中文  English')).toBe('中文 English');
  });

  it('should collapse multiple spaces between English and Chinese to one', () => {
    expect(insertCJKSpacing('English   中文')).toBe('English 中文');
  });

  it('should collapse multiple spaces between Chinese and digit to one', () => {
    expect(insertCJKSpacing('第   3章')).toBe('第 3 章');
  });

  // Both directions in one string
  it('should handle mixed Chinese-English-Chinese in one string', () => {
    expect(insertCJKSpacing('我使用YouTube观看视频')).toBe('我使用 YouTube 观看视频');
  });

  // Pure Chinese — no change
  it('should not modify pure Chinese text', () => {
    expect(insertCJKSpacing('这是纯中文文本')).toBe('这是纯中文文本');
  });

  // Pure English — no change
  it('should not modify pure English text', () => {
    expect(insertCJKSpacing('This is pure English')).toBe('This is pure English');
  });

  // Empty string
  it('should return empty string for empty input', () => {
    expect(insertCJKSpacing('')).toBe('');
  });

  // Complex mixed content
  it('should handle complex mixed content with multiple transitions', () => {
    expect(insertCJKSpacing('在2024年使用Chrome浏览器观看YouTube视频'))
      .toBe('在 2024 年使用 Chrome 浏览器观看 YouTube 视频');
  });

  // CJK Extension A characters
  it('should handle CJK Extension A characters', () => {
    expect(insertCJKSpacing('\u3400test')).toBe('\u3400 test');
  });
});

import { convert, formatTimestamp } from '../markdown-converter';
import { ConvertInput, TranscriptSegment } from '../types';

// =========================================================
// formatTimestamp tests
// =========================================================

describe('formatTimestamp', () => {
  it('should format 0 seconds as [00:00:00]', () => {
    expect(formatTimestamp(0)).toBe('[00:00:00]');
  });

  it('should format seconds only', () => {
    expect(formatTimestamp(45)).toBe('[00:00:45]');
  });

  it('should format minutes and seconds', () => {
    expect(formatTimestamp(90)).toBe('[00:01:30]');
  });

  it('should format hours, minutes, and seconds', () => {
    expect(formatTimestamp(3661)).toBe('[01:01:01]');
  });

  it('should floor fractional seconds', () => {
    expect(formatTimestamp(90.7)).toBe('[00:01:30]');
  });

  it('should treat negative seconds as 0', () => {
    expect(formatTimestamp(-10)).toBe('[00:00:00]');
  });
});

// =========================================================
// convert function tests
// =========================================================

describe('convert', () => {
  const baseMetadata = {
    title: 'Test Video Title',
    author: 'Test Author',
    date: '2024-01-15',
    url: 'https://www.youtube.com/watch?v=abc123',
    videoId: 'abc123',
  };

  const makeSegment = (text: string, startTime: number, duration: number): TranscriptSegment => ({
    text,
    startTime,
    duration,
  });

  const baseSegments: TranscriptSegment[] = [
    makeSegment('Hello world.', 0, 3),
    makeSegment('This is a test.', 3, 2),
  ];

  // --- Basic conversion with timestamps ---
  it('should generate markdown with timestamps when includeTimestamp is true', () => {
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments: baseSegments,
      options: { includeTimestamp: true, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).toContain('# Test Video Title');
    expect(result).toContain('[00:00:00]');
  });

  // --- Conversion without timestamps ---
  it('should generate markdown without timestamps when includeTimestamp is false', () => {
    // Use segments without sentence-ending punctuation so they stay in one paragraph
    const segments: TranscriptSegment[] = [
      makeSegment('Hello world', 0, 3),
      makeSegment(' and more', 3, 2),
    ];
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments,
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).not.toMatch(/\[\d{2}:\d{2}:\d{2}\]/);
    expect(result).toContain('Hello world and more');
  });

  // --- Semantic paragraph splitting by time gap ---
  it('should split paragraphs when time gap > 5 seconds', () => {
    // Use text without sentence-ending punctuation so only time gap triggers split
    const segments: TranscriptSegment[] = [
      makeSegment('First part', 0, 2),
      makeSegment(' still first', 2, 2),
      makeSegment('Second paragraph', 15, 2), // gap of 11s from (2+2)=4
    ];
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments,
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    // First two segments grouped, third is separate paragraph
    expect(result).toContain('First part still first\n\nSecond paragraph');
  });

  // --- Semantic paragraph splitting by sentence boundary ---
  it('should split paragraphs at sentence-ending punctuation', () => {
    const segments: TranscriptSegment[] = [
      makeSegment('这是第一句。', 0, 2),
      makeSegment('这是第二句', 4, 2), // gap is 2s (> 1.5s soft threshold) + prev ends with 。
    ];
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments,
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).toContain('这是第一句。\n\n这是第二句');
  });

  // --- Duplicate paragraph removal ---
  it('should remove consecutive duplicate paragraphs', () => {
    const segments: TranscriptSegment[] = [
      makeSegment('Same text', 0, 2),
      makeSegment('Same text', 10, 2), // time gap triggers new paragraph, same content
      makeSegment('Same text', 20, 2), // another duplicate
      makeSegment('Different text', 30, 2),
    ];
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments,
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    // "Same text" should appear only once, followed by "Different text"
    const matches = result.match(/Same text/g);
    expect(matches?.length).toBe(1);
    expect(result).toContain('Different text');
  });

  // --- Empty segments ---
  it('should return just header and metadata for empty segments', () => {
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments: [],
      options: { includeTimestamp: true, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).toContain('# Test Video Title');
    expect(result).not.toMatch(/\[\d{2}:\d{2}:\d{2}\]/);
  });

  // --- CJK spacing applied ---
  it('should apply CJK spacing in output', () => {
    const segments: TranscriptSegment[] = [
      makeSegment('使用Chrome浏览器', 0, 3),
    ];
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments,
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).toContain('使用 Chrome 浏览器');
  });

  // --- Front matter inclusion ---
  it('should include YAML front matter when includeFrontMatter is true', () => {
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments: baseSegments,
      options: { includeTimestamp: false, includeFrontMatter: true },
    };
    const result = convert(input);
    expect(result).toMatch(/^---\n/);
    expect(result).toContain('title: Test Video Title');
    expect(result).toContain('author: Test Author');
    expect(result).toContain('tags: []');
  });

  // --- Front matter exclusion ---
  it('should not include YAML front matter when includeFrontMatter is false', () => {
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments: baseSegments,
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).not.toContain('---');
  });

  // --- Metadata in front matter only (no duplicate blockquote) ---
  it('should generate correct metadata in front matter', () => {
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments: [],
      options: { includeTimestamp: false, includeFrontMatter: true },
    };
    const result = convert(input);
    expect(result).toContain('author: Test Author');
    expect(result).toContain('date: 2024-01-15');
    expect(result).toContain('source: https://www.youtube.com/watch?v=abc123');
    expect(result).not.toContain('> 作者:');
  });

  // --- No consecutive blank lines ---
  it('should not have more than one consecutive blank line', () => {
    const segments: TranscriptSegment[] = [
      makeSegment('Para one.', 0, 2),
      makeSegment('Para two.', 10, 2),
      makeSegment('Para three.', 20, 2),
    ];
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments,
      options: { includeTimestamp: false, includeFrontMatter: true },
    };
    const result = convert(input);
    expect(result).not.toMatch(/\n{3,}/);
  });

  // --- Error handling: malformed input ---
  it('should return error string for null input', () => {
    const result = convert(null as any);
    expect(result).toMatch(/^Error:/);
  });

  it('should return error string for missing metadata', () => {
    const result = convert({ segments: [], options: { includeTimestamp: false, includeFrontMatter: false } } as any);
    expect(result).toMatch(/^Error:/);
  });

  it('should return error string for incomplete metadata', () => {
    const input: ConvertInput = {
      metadata: { title: '', author: '', date: '', url: '', videoId: '' },
      segments: [],
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).toMatch(/^Error:/);
  });

  it('should return error string for non-array segments', () => {
    const input = {
      metadata: baseMetadata,
      segments: 'not an array',
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input as any);
    expect(result).toMatch(/^Error:/);
  });

  // --- Redundant whitespace cleanup ---
  it('should collapse multiple spaces in segment text to one', () => {
    const segments: TranscriptSegment[] = [
      makeSegment('Hello   world   test', 0, 3),
    ];
    const input: ConvertInput = {
      metadata: baseMetadata,
      segments,
      options: { includeTimestamp: false, includeFrontMatter: false },
    };
    const result = convert(input);
    expect(result).toContain('Hello world test');
    expect(result).not.toContain('  ');
  });
});
