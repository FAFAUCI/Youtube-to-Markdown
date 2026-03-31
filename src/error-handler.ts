import { ErrorResult } from './types';

/**
 * 统一错误处理函数
 * 记录错误到控制台并返回统一格式的错误结果
 */
export function handleError(error: Error, context: string): ErrorResult {
  console.error(`[YT-Transcript] ${context}:`, error);
  return {
    success: false,
    error: getLocalizedErrorMessage(error, context),
  };
}

/**
 * 获取本地化（中文）错误提示信息
 * 根据错误类型和上下文返回用户友好的中文提示
 */
export function getLocalizedErrorMessage(error: Error, context: string): string {
  if (error.name === 'AbortError') {
    return '请求超时，请检查网络后重试';
  }
  if (error instanceof TypeError && error.message.includes('fetch')) {
    return '网络连接失败，请检查网络后重试';
  }
  if (error.message?.includes('Extension context invalidated')) {
    return '插件已更新，请刷新页面后重试';
  }
  if (error.message?.includes('Could not establish connection')) {
    return '连接已断开，请刷新页面';
  }
  if (context === 'calibrate') {
    return 'AI 校准失败，请检查 API 配置后重试';
  }
  return `操作失败：${context}`;
}
