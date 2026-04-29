export type AIProvider = 'openai' | 'deepseek' | 'minimax' | 'zhipu';

export interface TranslationResult {
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  provider: AIProvider;
  model?: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface AIProviderConfig {
  provider: AIProvider;
  apiKey: string;
  baseURL?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface TranslateOptions {
  sourceLang?: string;
  targetLang?: string;
  provider?: AIProvider;
  model?: string;
  temperature?: number;
}

export interface IAIProvider {
  readonly name: AIProvider;
  translate(text: string, options?: TranslateOptions): Promise<TranslationResult>;
  getDefaultModel(): string;
  getSupportedModels(): string[];
}

export const PROVIDER_DISPLAY_NAMES: Record<AIProvider, string> = {
  openai: 'OpenAI',
  deepseek: 'DeepSeek',
  minimax: 'Minimax',
  zhipu: '智谱 GLM',
};

export const PROVIDER_DEFAULT_MODELS: Record<AIProvider, string> = {
  openai: 'gpt-4o-mini',
  deepseek: 'deepseek-v4-flash',
  minimax: 'abab6.5s-chat',
  zhipu: 'glm-4-flash',
};

export const PROVIDER_API_URLS: Record<AIProvider, string> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/v1/chat/completions',
  minimax: 'https://api.minimax.chat/v1/text/chatcompletion_v2',
  zhipu: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
};