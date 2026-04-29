import type { AIProvider, IAIProvider, AIProviderConfig, TranslateOptions, TranslationResult } from './types';
import { OpenAIProvider } from './OpenAIProvider';
import { DeepSeekProvider } from './DeepSeekProvider';
import { MinimaxProvider } from './MinimaxProvider';
import { ZhipuProvider } from './ZhipuProvider';

interface ConfigurableProvider {
  apiKey: string;
  baseURL: string;
  model: string;
}

export class AIProviderFactory {
  private providers: Map<AIProvider, IAIProvider & ConfigurableProvider> = new Map();
  private currentProvider: AIProvider = 'openai';

  constructor() {
    this.providers.set('openai', new OpenAIProvider('') as IAIProvider & ConfigurableProvider);
    this.providers.set('deepseek', new DeepSeekProvider('') as IAIProvider & ConfigurableProvider);
    this.providers.set('minimax', new MinimaxProvider('') as IAIProvider & ConfigurableProvider);
    this.providers.set('zhipu', new ZhipuProvider('') as IAIProvider & ConfigurableProvider);
  }

  configure(configs: AIProviderConfig[]): void {
    for (const config of configs) {
      const provider = this.providers.get(config.provider);
      if (provider && config.apiKey) {
        provider.apiKey = config.apiKey;
        if (config.baseURL) {
          provider.baseURL = config.baseURL;
        }
        if (config.model) {
          provider.model = config.model;
        }
      }
    }
  }

  setCurrentProvider(provider: AIProvider): void {
    if (this.providers.has(provider)) {
      this.currentProvider = provider;
    }
  }

  getCurrentProvider(): AIProvider {
    return this.currentProvider;
  }

  getProvider(provider?: AIProvider): IAIProvider {
    const targetProvider = provider || this.currentProvider;
    const p = this.providers.get(targetProvider);
    if (!p) {
      throw new Error(`Provider ${targetProvider} not found`);
    }
    if (!p.apiKey) {
      throw new Error(`${targetProvider} API key not configured`);
    }
    return p;
  }

  isProviderConfigured(provider: AIProvider): boolean {
    const p = this.providers.get(provider);
    return !!(p && p.apiKey);
  }

  getAllProviders(): Array<{ provider: AIProvider; configured: boolean }> {
    return Array.from(this.providers.entries()).map(([provider, p]) => ({
      provider,
      configured: !!p.apiKey,
    }));
  }

  async translate(text: string, options?: TranslateOptions): Promise<TranslationResult> {
    const provider = this.getProvider(options?.provider);
    return provider.translate(text, options);
  }
}

export const aiProviderFactory = new AIProviderFactory();