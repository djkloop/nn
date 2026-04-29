import { BaseAIProvider } from './BaseAIProvider';
import type { AIProvider } from './types';
import { PROVIDER_API_URLS, PROVIDER_DEFAULT_MODELS } from './types';

export class OpenAIProvider extends BaseAIProvider {
  readonly name: AIProvider = 'openai';

  constructor(apiKey: string) {
    super(apiKey, PROVIDER_API_URLS.openai, PROVIDER_DEFAULT_MODELS.openai);
  }

  getDefaultModel(): string {
    return PROVIDER_DEFAULT_MODELS.openai;
  }

  getSupportedModels(): string[] {
    return [
      'gpt-4o',
      'gpt-4o-mini',
      'gpt-4-turbo',
      'gpt-4',
      'gpt-3.5-turbo',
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