// =========================================================
// Core Data Types & Interfaces
// YouTube Transcript Markdown Chrome Extension
// =========================================================

// ---------------------------------------------------------
// Video & Transcript Types
// ---------------------------------------------------------

/** 视频元数据 */
export interface VideoMetadata {
  title: string;
  author: string;
  date: string; // ISO 8601 格式，如 '2024-01-15'
  url: string; // 视频完整链接
  videoId: string; // YouTube 视频 ID
}

/** 转录片段 */
export interface TranscriptSegment {
  text: string; // 转录文本内容
  startTime: number; // 开始时间（秒）
  duration: number; // 持续时间（秒）
}

/** 语言选项 */
export interface LanguageOption {
  code: string; // 语言代码，如 'en', 'zh-Hans'
  label: string; // 显示名称，如 'English', '中文（简体）'
  isDefault: boolean; // 是否为默认语言
}

// ---------------------------------------------------------
// Glossary Types
// ---------------------------------------------------------

/** 词库条目 */
export interface GlossaryEntry {
  id: string; // 唯一标识符（UUID）
  original: string; // 原始词
  correct: string; // 正确词
}

// ---------------------------------------------------------
// API & Configuration Types
// ---------------------------------------------------------

/** API 配置 */
export interface APIConfig {
  apiKey: string; // API 密钥
  endpoint: string; // API 端点地址
  model: string; // 模型名称
}

/** 用户偏好设置 */
export interface UserPreferences {
  includeTimestamp: boolean; // 是否保留时间戳
  panelWidth: number; // Side Panel 宽度（像素）
  theme: 'light' | 'dark' | 'system'; // 主题设置
}

// ---------------------------------------------------------
// Tab State Types (Requirement 12.1, 13.3)
// ---------------------------------------------------------

/** 标签页操作状态（按 tabId 隔离，存储在 Service Worker 内存中） */
export interface TabOperationState {
  tabId: number;
  videoId: string | null;
  transcript: TranscriptSegment[] | null;
  markdownContent: string | null;
  metadata: VideoMetadata | null;
  calibratedContent: string | null;
  selectedLanguage: string | null;
  includeTimestamp: boolean;
  status: 'idle' | 'fetching' | 'converting' | 'calibrating' | 'ready' | 'error';
  errorMessage: string | null;
}

/** 可持久化的操作状态快照（保存到 chrome.storage.local） */
export interface PersistedTabState {
  tabId: number;
  videoId: string | null;
  transcript: TranscriptSegment[] | null;
  markdownContent: string | null;
  metadata: VideoMetadata | null;
  calibratedContent: string | null;
  selectedLanguage: string | null;
  includeTimestamp: boolean;
  savedAt: number; // 保存时间戳（毫秒）
}

// ---------------------------------------------------------
// Compatibility Check
// ---------------------------------------------------------

/** API 兼容性检查结果 */
export interface CompatibilityCheckResult {
  compatible: boolean;
  missingAPIs: string[]; // 缺失的 API 名称列表
}

// ---------------------------------------------------------
// Side Panel State
// ---------------------------------------------------------

/** Side Panel 面板状态 */
export interface PanelState {
  status: 'idle' | 'loading' | 'preview' | 'calibrating' | 'error';
  transcript: TranscriptSegment[] | null;
  markdownContent: string | null;
  metadata: VideoMetadata | null;
  availableLanguages: LanguageOption[];
  selectedLanguage: string | null;
  includeTimestamp: boolean;
  errorMessage: string | null;
}

// ---------------------------------------------------------
// Markdown Converter Types
// ---------------------------------------------------------

/** Markdown 转换输入 */
export interface ConvertInput {
  metadata: VideoMetadata;
  segments: TranscriptSegment[];
  options: ConvertOptions;
}

/** Markdown 转换选项 */
export interface ConvertOptions {
  includeTimestamp: boolean;
  includeFrontMatter: boolean;
}

// ---------------------------------------------------------
// LLM Calibrator Types
// ---------------------------------------------------------

/** 校准输入 */
export interface CalibrateInput {
  transcript: string; // 原始转录文本
  glossary: GlossaryEntry[]; // 用户词库
  apiConfig: APIConfig; // API 配置
}

/** 校准结果 */
export interface CalibrateResult {
  success: boolean;
  calibratedText?: string;
  error?: string;
}

// ---------------------------------------------------------
// Content Script Message Types
// ---------------------------------------------------------

/** 提取转录请求 */
export interface ExtractTranscriptRequest {
  type: typeof MessageTypes.EXTRACT_TRANSCRIPT;
  language?: string; // 指定语言代码，如 'zh-Hans', 'en'
}

/** 提取转录响应 */
export interface ExtractTranscriptResponse {
  success: boolean;
  data?: {
    metadata: VideoMetadata;
    transcript: TranscriptSegment[];
    availableLanguages: LanguageOption[];
  };
  error?: string;
}

/** 检测视频请求 */
export interface DetectVideoRequest {
  type: typeof MessageTypes.DETECT_VIDEO;
}

/** 检测视频响应 */
export interface DetectVideoResponse {
  isVideoPage: boolean;
  videoId?: string;
}

// ---------------------------------------------------------
// Extension Message Protocol
// ---------------------------------------------------------

/** 统一扩展消息格式 */
export interface ExtensionMessage {
  type: string;
  payload?: any;
}

/** 消息类型常量 */
export const MessageTypes = {
  // Content Script <-> Service Worker
  DETECT_VIDEO: 'DETECT_VIDEO',
  EXTRACT_TRANSCRIPT: 'EXTRACT_TRANSCRIPT',
  VIDEO_CHANGED: 'VIDEO_CHANGED',

  // Side Panel <-> Service Worker
  FETCH_TRANSCRIPT: 'FETCH_TRANSCRIPT',
  CALIBRATE: 'CALIBRATE',
  GET_SETTINGS: 'GET_SETTINGS',
  SAVE_SETTINGS: 'SAVE_SETTINGS',
  GET_GLOSSARY: 'GET_GLOSSARY',
  SAVE_GLOSSARY: 'SAVE_GLOSSARY',
  IMPORT_GLOSSARY: 'IMPORT_GLOSSARY',
  EXPORT_GLOSSARY: 'EXPORT_GLOSSARY',

  // 连接健康检查与状态恢复
  HEALTH_CHECK: 'HEALTH_CHECK',
  RESTORE_STATE: 'RESTORE_STATE',
  CONNECTION_LOST: 'CONNECTION_LOST',
} as const;

/** 消息类型联合类型 */
export type MessageType = typeof MessageTypes[keyof typeof MessageTypes];

// ---------------------------------------------------------
// Error Handling Types
// ---------------------------------------------------------

/** 统一错误结果格式 */
export interface ErrorResult {
  success: false;
  error: string;
}