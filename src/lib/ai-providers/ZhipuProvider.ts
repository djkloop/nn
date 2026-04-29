import { BaseAIProvider } from './BaseAIProvider';
import type { AIProvider } from './types';
import { PROVIDER_API_URLS, PROVIDER_DEFAULT_MODELS } from './types';

export class ZhipuProvider extends BaseAIProvider {
  readonly name: AIProvider = 'zhipu';

  constructor(apiKey: string) {
    super(apiKey, PROVIDER_API_URLS.zhipu, PROVIDER_DEFAULT_MODELS.zhipu);
  }

  getDefaultModel(): string {
    return PROVIDER_DEFAULT_MODELS.zhipu;
  }

  getSupportedModels(): string[] {
    return [
      'glm-4-flash',
      'glm-4-plus',
      'glm-4',
      'glm-4v',
      'glm-3-turbo',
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
    const response = data as { choices?: Array<{ message?: { content?: string } }> };
    return response.choices?.[0]?.message?.content?.trim() || '';
  }
}