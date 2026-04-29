import { BaseAIProvider } from './BaseAIProvider';
import type { AIProvider } from './types';
import { PROVIDER_API_URLS, PROVIDER_DEFAULT_MODELS } from './types';

export class DeepSeekProvider extends BaseAIProvider {
  readonly name: AIProvider = 'deepseek';

  constructor(apiKey: string) {
    super(apiKey, PROVIDER_API_URLS.deepseek, PROVIDER_DEFAULT_MODELS.deepseek);
  }

  getDefaultModel(): string {
    return PROVIDER_DEFAULT_MODELS.deepseek;
  }

  getSupportedModels(): string[] {
    return [
      'deepseek-v4-pro',
      'deepseek-v4-flash',
      'deepseek-chat',
      'deepseek-reasoner',
    ];
  }

  buildMessages(text: string, sourceLang: string, targetLang: string): Array<Record<string, string>> {
    return [
      {
        role: 'system',
        content: `You are a professional translator. Translate the following text from ${sourceLang === 'auto' ? 'any language' : sourceLang} to ${targetLang === 'zh' ? 'Simplified Chinese' : targetLang}. Only return the translated text, no explanations.`,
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