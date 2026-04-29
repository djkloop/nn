import type { IAIProvider, AIProvider, TranslateOptions, TranslationResult } from './types';

export abstract class BaseAIProvider implements IAIProvider {
  abstract readonly name: AIProvider;
  apiKey: string;
  baseURL: string;
  model: string;

  constructor(apiKey: string, baseURL?: string, model?: string) {
    this.apiKey = apiKey;
    this.baseURL = baseURL || '';
    this.model = model || this.getDefaultModel();
  }

  abstract getDefaultModel(): string;
  abstract getSupportedModels(): string[];
  abstract buildMessages(text: string, sourceLang: string, targetLang: string): Array<Record<string, string>>;
  abstract parseResponse(data: unknown): string;

  async translate(text: string, options?: TranslateOptions): Promise<TranslationResult> {
    const sourceLang = options?.sourceLang || 'auto';
    const targetLang = options?.targetLang || 'zh';
    const model = options?.model || this.model;
    const temperature = options?.temperature ?? 0.3;

    const messages = this.buildMessages(text, sourceLang, targetLang);

    const response = await fetch(this.baseURL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`${this.name} API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    const translatedText = this.parseResponse(data);

    return {
      translatedText,
      sourceLang,
      targetLang,
      provider: this.name,
      model,
      usage: data.usage ? {
        promptTokens: data.usage.prompt_tokens,
        completionTokens: data.usage.completion_tokens,
        totalTokens: data.usage.total_tokens,
      } : undefined,
    };
  }
}