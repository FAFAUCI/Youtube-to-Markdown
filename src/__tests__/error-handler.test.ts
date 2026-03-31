import { handleError, getLocalizedErrorMessage } from '../error-handler';

describe('getLocalizedErrorMessage', () => {
  it('should return timeout message for AbortError', () => {
    const error = new DOMException('The operation was aborted', 'AbortError');
    expect(getLocalizedErrorMessage(error, 'fetch')).toBe('请求超时，请检查网络后重试');
  });

  it('should return network error message for TypeError with fetch', () => {
    const error = new TypeError('Failed to fetch');
    expect(getLocalizedErrorMessage(error, 'request')).toBe('网络连接失败，请检查网络后重试');
  });

  it('should return extension invalidated message', () => {
    const error = new Error('Extension context invalidated');
    expect(getLocalizedErrorMessage(error, 'sendMessage')).toBe('插件已更新，请刷新页面后重试');
  });

  it('should return connection lost message', () => {
    const error = new Error('Could not establish connection. Receiving end does not exist.');
    expect(getLocalizedErrorMessage(error, 'sendMessage')).toBe('连接已断开，请刷新页面');
  });

  it('should return calibration error message when context is calibrate', () => {
    const error = new Error('API returned 500');
    expect(getLocalizedErrorMessage(error, 'calibrate')).toBe('AI 校准失败，请检查 API 配置后重试');
  });

  it('should return default message with context for unknown errors', () => {
    const error = new Error('Something went wrong');
    expect(getLocalizedErrorMessage(error, '获取转录')).toBe('操作失败：获取转录');
  });

  it('should prioritize AbortError over calibrate context', () => {
    const error = new DOMException('The operation was aborted', 'AbortError');
    expect(getLocalizedErrorMessage(error, 'calibrate')).toBe('请求超时，请检查网络后重试');
  });

  it('should prioritize TypeError with fetch over calibrate context', () => {
    const error = new TypeError('Failed to fetch');
    expect(getLocalizedErrorMessage(error, 'calibrate')).toBe('网络连接失败，请检查网络后重试');
  });

  it('should prioritize Extension context invalidated over calibrate context', () => {
    const error = new Error('Extension context invalidated');
    expect(getLocalizedErrorMessage(error, 'calibrate')).toBe('插件已更新，请刷新页面后重试');
  });
});

describe('handleError', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('should log error with [YT-Transcript] prefix and context', () => {
    const error = new Error('test error');
    handleError(error, 'testContext');
    expect(consoleErrorSpy).toHaveBeenCalledWith('[YT-Transcript] testContext:', error);
  });

  it('should return { success: false } with localized error message', () => {
    const error = new Error('test error');
    const result = handleError(error, 'testContext');
    expect(result).toEqual({
      success: false,
      error: '操作失败：testContext',
    });
  });

  it('should return correct localized message for AbortError', () => {
    const error = new DOMException('aborted', 'AbortError');
    const result = handleError(error, 'fetch');
    expect(result).toEqual({
      success: false,
      error: '请求超时，请检查网络后重试',
    });
  });

  it('should return correct localized message for network error', () => {
    const error = new TypeError('Failed to fetch');
    const result = handleError(error, 'request');
    expect(result).toEqual({
      success: false,
      error: '网络连接失败，请检查网络后重试',
    });
  });
});
