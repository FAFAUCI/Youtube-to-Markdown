/**
 * Tests for LLM Calibrator module.
 * Covers prompt construction, API call logic, error handling,
 * and API config storage.
 */

// =========================================================
// Chrome API & fetch Mocks
// =========================================================

const mockStorageData: Record<string, any> = {};

(globalThis as any).chrome = {
  storage: {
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
    },
  },
  runtime: { id: 'test-extension-id' },
};

// Mock global fetch
const mockFetch = jest.fn();
(globalThis as any).fetch = mockFetch;

import {
  buildCalibrationPrompt,
  calibrate,
  saveAPIConfig,
  getAPIConfig,
} from '../llm-calibrator';
import { GlossaryEntry, CalibrateInput, APIConfig } from '../types';

// =========================================================
// Helpers
// =========================================================

function makeApiConfig(overrides?: Partial<APIConfig>): APIConfig {
  return {
    apiKey: 'test-key',
    endpoint: 'https://api.example.com/v1/chat/completions',
    model: 'gpt-4',
    ...overrides,
  };
}

function makeGlossary(): GlossaryEntry[] {
  return [
    { id: '1', original: 'Kubernetes', correct: 'K8s' },
    { id: '2', original: 'Javascript', correct: 'JavaScript' },
  ];
}

// =========================================================
// Tests
// =========================================================

describe('LLM Calibrator', () => {
  beforeEach(() => {
    Object.keys(mockStorageData).forEach((k) => delete mockStorageData[k]);
    jest.clearAllMocks();
  });

  // ---- 8.1: buildCalibrationPrompt ----

  describe('buildCalibrationPrompt', () => {
    test('includes all glossary entries with original and correct terms', () => {
      const glossary = makeGlossary();
      const prompt = buildCalibrationPrompt('Hello world', glossary);

      for (const entry of glossary) {
        expect(prompt).toContain(entry.original);
        expect(prompt).toContain(entry.correct);
      }
    });

    test('includes transcript text', () => {
      const transcript = 'This is a test transcript with some content.';
      const prompt = buildCalibrationPrompt(transcript, []);
      expect(prompt).toContain(transcript);
    });

    test('handles empty glossary', () => {
      const prompt = buildCalibrationPrompt('Some text', []);
      expect(prompt).not.toContain('词库');
      expect(prompt).toContain('Some text');
    });

    test('includes glossary header when entries exist', () => {
      const prompt = buildCalibrationPrompt('text', makeGlossary());
      expect(prompt).toContain('词库');
    });
  });

  // ---- 8.3: calibrate ----

  describe('calibrate', () => {
    test('returns error for missing apiKey', async () => {
      const input: CalibrateInput = {
        transcript: 'test',
        glossary: [],
        apiConfig: { apiKey: '', endpoint: 'https://api.example.com', model: 'gpt-4' },
      };
      const result = await calibrate(input);
      expect(result.success).toBe(false);
      expect(result.error).toContain('配置');
    });

    test('returns error for missing endpoint', async () => {
      const input: CalibrateInput = {
        transcript: 'test',
        glossary: [],
        apiConfig: { apiKey: 'key', endpoint: '', model: 'gpt-4' },
      };
      const result = await calibrate(input);
      expect(result.success).toBe(false);
      expect(result.error).toContain('配置');
    });

    test('returns error for missing model', async () => {
      const input: CalibrateInput = {
        transcript: 'test',
        glossary: [],
        apiConfig: { apiKey: 'key', endpoint: 'https://api.example.com', model: '' },
      };
      const result = await calibrate(input);
      expect(result.success).toBe(false);
      expect(result.error).toContain('配置');
    });

    test('returns calibrated text on successful API call', async () => {
      // LLM returns corrections in JSON format
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            choices: [{ message: { content: '[{"find": "orignal", "replace": "original"}]' } }],
          }),
      });

      const input: CalibrateInput = {
        transcript: 'This is orignal text',
        glossary: makeGlossary(),
        apiConfig: makeApiConfig(),
      };
      const result = await calibrate(input);

      expect(result.success).toBe(true);
      expect(result.calibratedText).toBe('This is original text');
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toBe('https://api.example.com/v1/chat/completions');
      expect(options.method).toBe('POST');
      expect(options.headers['Authorization']).toBe('Bearer test-key');
    });

    test('handles non-ok API response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        text: () => Promise.resolve('Invalid API key'),
      });

      const input: CalibrateInput = {
        transcript: 'text',
        glossary: [],
        apiConfig: makeApiConfig(),
      };
      const result = await calibrate(input);

      expect(result.success).toBe(false);
      expect(result.error).toContain('401');
    });

    test('handles fetch network error', async () => {
      mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      const input: CalibrateInput = {
        transcript: 'text',
        glossary: [],
        apiConfig: makeApiConfig(),
      };
      const result = await calibrate(input);

      expect(result.success).toBe(false);
      expect(result.error).toContain('AI 校准失败');
    });

    test('handles abort/timeout error', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      mockFetch.mockRejectedValueOnce(abortError);

      const input: CalibrateInput = {
        transcript: 'text',
        glossary: [],
        apiConfig: makeApiConfig(),
      };
      const result = await calibrate(input);

      expect(result.success).toBe(false);
      expect(result.error).toContain('超时');
    });

    test('handles malformed API response (no choices)', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ choices: [] }),
      });

      const input: CalibrateInput = {
        transcript: 'text',
        glossary: [],
        apiConfig: makeApiConfig(),
      };
      const result = await calibrate(input);

      expect(result.success).toBe(false);
      expect(result.error).toContain('格式异常');
    });
  });

  // ---- 8.4: API Config Storage ----

  describe('API config storage', () => {
    test('saveAPIConfig stores config in chrome.storage.local', async () => {
      const config = makeApiConfig();
      await saveAPIConfig(config);

      expect(chrome.storage.local.set).toHaveBeenCalledWith({ apiConfig: config });
      expect(mockStorageData.apiConfig).toEqual(config);
    });

    test('getAPIConfig retrieves stored config', async () => {
      const config = makeApiConfig();
      mockStorageData.apiConfig = config;

      const result = await getAPIConfig();
      expect(result).toEqual(config);
    });

    test('getAPIConfig returns null when no config stored', async () => {
      const result = await getAPIConfig();
      expect(result).toBeNull();
    });
  });
});
