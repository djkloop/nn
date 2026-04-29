import { BaseAIProvider } from './BaseAIProvider';
import type { AIProvider } from './types';
import { PROVIDER_API_URLS, PROVIDER_DEFAULT_MODELS } from './types';

export class MinimaxProvider extends BaseAIProvider {
  readonly name: AIProvider = 'minimax';

  constructor(apiKey: string) {
    super(apiKey, PROVIDER_API_URLS.minimax, PROVIDER_DEFAULT_MODELS.minimax);
  }

  getDefaultModel(): string {
    return PROVIDER_DEFAULT_MODELS.minimax;
  }

  getSupportedModels(): string[] {
    return [
      'abab6.5s-chat',
      'abab5.5s-chat',
      'abab5.5-chat',
    ];
  }

  buildMessages(text: string, sourceLang: string, targetLang: string): Array<Record<string, string>> {
    return [
      {
        role: 'system',
        content: `你是一个专业的翻译员。请将以下文本从${sourceLang === 'auto' ? '任何语言' : sourceLang}翻译成${targetLang === 'zh' ? '简体中文' : targetLang}。只返回翻译后的文本，不要解释。`,
      },
      {
        role: 'user',
        content: text,
      },
    ];
  }

  parseResponse(data: unknown): string {
    const response = data as { choices?: Array<{ messages?: Array<{ text?: string }> }> };
    return response.choices?.[0]?.messages?.[0]?.text?.trim() || '';
  }
}